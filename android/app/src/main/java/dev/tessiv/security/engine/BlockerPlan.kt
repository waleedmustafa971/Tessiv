package dev.tessiv.security.engine

/**
 * Pure rules for the per-app internet blocker. The VPN lists only the blocked apps as allowed applications, so an
 * empty list would capture every app on the phone: a selection that validates to nothing must never start.
 */
object BlockerPlan {
    const val MAX_APPS = 500
    private val packageName = Regex("[A-Za-z][A-Za-z0-9_]*(\\.[A-Za-z0-9_]+)+")

    /** Comma-separated setting value to a sorted, de-duplicated list; malformed entries are dropped. */
    fun parse(value: String): List<String> =
        value.split(',').map { it.trim() }.filter { it.length in 3..255 && packageName.matches(it) }.distinct().sorted().take(MAX_APPS)

    fun valid(value: String) = value.length <= 40_000 && (value.isEmpty() || value.split(',').all { packageName.matches(it.trim()) })

    data class Plan(val packages: List<String>, val skipped: List<String>, val error: String?)

    fun plan(requested: List<String>, self: String, installed: (String) -> Boolean): Plan {
        if (requested.isEmpty()) return Plan(emptyList(), emptyList(), "Choose at least one app to block.")
        val withoutSelf = requested.filter { it != self }
        val (present, missing) = withoutSelf.partition(installed)
        val skipped = missing + requested.filter { it == self }
        if (present.isEmpty()) return Plan(emptyList(), skipped,
            if (withoutSelf.isEmpty()) "Tessiv can't block itself. Choose another app." else "None of the chosen apps is installed any more. Choose apps again.")
        return Plan(present, skipped, null)
    }

    data class Attempt(val version: Int, val protocol: String, val source: ByteArray, val sourcePort: Int, val destination: ByteArray, val destinationPort: Int)

    /** A packet that starts a connection: a TCP SYN without ACK, or any UDP datagram. Retransmissions are counted again. */
    fun attempt(packet: ByteArray, length: Int = packet.size): Attempt? {
        IpPackets.tcp(packet, length)?.let { t ->
            val syn = t.flags and 0x02 != 0; val ack = t.flags and 0x10 != 0
            return if (syn && !ack) Attempt(t.version, "tcp", t.source, t.sourcePort, t.destination, t.destinationPort) else null
        }
        IpPackets.udp(packet, length)?.let { u -> return Attempt(u.version, "udp", u.source, u.sourcePort, u.destination, u.destinationPort) }
        return null
    }
}
