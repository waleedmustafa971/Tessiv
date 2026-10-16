package dev.tessiv.security.engine

import org.json.JSONArray
import org.json.JSONObject
import java.security.KeyFactory
import java.security.Signature
import java.security.spec.X509EncodedKeySpec
import java.util.Base64

data class IndicatorFamily(val name: String, val type: String, val packages: List<String>, val certificatesSha1: List<String>, val domains: List<String>, val source: String = "assoechap") {
    val stalkerware get() = type == "stalkerware"
    /** Advanced ("mercenary") spyware sold to governments, as documented by Amnesty International and MVT. */
    val advanced get() = type == "mercenary"
    val malicious get() = type != "watchware"
    /** Who documented it, in words a user can look up. */
    val credit get() = when (source) { "amnesty" -> "Amnesty International"; "mvt" -> "the MVT project"; else -> "Echap stalkerware indicators" }
    /** Plain words for what it is. */
    val kind get() = when (type) { "mercenary" -> "advanced spyware"; "watchware" -> "monitoring app"; else -> "stalkerware" }
}

data class OfficialApp(val name: String, val labels: List<String>, val packages: List<String>, val certificatesSha256: Set<String>)

/**
 * A signed, offline set of threat indicators. The pack is verified against a pinned key that is separate from the app
 * signing key before anything in it is used; a pack that fails verification is never loaded.
 */
class IndicatorPack private constructor(
    val version: Int, val created: String, val sources: JSONArray,
    val families: List<IndicatorFamily>, private val samples: Map<String, IndicatorFamily>, val officialApps: List<OfficialApp>,
) {
    private val byPackage = families.flatMap { f -> f.packages.map { it to f } }.toMap()
    private val byCertificate = families.flatMap { f -> f.certificatesSha1.map { it to f } }.toMap()
    // Only stalkerware infrastructure; monitoring-app vendors' own sites are ordinary companies.
    private val byDomain = families.filter { it.malicious }.flatMap { f -> f.domains.map { it to f } }.toMap()

    fun byPackage(name: String) = byPackage[name]
    fun byCertificate(sha1: String) = byCertificate[sha1.lowercase()]
    fun bySample(sha256: String) = samples[sha256.lowercase()]
    val domainCount get() = byDomain.size

    /** The listed domain or any of its subdomains; a listed subdomain never matches its parent. */
    fun byDomain(domain: String): IndicatorFamily? {
        var d = domain.lowercase().trimEnd('.')
        while (d.contains('.')) { byDomain[d]?.let { return it }; d = d.substringAfter('.') }
        return null
    }

    fun summary(): JSONObject = JSONObject().put("verified", true).put("version", version).put("created", created).put("sources", sources)
        .put("stalkerware", families.count { it.stalkerware }).put("watchware", families.count { it.type == "watchware" }).put("advanced", families.count { it.advanced })
        .put("packages", byPackage.size).put("certificates", byCertificate.size).put("domains", byDomain.size)
        .put("samples", samples.size).put("officialApps", officialApps.size)

    companion object {
        /** Public half of the pack-signing key (P-256). Its private half is kept outside the repository. */
        const val PUBLIC_KEY = "MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAElMz/e0pd1hBN/sYQL3ayIvh9fu6H/bZoy0qn/tj3NGXtLHznPbyuop7rOeIESKp9TIA1iND1Imx3fm9Miz7JdQ=="
        private const val MAX_BYTES = 8 * 1024 * 1024
        private val SHA1 = Regex("[0-9a-f]{40}")
        private val SHA256 = Regex("[0-9a-f]{64}")

        fun verify(pack: ByteArray, signatureBase64: String, publicKey: String = PUBLIC_KEY): Boolean = try {
            val key = KeyFactory.getInstance("EC").generatePublic(X509EncodedKeySpec(Base64.getDecoder().decode(publicKey)))
            Signature.getInstance("SHA256withECDSA").run { initVerify(key); update(pack); verify(Base64.getDecoder().decode(signatureBase64.trim())) }
        } catch (_: Exception) { false }

        /** Verifies, then parses with bounds. Throws when the signature or the schema is wrong. */
        fun load(pack: ByteArray, signatureBase64: String, publicKey: String = PUBLIC_KEY): IndicatorPack {
            require(pack.size <= MAX_BYTES) { "Pack too large" }
            require(verify(pack, signatureBase64, publicKey)) { "Signature does not verify" }
            val json = JSONObject(String(pack, Charsets.UTF_8))
            require(json.getInt("schemaVersion") == 1)
            val families = json.getJSONArray("families").let { a -> (0 until minOf(a.length(), 5000)).map { i ->
                val f = a.getJSONObject(i)
                IndicatorFamily(f.getString("name").take(80), when (f.getString("type")) { "watchware" -> "watchware"; "mercenary" -> "mercenary"; else -> "stalkerware" },
                    strings(f, "packages"), strings(f, "certificatesSha1").filter { it.matches(SHA1) },
                    strings(f, "domains").map { it.lowercase() }, f.optString("source", "assoechap").take(20))
            } }
            val samples = HashMap<String, IndicatorFamily>()
            json.optJSONArray("samples")?.let { a -> for (i in 0 until minOf(a.length(), 200_000)) {
                val row = a.getJSONArray(i); val sha = row.getString(0); val index = row.getInt(1)
                if (sha.matches(SHA256) && index in families.indices) samples[sha] = families[index]
            } }
            val official = json.optJSONArray("officialApps")?.let { a -> (0 until minOf(a.length(), 2000)).map { i ->
                val o = a.getJSONObject(i)
                OfficialApp(o.getString("name").take(80), strings(o, "labels"), strings(o, "packages"), strings(o, "certificatesSha256").map { it.lowercase() }.toSet())
            } }.orEmpty()
            return IndicatorPack(json.getInt("packVersion"), json.optString("created"), json.optJSONArray("sources") ?: JSONArray(), families, samples, official)
        }

        private fun strings(o: JSONObject, key: String): List<String> = o.optJSONArray(key)?.let { a -> (0 until minOf(a.length(), 10_000)).map { a.getString(it) } }.orEmpty()
    }
}
