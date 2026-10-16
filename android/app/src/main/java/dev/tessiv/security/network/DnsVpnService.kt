package dev.tessiv.security.network

import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.ConnectivityManager
import android.net.VpnService
import android.os.Build
import android.os.ParcelFileDescriptor
import android.os.SystemClock
import android.system.ErrnoException
import android.system.Os
import android.system.OsConstants
import android.system.StructPollfd
import dev.tessiv.security.MainActivity
import dev.tessiv.security.engine.Dns
import dev.tessiv.security.engine.IpPackets
import dev.tessiv.security.engine.UdpPacket
import java.io.FileInputStream
import java.io.FileOutputStream
import java.io.IOException
import java.net.DatagramPacket
import java.net.DatagramSocket
import java.net.InetAddress
import java.net.InetSocketAddress
import java.util.concurrent.ArrayBlockingQueue
import java.util.concurrent.Executors
import java.util.concurrent.ScheduledExecutorService
import java.util.concurrent.ThreadPoolExecutor
import java.util.concurrent.TimeUnit

/**
 * DNS-only local VPN. Only Tessiv's private DNS address is routed into the interface; all other traffic keeps using
 * the normal network. Every lookup is forwarded to the current network's resolver unless a user rule blocks it.
 * Tessiv's own process is excluded so its forwarding sockets cannot loop back into the tunnel.
 */
class DnsVpnService : VpnService() {
    companion object {
        const val ACTION_START = "dev.tessiv.security.action.DNS_START"
        const val ACTION_STOP = "dev.tessiv.security.action.DNS_STOP"
        private const val INTERFACE_ADDRESS = "10.111.222.1"
        private const val DNS_ADDRESS = "10.111.222.2"
        private val DNS_BYTES = byteArrayOf(10, 111, 222.toByte(), 2)
        fun start(context: Context) { context.startService(Intent(context, DnsVpnService::class.java).setAction(ACTION_START)) }
        fun stop(context: Context, reason: String = "Stopped from Tessiv.") { context.startService(Intent(context, DnsVpnService::class.java).setAction(ACTION_STOP).putExtra("reason", reason)) }
    }

    @Volatile private var active = false
    private var tun: ParcelFileDescriptor? = null
    private var reader: Thread? = null
    private var workers: ThreadPoolExecutor? = null
    private var flusher: ScheduledExecutorService? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (intent?.action == ACTION_STOP) { shutdown(intent.getStringExtra("reason") ?: "Stopped from Tessiv.", "neutral"); stopSelf(); return START_NOT_STICKY }
        // ACTION_START, an always-on VPN start from Android, or a sticky restart after process death.
        if (tun == null && !establish()) { stopSelf(); return START_NOT_STICKY }
        return START_STICKY
    }

    override fun onRevoke() { shutdown("Android disconnected the DNS monitor, usually because another VPN started or it was turned off in Settings.", "warning"); stopSelf() }
    override fun onDestroy() { shutdown("The DNS monitor service ended.", "neutral"); super.onDestroy() }

    @Synchronized private fun establish(): Boolean {
        NetworkMonitor.loadRules(this)
        val builder = Builder().setSession("Tessiv DNS monitor").setMtu(1500)
            .addAddress(INTERFACE_ADDRESS, 32).addRoute(DNS_ADDRESS, 32).addDnsServer(DNS_ADDRESS)
            .setConfigureIntent(PendingIntent.getActivity(this, 0, Intent(this, MainActivity::class.java), PendingIntent.FLAG_IMMUTABLE))
        try { builder.addDisallowedApplication(packageName) } catch (_: PackageManager.NameNotFoundException) {}
        // Otherwise Android treats every network as metered while the VPN is up.
        if (Build.VERSION.SDK_INT >= 29) builder.setMetered(false)
        val fd = try { builder.establish() } catch (_: Exception) { null }
        if (fd == null) { NetworkMonitor.failed(this, "Android did not allow the VPN interface. Start the monitor from Tessiv to grant VPN permission."); return false }
        tun = fd; active = true
        // Core size equals max size: with a bounded queue, extra threads would only start once 256 lookups were waiting.
        workers = ThreadPoolExecutor(8, 8, 30, TimeUnit.SECONDS, ArrayBlockingQueue(256), ThreadPoolExecutor.DiscardPolicy()).apply { allowCoreThreadTimeOut(true) }
        flusher = Executors.newSingleThreadScheduledExecutor().apply {
            scheduleWithFixedDelay({ try { NetworkMonitor.flush(this@DnsVpnService) } catch (_: Exception) {} }, 15, 15, TimeUnit.SECONDS)
        }
        reader = Thread({ readLoop(fd) }, "tessiv-dns-reader").apply { start() }
        NetworkMonitor.started(this)
        return true
    }

    @Synchronized private fun shutdown(reason: String, severity: String) {
        if (!active) return
        active = false
        workers?.shutdownNow(); workers = null
        flusher?.shutdownNow(); flusher = null
        try { tun?.close() } catch (_: IOException) {}
        tun = null; reader = null
        NetworkMonitor.stopped(this, reason, severity)
    }

    private fun readLoop(fd: ParcelFileDescriptor) {
        val input = FileInputStream(fd.fileDescriptor); val output = FileOutputStream(fd.fileDescriptor)
        val buffer = ByteArray(32767)
        val poll = StructPollfd().apply { this.fd = fd.fileDescriptor; events = OsConstants.POLLIN.toShort() }
        // Polling with a timeout lets shutdown end this thread; a blocking read on a tun fd may never return.
        while (active) {
            try {
                poll.revents = 0
                if (Os.poll(arrayOf(poll), 1000) <= 0) continue
                if (poll.revents.toInt() and (OsConstants.POLLERR or OsConstants.POLLHUP or OsConstants.POLLNVAL) != 0) break
                val n = input.read(buffer)
                if (n < 0) break
                if (n > 0) handle(buffer.copyOf(n), output)
            } catch (e: ErrnoException) {
                if (e.errno != OsConstants.EINTR) break
            } catch (_: IOException) {
                if (!active) break
            }
        }
    }

    private fun handle(packet: ByteArray, output: FileOutputStream) {
        val udp = IpPackets.udp(packet)
        if (udp != null) {
            if (udp.destinationPort == 53 && udp.destination.contentEquals(DNS_BYTES)) workers?.execute { resolve(udp, output) }
            return
        }
        // DNS over TCP and opportunistic DNS-over-TLS probes to the monitor address are refused immediately so clients fall back to UDP.
        val tcp = IpPackets.tcp(packet) ?: return
        if (tcp.destination.contentEquals(DNS_BYTES)) IpPackets.buildReset(tcp)?.let { write(output, it) }
    }

    private fun resolve(query: UdpPacket, output: FileOutputStream) {
        val started = SystemClock.elapsedRealtime()
        val question = Dns.question(query.payload)
        val uid = owner(query)
        val rule = question?.let { NetworkMonitor.blockReason(it.name, uid) }
        if (question != null && rule != null) {
            reply(output, query, Dns.refusal(query.payload, question, Dns.NXDOMAIN))
            NetworkMonitor.record(this, question, uid, "blocked", Dns.NXDOMAIN, emptyList(), 0, rule)
            return
        }
        val response = forward(query.payload)
        val latency = SystemClock.elapsedRealtime() - started
        if (response == null) {
            question?.let { reply(output, query, Dns.refusal(query.payload, it, Dns.SERVFAIL)) }
            NetworkMonitor.record(this, question, uid, "failed", Dns.SERVFAIL, emptyList(), latency, null)
            return
        }
        reply(output, query, response)
        val answer = Dns.answer(response, id(query.payload))
        NetworkMonitor.record(this, question, uid, "allowed", answer?.rcode, answer?.addresses.orEmpty(), latency, null)
    }

    private fun id(message: ByteArray) = ((message[0].toInt() and 255) shl 8) or (message[1].toInt() and 255)

    private fun forward(payload: ByteArray): ByteArray? {
        if (payload.size < 12) return null
        val (network, servers) = try { NetworkMonitor.resolvers(this) } catch (_: Exception) { null to emptyList() }
        val expected = id(payload)
        for (server in servers.take(2)) {
            try {
                DatagramSocket().use { socket ->
                    protect(socket); network?.bindSocket(socket)
                    socket.soTimeout = 2500
                    socket.send(DatagramPacket(payload, payload.size, InetSocketAddress(server, 53)))
                    val buffer = ByteArray(65535)
                    val deadline = SystemClock.elapsedRealtime() + 2500
                    while (SystemClock.elapsedRealtime() < deadline) {
                        val packet = DatagramPacket(buffer, buffer.size)
                        socket.receive(packet)
                        // Accept only a reply from the queried server carrying the same transaction ID.
                        if (packet.address == server && packet.length >= 12 && id(buffer) == expected) return buffer.copyOf(packet.length)
                    }
                }
            } catch (_: Exception) { /* Timeout or network change: try the next resolver. */ }
        }
        return null
    }

    private fun owner(query: UdpPacket): Int {
        if (Build.VERSION.SDK_INT < 29) return -1
        return try {
            getSystemService(ConnectivityManager::class.java).getConnectionOwnerUid(OsConstants.IPPROTO_UDP,
                InetSocketAddress(InetAddress.getByAddress(query.source), query.sourcePort), InetSocketAddress(InetAddress.getByAddress(query.destination), query.destinationPort))
        } catch (_: Exception) { -1 }
    }

    private fun reply(output: FileOutputStream, query: UdpPacket, payload: ByteArray) =
        write(output, IpPackets.buildUdp(query.version, query.destination, query.source, query.destinationPort, query.sourcePort, payload))

    private fun write(output: FileOutputStream, packet: ByteArray) {
        if (!active) return
        synchronized(output) { try { output.write(packet) } catch (_: IOException) {} }
    }
}
