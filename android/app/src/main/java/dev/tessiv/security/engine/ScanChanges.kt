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
                changes.add(ObservedChange(category, severity, title, "$name: $detail Noticed between checks."))
            }
            if (b == null) { add("applications", "New app noticed", "Installed since the last check. The exact install time is not known."); continue }
            if (a.optLong("lastUpdate") != b.optLong("lastUpdate") || a.optString("version") != b.optString("version") || a.optLong("versionCode") != b.optLong("versionCode"))
                add("applications", "App updated", "Version ${b.optString("version")} → ${a.optString("version")}.")
            if (a.optString("installer") != b.optString("installer")) add("applications", "App source changed", "Android now reports a different source for this app.")
            val before = permissions(b); val after = permissions(a)
            for (permission in (before.keys + after.keys).sorted()) {
                if (before[permission] != after[permission]) add("privacy", "Permission changed", "${friendly(permission)}: ${state(before[permission])} → ${state(after[permission])}.")
            }
            for ((key, label) in listOf("accessibilityEnabled" to "Screen control (accessibility)", "adminActive" to "Phone management (device admin)")) {
                if (b.has(key) && a.has(key) && a.getBoolean(key) != b.getBoolean(key))
                    add("privacy", "$label changed", if(a.getBoolean(key)) "Now switched on." else "Now switched off.", if(a.getBoolean(key)) "warning" else "neutral")
            }
            if (a.has("certificates") && b.has("certificates") && values(a.getJSONArray("certificates")) != values(b.getJSONArray("certificates")))
                add("applications", "Developer signature changed", "The signature that shows who built this app changed. Developers sometimes do this; it can also mean the app was replaced by a copy.", "warning")
            // Snapshots from before special-access collection have no "special" field and must not invent transitions.
            if (a.has("special") && b.has("special")) {
                val oldAccess = special(b); val newAccess = special(a)
                for (id in (oldAccess.keys + newAccess.keys).sorted()) {
                    val was = oldAccess[id]; val now = newAccess[id]
                    if (was == now || was == SpecialAccess.UNAVAILABLE || now == SpecialAccess.UNAVAILABLE) continue
                    add("privacy", "Powerful access changed", "${SpecialAccess.label(id)}: ${words(was)} → ${words(now)}.",
                        if (now == SpecialAccess.ALLOWED && id in SpecialAccess.sensitive) "warning" else "neutral")
                }
            }
        }
        // Disappearance alone can reflect visibility restrictions; only Android-reported changes count as removals.
        val visible = (0 until current.length()).map { current.getJSONObject(it).getString("packageName") }.toSet()
        for ((pkg, b) in old) if (pkg in removedConfirmed && pkg !in visible)
            changes.add(ObservedChange("applications", "neutral", "App removed", "${b.optString("name", pkg)} is no longer installed."))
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
    private fun state(value: Boolean?) = when(value) { null -> "not asked for"; true -> "allowed"; false -> "asked for, not allowed" }
    private fun words(value: String?) = when(value) { null -> "not asked for"; SpecialAccess.ALLOWED -> "allowed"; SpecialAccess.DENIED -> "not allowed"; else -> "unknown" }
    /** "android.permission.RECORD_AUDIO" → "Record audio". */
    fun friendly(permission: String) = permission.substringAfterLast('.').replace('_', ' ').lowercase().replaceFirstChar { it.uppercase() }
}
