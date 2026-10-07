package dev.tessiv.security.engine

import java.security.MessageDigest
import java.security.cert.X509Certificate

/** One DER element. Only the subset used by Android key attestation is decoded. */
class DerValue(val tagClass: Int, val constructed: Boolean, val tag: Int, val content: ByteArray) {
    fun children(): List<DerValue> { require(constructed) { "Primitive value has no children" }; return Der.readAll(content) }
    fun integer(): Long {
        require(tagClass == 0 && (tag == 2 || tag == 10)) { "Not an integer" }
        require(content.size in 1..8) { "Unsupported integer size" }
        var value = if (content[0] < 0) -1L else 0L
        content.forEach { value = (value shl 8) or (it.toLong() and 255) }
        return value
    }
    fun boolean(): Boolean { require(tagClass == 0 && tag == 1 && content.size == 1) { "Not a boolean" }; return content[0].toInt() != 0 }
    fun octets(): ByteArray { require(tagClass == 0 && tag == 4) { "Not an octet string" }; return content }
}

/** Bounded DER reader: rejects indefinite lengths, oversized tags and truncated input instead of guessing. */
object Der {
    fun read(data: ByteArray, start: Int = 0): Pair<DerValue, Int> {
        var i = start
        fun next(): Int { require(i < data.size) { "Truncated DER" }; return data[i++].toInt() and 255 }
        val first = next()
        var tag = first and 0x1f
        if (tag == 0x1f) {
            tag = 0
            for (count in 1..4) { val b = next(); tag = (tag shl 7) or (b and 0x7f); if (b and 0x80 == 0) break; require(count < 4) { "Tag too large" } }
        }
        var length = next()
        if (length and 0x80 != 0) {
            val bytes = length and 0x7f
            require(bytes in 1..3) { "Unsupported DER length" }
            length = 0
            repeat(bytes) { length = (length shl 8) or next() }
        }
        require(length <= data.size - i) { "Truncated DER value" }
        return DerValue(first ushr 6, first and 0x20 != 0, tag, data.copyOfRange(i, i + length)) to i + length
    }
    fun readAll(data: ByteArray): List<DerValue> {
        val values = mutableListOf<DerValue>(); var i = 0
        while (i < data.size) { val (value, end) = read(data, i); values.add(value); i = end; require(values.size <= 1024) { "Too many DER elements" } }
        return values
    }
}

data class RootOfTrust(val deviceLocked: Boolean, val verifiedBootState: Int)
data class AttestationRecord(
    val attestationVersion: Long, val securityLevel: Int, val keymasterSecurityLevel: Int, val challenge: ByteArray,
    val rootOfTrust: RootOfTrust?, val osPatchLevel: Long?, val vendorPatchLevel: Long?, val bootPatchLevel: Long?,
)
data class ChainResult(val signaturesValid: Boolean, val anchoredToGoogle: Boolean, val reason: String)

/** Parses Android key attestation (KeyDescription) records and verifies certificate chains against pinned Google roots. */
object Attestation {
    const val OID = "1.3.6.1.4.1.11129.2.1.17"
    const val SOFTWARE = 0; const val TRUSTED_ENVIRONMENT = 1; const val STRONGBOX = 2
    const val VERIFIED = 0; const val SELF_SIGNED = 1; const val UNVERIFIED = 2; const val FAILED = 3
    // SHA-256 of the SubjectPublicKeyInfo of Google's hardware attestation roots, from
    // developer.android.com/privacy-and-security/security-key-attestation (retrieved 2026-10-07).
    // Every published RSA root certificate shares one key; the 2025 ECDSA root ("Key Attestation CA1") has its own.
    val ROOT_KEY_PINS = setOf(
        "feb2ea7551ee316ed4bb443c8293b884dbfdea40b603ee3e4f4a897e4580fbae",
        "3ee44512a1af2beb39c889490c60ea3f82e43f5d5a5532f5ab9419f676cd07ec",
    )
    private const val ROOT_OF_TRUST = 704; private const val OS_PATCH = 706; private const val VENDOR_PATCH = 718; private const val BOOT_PATCH = 719

    /** [extension] is the raw value of X509Certificate.getExtensionValue(OID): an OCTET STRING wrapping KeyDescription. */
    fun parseExtension(extension: ByteArray): AttestationRecord = parse(Der.read(extension).first.octets())

    fun parse(keyDescription: ByteArray): AttestationRecord {
        val root = Der.read(keyDescription).first
        require(root.tagClass == 0 && root.tag == 16) { "KeyDescription is not a sequence" }
        val fields = root.children()
        require(fields.size >= 8) { "KeyDescription is incomplete" }
        val software = authorizations(fields[6]); val hardware = authorizations(fields[7])
        val securityLevel = fields[1].integer().toInt()
        // Root of trust is only meaningful when enforced by secure hardware.
        val trust = if (securityLevel != SOFTWARE) hardware[ROOT_OF_TRUST]?.let { rootOfTrust(it) } else null
        fun patch(tag: Int) = (hardware[tag] ?: software[tag])?.let { Der.read(it.content).first.integer() }
        return AttestationRecord(fields[0].integer(), securityLevel, fields[3].integer().toInt(), fields[4].octets(), trust, patch(OS_PATCH), patch(VENDOR_PATCH), patch(BOOT_PATCH))
    }

    private fun authorizations(list: DerValue): Map<Int, DerValue> {
        require(list.tagClass == 0 && list.tag == 16) { "AuthorizationList is not a sequence" }
        return list.children().filter { it.tagClass == 2 }.associateBy { it.tag }
    }

    private fun rootOfTrust(explicit: DerValue): RootOfTrust {
        val sequence = Der.read(explicit.content).first.children()
        require(sequence.size >= 3) { "RootOfTrust is incomplete" }
        return RootOfTrust(sequence[1].boolean(), sequence[2].integer().toInt())
    }

    fun spkiPin(certificate: X509Certificate): String = hex(MessageDigest.getInstance("SHA-256").digest(certificate.publicKey.encoded))

    /** Signature checks only. Revocation (Google's online status list) and validity dates are intentionally not evaluated here. */
    fun verifyChain(chain: List<X509Certificate>): ChainResult {
        if (chain.size < 2) return ChainResult(false, false, "The attestation certificate chain is too short to verify.")
        for (i in 0 until chain.size - 1) {
            try { chain[i].verify(chain[i + 1].publicKey) } catch (_: Exception) { return ChainResult(false, false, "Certificate ${i + 1} is not signed by the next certificate in the chain.") }
        }
        val root = chain.last()
        try { root.verify(root.publicKey) } catch (_: Exception) { return ChainResult(false, false, "The chain does not end in a self-signed root.") }
        return if (spkiPin(root) in ROOT_KEY_PINS) ChainResult(true, true, "Chain verifies to a pinned Google hardware attestation root. Revocation status was not checked online.")
        else ChainResult(true, false, "Chain ends in a root that is not one of Google's published attestation roots.")
    }

    fun bootStateName(state: Int) = when (state) { VERIFIED -> "Verified"; SELF_SIGNED -> "Self-signed"; UNVERIFIED -> "Unverified"; FAILED -> "Failed"; else -> "Unknown ($state)" }
    fun securityLevelName(level: Int) = when (level) { SOFTWARE -> "Software"; TRUSTED_ENVIRONMENT -> "Trusted execution environment"; STRONGBOX -> "StrongBox secure element"; else -> "Unknown ($level)" }
    private fun hex(data: ByteArray) = data.joinToString("") { "%02x".format(it.toInt() and 255) }
}
