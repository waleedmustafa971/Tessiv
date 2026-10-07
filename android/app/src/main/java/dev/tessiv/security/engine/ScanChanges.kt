package dev.tessiv.security.engine

import org.json.JSONArray
import org.json.JSONObject

data class ObservedChange(val category: String, val severity: String, val title: String, val detail: String)

/** Snapshot comparisons establish observations between audits, not exact access times. */
object ScanChanges {
    /** [removedConfirmed]: packages Android reported as changed that are no longer installed, so their removal is an observation, not an inference. */
    fun compare(previous: JSONArray, current: JSONArray, baselineExists: Boolean, removedConfirmed: Set<String> = emptySet()): List<ObservedChange> {
        if (!baselineExists) return emptyList()
        val old = (0 until previous.length()).associate { val a = previous.getJSONObject(it); a.getString("packageName") to a }
        val changes = mutableListOf<ObservedChange>()
        for (i in 0 until current.length()) {
            val a = current.getJSONObject(i)
            val b = old[a.getString("packageName")]
            val name = a.getString("name")
            fun add(category: String, title: String, detail: String, severity: String = "neutral") {
                changes.add(ObservedChange(category, severity, title, "$name: $detail Observed between audits; this is not a sensor-access event."))
            }
            if (b == null) { add("applications", "Application first observed", "Now visible to PackageManager; this does not establish an exact installation time."); continue }
            if (a.optLong("lastUpdate") != b.optLong("lastUpdate") || a.optString("version") != b.optString("version") || a.optLong("versionCode") != b.optLong("versionCode"))
                add("applications", "Application update observed", "Version ${b.optString("version")} → ${a.optString("version")} or update timestamp changed.")
            if (a.optString("installer") != b.optString("installer")) add("applications", "Installer metadata changed", "Installation-source metadata changed; unavailable values do not establish sideloading.")
            val before = permissions(b); val after = permissions(a)
            for (permission in (before.keys + after.keys).sorted()) {
                if (before[permission] != after[permission]) add("privacy", "Permission state changed", "$permission: ${state(before[permission])} → ${state(after[permission])}.")
            }
            for ((key, label) in listOf("accessibilityEnabled" to "Accessibility service", "adminActive" to "Device administrator")) {
                if (b.has(key) && a.has(key) && a.getBoolean(key) != b.getBoolean(key))
                    add("privacy", "$label state changed", if(a.getBoolean(key)) "Access is now enabled." else "Access is now disabled.", if(a.getBoolean(key)) "warning" else "neutral")
            }
            if (a.has("certificates") && b.has("certificates") && values(a.getJSONArray("certificates")) != values(b.getJSONArray("certificates")))
                add("applications", "Signing metadata changed", "Visible certificate history changed. Legitimate signer rotation is possible; this is not a malware verdict.", "warning")
            // Snapshots from before special-access collection have no "special" field and must not invent transitions.
            if (a.has("special") && b.has("special")) {
                val oldAccess = special(b); val newAccess = special(a)
                for (id in (oldAccess.keys + newAccess.keys).sorted()) {
                    val was = oldAccess[id]; val now = newAccess[id]
                    if (was == now || was == SpecialAccess.UNAVAILABLE || now == SpecialAccess.UNAVAILABLE) continue
                    add("privacy", "Special access changed", "${SpecialAccess.label(id)}: ${was ?: "not requested"} → ${now ?: "not requested"}.",
                        if (now == SpecialAccess.ALLOWED && id in SpecialAccess.sensitive) "warning" else "neutral")
                }
            }
        }
        // Disappearance alone can reflect visibility restrictions; only Android-reported changes count as removals.
        val visible = (0 until current.length()).map { current.getJSONObject(it).getString("packageName") }.toSet()
        for ((pkg, b) in old) if (pkg in removedConfirmed && pkg !in visible)
            changes.add(ObservedChange("applications", "neutral", "Application removal observed", "${b.optString("name", pkg)}: Android reported a package change and the app is no longer installed."))
        return changes
    }
    private fun special(a: JSONObject): Map<String, String> {
        val s = a.optJSONArray("special") ?: JSONArray()
        return (0 until s.length()).associate { val row = s.getJSONObject(it); row.getString("id") to row.getString("state") }
    }
    private fun permissions(a: JSONObject): Map<String, Boolean> {
        val p = a.optJSONArray("permissions") ?: JSONArray()
        return (0 until p.length()).associate { val row = p.getJSONObject(it); row.getString("name") to row.getBoolean("granted") }
    }
    private fun values(a: JSONArray) = (0 until a.length()).map { a.getString(it) }.toSet()
    private fun state(value: Boolean?) = when(value) { null -> "not requested"; true -> "granted"; false -> "requested, not granted" }
}
