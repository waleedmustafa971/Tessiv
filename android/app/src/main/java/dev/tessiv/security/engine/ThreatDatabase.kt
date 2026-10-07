package dev.tessiv.security.engine
import org.json.JSONObject
import java.net.URI
data class ThreatSignature(val sha256: String, val label: String, val source: String)
data class ThreatDatabase(val version: Int, val signatures: List<ThreatSignature>) {
    fun match(sha256: String): ThreatSignature?=signatures.firstOrNull { it.sha256==sha256 }
    companion object {
        fun parse(input: String): ThreatDatabase {
            require(input.length<=5*1024*1024)
            val json=JSONObject(input)
            require(json.opt("schemaVersion")==1)
            val version=json.opt("databaseVersion"); require(version is Int && version>=1)
            val rows=json.getJSONArray("signatures"); require(rows.length()<=10000)
            val seen=mutableSetOf<String>(); val signatures=mutableListOf<ThreatSignature>()
            for(i in 0 until rows.length()) {
                val row=rows.getJSONObject(i); val sha=row.getString("sha256"); val label=row.getString("label"); val source=row.getString("source")
                require(sha.matches(Regex("[0-9a-f]{64}")) && seen.add(sha))
                require(label.length in 1..200 && source.length<=2048)
                val uri=URI(source);require(uri.scheme=="https" && !uri.host.isNullOrEmpty() && uri.userInfo==null)
                signatures.add(ThreatSignature(sha,label,source))
            }
            return ThreatDatabase(version,signatures)
        }
    }
}
