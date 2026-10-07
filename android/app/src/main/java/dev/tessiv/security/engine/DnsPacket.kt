package dev.tessiv.security.engine

import java.net.InetAddress

data class UdpPacket(val version: Int, val source: ByteArray, val destination: ByteArray, val sourcePort: Int, val destinationPort: Int, val payload: ByteArray)
data class TcpSegment(val version: Int, val source: ByteArray, val destination: ByteArray, val sourcePort: Int, val destinationPort: Int, val sequence: Long, val acknowledgement: Long, val flags: Int, val payloadLength: Int)

/** Bounded IPv4/IPv6 parsing and construction for the DNS monitor. Fragments and IPv6 extension headers are rejected, never guessed. */
object IpPackets {
    const val TCP = 6; const val UDP = 17
    const val FIN = 0x01; const val SYN = 0x02; const val RST = 0x04; const val ACK = 0x10

    private class Header(val version: Int, val protocol: Int, val source: ByteArray, val destination: ByteArray, val offset: Int, val end: Int)

    private fun header(data: ByteArray, length: Int): Header? {
        if (length < 1 || length > data.size) return null
        fun u(i: Int) = data[i].toInt() and 255
        return when (u(0) ushr 4) {
            4 -> {
                if (length < 20) return null
                val offset = (u(0) and 15) * 4; val total = (u(2) shl 8) or u(3)
                if (offset < 20 || total < offset || total > length) return null
                if (((u(6) shl 8) or u(7)) and 0x3fff != 0) return null
                Header(4, u(9), data.copyOfRange(12, 16), data.copyOfRange(16, 20), offset, total)
            }
            6 -> {
                if (length < 40) return null
                val total = 40 + ((u(4) shl 8) or u(5))
                if (total > length) return null
                Header(6, u(6), data.copyOfRange(8, 24), data.copyOfRange(24, 40), 40, total)
            }
            else -> null
        }
    }

    fun udp(data: ByteArray, length: Int = data.size): UdpPacket? {
        val h = header(data, length) ?: return null
        if (h.protocol != UDP || h.end - h.offset < 8) return null
        fun u(i: Int) = data[h.offset + i].toInt() and 255
        val udpLength = (u(4) shl 8) or u(5)
        if (udpLength < 8 || udpLength > h.end - h.offset) return null
        return UdpPacket(h.version, h.source, h.destination, (u(0) shl 8) or u(1), (u(2) shl 8) or u(3), data.copyOfRange(h.offset + 8, h.offset + udpLength))
    }

    fun tcp(data: ByteArray, length: Int = data.size): TcpSegment? {
        val h = header(data, length) ?: return null
        if (h.protocol != TCP || h.end - h.offset < 20) return null
        fun u(i: Int) = data[h.offset + i].toInt() and 255
        fun u32(i: Int) = (u(i).toLong() shl 24) or (u(i + 1).toLong() shl 16) or (u(i + 2).toLong() shl 8) or u(i + 3).toLong()
        val headerLength = (u(12) ushr 4) * 4
        if (headerLength < 20 || headerLength > h.end - h.offset) return null
        return TcpSegment(h.version, h.source, h.destination, (u(0) shl 8) or u(1), (u(2) shl 8) or u(3), u32(4), u32(8), u(13), h.end - h.offset - headerLength)
    }

    fun buildUdp(version: Int, source: ByteArray, destination: ByteArray, sourcePort: Int, destinationPort: Int, payload: ByteArray): ByteArray {
        val transport = ByteArray(8 + payload.size)
        put16(transport, 0, sourcePort); put16(transport, 2, destinationPort); put16(transport, 4, transport.size)
        payload.copyInto(transport, 8)
        var sum = checksum(pseudoHeader(version, source, destination, UDP, transport.size) + transport)
        if (sum == 0) sum = 0xffff
        put16(transport, 6, sum)
        return ip(version, UDP, source, destination, transport)
    }

    /** RST reply that makes TCP connections to the monitor's DNS address fail fast (DNS over TCP and opportunistic DNS-over-TLS probes). */
    fun buildReset(incoming: TcpSegment): ByteArray? {
        if (incoming.flags and RST != 0) return null
        val transport = ByteArray(20)
        put16(transport, 0, incoming.destinationPort); put16(transport, 2, incoming.sourcePort)
        val (sequence, acknowledgement, flags) = if (incoming.flags and ACK != 0) Triple(incoming.acknowledgement, 0L, RST)
            else Triple(0L, (incoming.sequence + incoming.payloadLength + (if (incoming.flags and SYN != 0) 1 else 0) + (if (incoming.flags and FIN != 0) 1 else 0)) and 0xffffffffL, RST or ACK)
        put32(transport, 4, sequence); put32(transport, 8, acknowledgement)
        transport[12] = (5 shl 4).toByte(); transport[13] = flags.toByte()
        put16(transport, 16, checksum(pseudoHeader(incoming.version, incoming.destination, incoming.source, TCP, 20) + transport))
        return ip(incoming.version, TCP, incoming.destination, incoming.source, transport)
    }

    private fun ip(version: Int, protocol: Int, source: ByteArray, destination: ByteArray, transport: ByteArray): ByteArray = if (version == 4) {
        val packet = ByteArray(20 + transport.size)
        packet[0] = 0x45; put16(packet, 2, packet.size); put16(packet, 6, 0x4000); packet[8] = 64; packet[9] = protocol.toByte()
        source.copyInto(packet, 12); destination.copyInto(packet, 16)
        put16(packet, 10, checksum(packet.copyOfRange(0, 20)))
        transport.copyInto(packet, 20); packet
    } else {
        val packet = ByteArray(40 + transport.size)
        packet[0] = 0x60; put16(packet, 4, transport.size); packet[6] = protocol.toByte(); packet[7] = 64
        source.copyInto(packet, 8); destination.copyInto(packet, 24); transport.copyInto(packet, 40); packet
    }

    private fun pseudoHeader(version: Int, source: ByteArray, destination: ByteArray, protocol: Int, length: Int): ByteArray = if (version == 4) {
        ByteArray(12).also { source.copyInto(it, 0); destination.copyInto(it, 4); it[9] = protocol.toByte(); put16(it, 10, length) }
    } else {
        ByteArray(40).also { source.copyInto(it, 0); destination.copyInto(it, 16); put32(it, 32, length.toLong()); it[39] = protocol.toByte() }
    }

    fun checksum(data: ByteArray): Int {
        var sum = 0L; var i = 0
        while (i + 1 < data.size) { sum += ((data[i].toInt() and 255) shl 8) or (data[i + 1].toInt() and 255); i += 2 }
        if (i < data.size) sum += (data[i].toInt() and 255) shl 8
        while (sum ushr 16 != 0L) sum = (sum and 0xffff) + (sum ushr 16)
        return (sum.inv() and 0xffff).toInt()
    }
    private fun put16(b: ByteArray, i: Int, v: Int) { b[i] = (v ushr 8).toByte(); b[i + 1] = v.toByte() }
    private fun put32(b: ByteArray, i: Int, v: Long) { b[i] = (v ushr 24).toByte(); b[i + 1] = (v ushr 16).toByte(); b[i + 2] = (v ushr 8).toByte(); b[i + 3] = v.toByte() }
}

data class DnsQuestion(val id: Int, val name: String, val type: Int, val end: Int)
data class DnsAnswer(val rcode: Int, val answers: Int, val addresses: List<String>)

/** DNS message handling limited to what the monitor needs: one-question queries, refusals, and answer summaries. */
object Dns {
    const val NOERROR = 0; const val SERVFAIL = 2; const val NXDOMAIN = 3
    private const val MAX_POINTERS = 64

    fun question(message: ByteArray): DnsQuestion? {
        if (message.size < 17) return null
        fun u(i: Int) = message[i].toInt() and 255
        if (u(2) and 0x80 != 0 || (u(2) ushr 3) and 15 != 0) return null
        if (((u(4) shl 8) or u(5)) != 1) return null
        val labels = mutableListOf<String>(); var i = 12; var length = 0
        while (true) {
            if (i >= message.size) return null
            val n = u(i)
            if (n == 0) { i++; break }
            if (n > 63 || i + 1 + n > message.size) return null
            length += n + 1; if (length > 255) return null
            labels.add(String(CharArray(n) { k -> val c = u(i + 1 + k); if (c in 0x21..0x7e) c.toChar().lowercaseChar() else '?' }))
            i += 1 + n
        }
        if (i + 4 > message.size) return null
        return DnsQuestion((u(0) shl 8) or u(1), if (labels.isEmpty()) "." else labels.joinToString("."), (u(i) shl 8) or u(i + 1), i + 4)
    }

    /** Builds a response carrying only the original question and the given response code. */
    fun refusal(query: ByteArray, question: DnsQuestion, rcode: Int): ByteArray {
        val response = query.copyOfRange(0, question.end)
        response[2] = (0x80 or (query[2].toInt() and 0x01)).toByte()
        response[3] = (0x80 or (rcode and 15)).toByte()
        for (i in 6 until 12) response[i] = 0
        return response
    }

    fun answer(message: ByteArray, expectedId: Int): DnsAnswer? {
        if (message.size < 12) return null
        fun u(i: Int) = message[i].toInt() and 255
        fun u16(i: Int) = (u(i) shl 8) or u(i + 1)
        if (u16(0) != expectedId || u(2) and 0x80 == 0) return null
        val questions = u16(4); val answers = u16(6)
        var i = 12
        repeat(questions) { i = skipName(message, i) ?: return DnsAnswer(u(3) and 15, answers, emptyList()); i += 4 }
        val addresses = mutableListOf<String>()
        for (k in 0 until minOf(answers, 64)) {
            i = skipName(message, i) ?: break
            if (i + 10 > message.size) break
            val type = u16(i); val rdLength = u16(i + 8); i += 10
            if (i + rdLength > message.size) break
            if (addresses.size < 8 && ((type == 1 && rdLength == 4) || (type == 28 && rdLength == 16)))
                addresses.add(InetAddress.getByAddress(message.copyOfRange(i, i + rdLength)).hostAddress ?: "")
            i += rdLength
        }
        return DnsAnswer(u(3) and 15, answers, addresses.filter { it.isNotEmpty() })
    }

    private fun skipName(message: ByteArray, start: Int): Int? {
        var i = start
        for (step in 0..MAX_POINTERS + 128) {
            if (i >= message.size) return null
            val n = message[i].toInt() and 255
            when {
                n == 0 -> return i + 1
                n and 0xc0 == 0xc0 -> return if (i + 2 <= message.size) i + 2 else null
                n and 0xc0 != 0 -> return null
                else -> i += 1 + n
            }
        }
        return null
    }

    private val label = Regex("[a-z0-9_]([a-z0-9_-]{0,61}[a-z0-9_])?")
    /** Lowercases and validates a user-entered domain rule; rejects wildcards, IP literals and malformed labels. */
    fun normalizeDomain(input: String): String? {
        val domain = input.trim().lowercase().removeSuffix(".").removePrefix("*.")
        if (domain.isEmpty() || domain.length > 253 || FirewallMatcher.canonicalIp(domain) != null) return null
        val labels = domain.split('.')
        return if (labels.all { label.matches(it) }) domain else null
    }
    fun matches(domain: String, rule: String) = domain == rule || domain.endsWith(".$rule")
    fun typeName(type: Int) = when (type) { 1 -> "A"; 2 -> "NS"; 5 -> "CNAME"; 6 -> "SOA"; 12 -> "PTR"; 15 -> "MX"; 16 -> "TXT"; 28 -> "AAAA"; 33 -> "SRV"; 64 -> "SVCB"; 65 -> "HTTPS"; else -> "TYPE$type" }
}
