package dev.tessiv.security.engine
import java.net.InetAddress

// Pure inspection primitives, NOT a traffic forwarding engine. Nothing consumes device traffic yet.
data class PacketMetadata(val version: Int, val protocol: Int, val destination: String, val port: Int?)
object PacketParser {
    fun parse(data: ByteArray): PacketMetadata? {
        if (data.isEmpty()) return null
        fun u(i: Int) = data[i].toInt() and 255
        val version = u(0) ushr 4
        val offset: Int; val protocol: Int; val destination: ByteArray; val total: Int
        when(version) {
            4 -> {
                if(data.size < 20) return null
                offset = (u(0) and 15) * 4; total = (u(2) shl 8) or u(3)
                if(offset < 20 || total < offset || total > data.size) return null
                // Reject fragmented packets instead of interpreting fragment payload as a transport header.
                if(((u(6) shl 8) or u(7)) and 0x3fff != 0) return null
                protocol = u(9); destination = data.copyOfRange(16,20)
            }
            6 -> {
                if(data.size < 40) return null
                total = 40 + ((u(4) shl 8) or u(5)); offset = 40
                if(total > data.size) return null
                protocol = u(6); destination = data.copyOfRange(24,40)
                // Extension headers need a separate bounded parser; not supported here.
                if(protocol !in setOf(6,17,58)) return null
            }
            else -> return null
        }
        val port = if(protocol == 6 || protocol == 17) {
            val minSize = if(protocol == 6) 20 else 8
            if(total - offset < minSize) return null
            if(protocol == 17) { val len = (u(offset+4) shl 8) or u(offset+5); if(len < 8 || len > total-offset) return null }
            if(protocol == 6) { val len = (u(offset+12) ushr 4) * 4; if(len < 20 || len > total-offset) return null }
            (u(offset+2) shl 8) or u(offset+3)
        } else null
        return PacketMetadata(version, protocol, InetAddress.getByAddress(destination).hostAddress ?: return null, port)
    }
}
object FirewallMatcher {
    // Numeric addresses only; never resolve untrusted hostnames through this validator.
    fun canonicalIp(value: String): String? = try {
        if(value.isEmpty() || value.length > 45 || value.contains('%')) null
        else if(value.contains(':') && value.matches(Regex("[0-9a-fA-F:.]+"))) InetAddress.getByName(value).hostAddress
        else if(value.matches(Regex("[0-9]{1,3}(\\.[0-9]{1,3}){3}")) && value.split('.').all { it.toInt() in 0..255 }) value.split('.').joinToString(".") { it.toInt().toString() }
        else null
    } catch (_: Exception) { null }
    fun matches(rule: String, destination: String) = canonicalIp(rule)?.let { it == canonicalIp(destination) } ?: false
}
class UploadThreshold(private val bytes: Long, private val windowMs: Long) {
    init { require(bytes > 0 && windowMs > 0) }
    private var start = -1L; private var total = 0L; private var alerted = false
    fun observe(now: Long, uploaded: Long): Boolean {
        require(now >= 0 && uploaded >= 0)
        if(start == -1L || now < start || now - start >= windowMs) { start = now; total = 0; alerted = false }
        total = if(Long.MAX_VALUE - total < uploaded) Long.MAX_VALUE else total + uploaded
        if(total >= bytes && !alerted) { alerted = true; return true }
        return false
    }
}
