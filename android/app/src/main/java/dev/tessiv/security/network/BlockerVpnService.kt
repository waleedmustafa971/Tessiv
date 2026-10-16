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
import dev.tessiv.security.data.SecurityDatabase
import dev.tessiv.security.engine.BlockerPlan
import dev.tessiv.security.watch.Notifier
import org.json.JSONArray
import org.json.JSONObject
import java.io.FileInputStream
import java.io.IOException
import java.net.InetAddress
import java.net.InetSocketAddress
import java.util.concurrent.ConcurrentHashMap

/**
 * Per-app internet blocker. Only the chosen apps are routed into this VPN (IPv4 and IPv6 default routes), and every
 * packet they send is dropped, so they have no internet while it runs. Every other app, and Tessiv, never enters the
 * tunnel. Nothing is forwarded, so no forwarding engine is involved. It shares Android's single VPN slot with the DNS
 * monitor, so only one of the two runs at a time.
 */
class BlockerVpnService : VpnService() {
    companion object {
        const val ACTION_START = "dev.tessiv.security.action.BLOCK_START"
        const val ACTION_STOP = "dev.tessiv.security.action.BLOCK_STOP"
        private const val ADDRESS_V4 = "10.111.223.1"
        private const val ADDRESS_V6 = "fd00:7e55:b10c::1"

        @Volatile var running = false; private set
        @Volatile private var startedAt = 0L
        @Volatile private var lastError: String? = null
        @Volatile private var blocked: List<String> = emptyList()
        @Volatile private var skipped: List<String> = emptyList()
        @Volatile private var attempts = 0L
        private val perUid = ConcurrentHashMap<Int, Long>()

        fun start(context: Context) { context.startService(Intent(context, BlockerVpnService::class.java).setAction(ACTION_START)) }
        fun stop(context: Context) { context.startService(Intent(context, BlockerVpnService::class.java).setAction(ACTION_STOP)) }

        fun status(context: Context): JSONObject {
            val db = SecurityDatabase.get(context)
            val pm = context.packageManager
            val apps = JSONArray()
            if (running) for ((uid, count) in perUid.entries.sortedByDescending { it.value }.take(50)) {
                val (pkg, label) = NetworkMonitor.identity(context, uid)
                apps.put(JSONObject().put("uid", uid).put("packageName", pkg ?: JSONObject.NULL).put("app", label).put("attempts", count))
            }
            return JSONObject().put("running", running).put("startedAt", startedAt).put("attempts", attempts)
                .put("blocked", JSONArray(if (running) blocked else emptyList<String>())).put("skipped", JSONArray(if (running) skipped else emptyList<String>()))
                .put("selection", JSONArray(BlockerPlan.parse(db.setting("blockedApps", ""))))
                .put("wanted", db.setting("blockerWanted", "false") == "true").put("lastError", lastError ?: JSONObject.NULL)
                .put("lastStop", db.setting("blockerLastStop", "").takeIf { it.isNotEmpty() }?.let { try { JSONObject(it) } catch (_: Exception) { null } } ?: JSONObject.NULL)
                .put("attribution", Build.VERSION.SDK_INT >= 29).put("perApp", apps)
                .put("labels", JSONObject().apply {
                    for (pkg in BlockerPlan.parse(db.setting("blockedApps", ""))) put(pkg, try { pm.getApplicationLabel(pm.getApplicationInfo(pkg, 0)).toString() } catch (_: PackageManager.NameNotFoundException) { pkg })
                })
        }
    }

    @Volatile private var active = false
    private var tun: ParcelFileDescriptor? = null
    private var reader: Thread? = null
    // Connection key to owning UID (or -1 when Android could not say).
    private val owners = LinkedHashMap<String, Int>()
    private var lookupWindow = 0L
    private var lookups = 0

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (intent?.action == ACTION_STOP) {
            shutdown("Stopped from Tessiv. Blocked apps can use the internet again.", "neutral", expected = true)
            stopSelf(); return START_NOT_STICKY
        }
        // ACTION_START applies the current selection, also while running; null is a sticky restart after process death.
        if (!establish()) { stopSelf(); return START_NOT_STICKY }
        return START_STICKY
    }

    override fun onRevoke() {
        shutdown("Android stopped the internet blocker, usually because another VPN app started or it was turned off in Settings. Blocked apps can use the internet again.", "warning", expected = false)
        stopSelf()
    }

    override fun onDestroy() {
        shutdown("The internet blocker service ended. Blocked apps can use the internet again.", "warning", expected = false)
        super.onDestroy()
    }

    @Synchronized private fun establish(): Boolean {
        val db = SecurityDatabase.get(this)
        val plan = BlockerPlan.plan(BlockerPlan.parse(db.setting("blockedApps", "")), packageName) { pkg ->
            try { packageManager.getApplicationInfo(pkg, 0); true } catch (_: PackageManager.NameNotFoundException) { false }
        }
        if (plan.error != null) return fail(plan.error)
        val builder = Builder().setSession("Tessiv internet blocker").setMtu(1500)
            .addAddress(ADDRESS_V4, 32).addRoute("0.0.0.0", 0)
            .setConfigureIntent(PendingIntent.getActivity(this, 0, Intent(this, MainActivity::class.java), PendingIntent.FLAG_IMMUTABLE))
        // IPv6 too, or blocked apps would still reach IPv6 destinations over the normal network.
        try { builder.addAddress(ADDRESS_V6, 128).addRoute("::", 0) } catch (_: Exception) { return fail("Android would not block every kind of connection, so the blocker did not start rather than block only some.") }
        val added = plan.packages.filter { pkg -> try { builder.addAllowedApplication(pkg); true } catch (_: PackageManager.NameNotFoundException) { false } }
        // Without at least one allowed app the VPN would capture every app on the phone.
        if (added.isEmpty()) return fail("None of the chosen apps could be blocked. Choose apps again.")
        if (Build.VERSION.SDK_INT >= 29) builder.setMetered(false)
        val fd = try { builder.establish() } catch (_: Exception) { null } ?: return fail("Android did not allow it. Start the blocker from Tessiv and allow the connection request.")
        val previous = tun
        tun = fd; active = true
        blocked = added; skipped = plan.skipped + (plan.packages - added.toSet())
        try { previous?.close() } catch (_: IOException) {}
        reader = Thread({ readLoop(fd) }, "tessiv-blocker-reader").apply { start() }
        val restart = running
        if (!restart) { startedAt = System.currentTimeMillis(); attempts = 0; perUid.clear() }
        running = true; lastError = null
        db.setSetting("blockerWanted", "true")
        db.event("network", "neutral", if (restart) "Internet blocker updated" else "Internet blocker started",
            "${added.size} app${if (added.size == 1) " has" else "s have"} no internet while the blocker runs. Other apps are not affected." +
                if (skipped.isEmpty()) "" else " ${skipped.size} chosen app${if (skipped.size == 1) " is" else "s are"} no longer installed and could not be blocked.")
        return true
    }

    private fun fail(reason: String): Boolean {
        lastError = reason
        SecurityDatabase.get(this).event("network", "warning", "Internet blocker could not start", reason)
        // Never report blocking after a failed start; the previous interface, if any, is closed.
        if (running) shutdown(reason, "warning", expected = false)
        return false
    }

    @Synchronized private fun shutdown(reason: String, severity: String, expected: Boolean) {
        if (!active && !running) return
        active = false; running = false
        try { tun?.close() } catch (_: IOException) {}
        tun = null; reader = null
        val db = SecurityDatabase.get(this)
        db.setSetting("blockerLastStop", JSONObject().put("time", System.currentTimeMillis()).put("reason", reason).put("expected", expected).toString())
        if (expected) db.setSetting("blockerWanted", "false")
        db.event("network", severity, "Internet blocker stopped", reason)
        if (!expected) Notifier.protectionStopped(this, "Internet blocker stopped", "Apps you blocked can use the internet again. Open Tessiv to turn the blocker back on.")
    }

    private fun readLoop(fd: ParcelFileDescriptor) {
        val input = FileInputStream(fd.fileDescriptor)
        val buffer = ByteArray(32767)
        val poll = StructPollfd().apply { this.fd = fd.fileDescriptor; events = OsConstants.POLLIN.toShort() }
        // Packets are read and dropped. Polling with a timeout lets shutdown or a new interface end this thread.
        while (active && tun === fd) {
            try {
                poll.revents = 0
                if (Os.poll(arrayOf(poll), 1000) <= 0) continue
                if (poll.revents.toInt() and (OsConstants.POLLERR or OsConstants.POLLHUP or OsConstants.POLLNVAL) != 0) break
                val n = input.read(buffer)
                if (n < 0) break
                if (n > 0) count(buffer, n)
            } catch (e: ErrnoException) {
                if (e.errno != OsConstants.EINTR) break
            } catch (_: IOException) {
                break
            }
        }
        // The interface closed without Tessiv stopping or replacing it: blocking has ended and must not appear active.
        synchronized(this) { if (active && tun === fd) shutdown("The internet blocker's connection closed unexpectedly. Blocked apps can use the internet again.", "warning", expected = false) }
    }

    private fun count(packet: ByteArray, length: Int) { synchronized(owners) {
        val attempt = BlockerPlan.attempt(packet, length) ?: return
        attempts++
        if (Build.VERSION.SDK_INT < 29) return
        // Owner lookups are a system call each; they are cached per connection and limited to 50 a second.
        val key = "${attempt.protocol}|${attempt.source.contentHashCode()}|${attempt.sourcePort}|${attempt.destination.contentHashCode()}|${attempt.destinationPort}"
        owners[key]?.let { uid -> if (uid >= 0) perUid.merge(uid, 1L, Long::plus); return }
        val now = SystemClock.elapsedRealtime()
        if (now - lookupWindow > 1000) { lookupWindow = now; lookups = 0 }
        if (++lookups > 50) return
        val uid = try {
            getSystemService(ConnectivityManager::class.java).getConnectionOwnerUid(
                if (attempt.protocol == "tcp") OsConstants.IPPROTO_TCP else OsConstants.IPPROTO_UDP,
                InetSocketAddress(InetAddress.getByAddress(attempt.source), attempt.sourcePort),
                InetSocketAddress(InetAddress.getByAddress(attempt.destination), attempt.destinationPort))
        } catch (_: Exception) { -1 }
        owners[key] = uid
        if (owners.size > 500) owners.remove(owners.keys.first())
        if (uid >= 0) perUid.merge(uid, 1L, Long::plus)
    } }
}
