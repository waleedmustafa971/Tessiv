package dev.tessiv.security.ai

import org.json.JSONArray
import org.json.JSONObject

/**
 * A downloadable model. [gated] models need the user's own Hugging Face token after accepting the license there.
 * [sha256] is pinned when the publisher makes it public, so the download is verified rather than trusted.
 */
data class ModelSpec(
    val id: String, val name: String, val version: String, val fileName: String,
    val expectedBytes: Long, val url: String, val repository: String, val license: String,
    val gated: Boolean, val sha256: String?, val minTotalRam: Long, val minFreeRamToLoad: Long,
)

object ModelCatalog {
    val gemma3_1b = ModelSpec(
        id = "gemma3-1b-it-int4",
        name = "Gemma 3 1B Instruct",
        version = "int4 · LiteRT-LM (litert-community/Gemma3-1B-IT)",
        fileName = "gemma3-1b-it-int4.litertlm",
        // Size published by the Hugging Face API on 2026-10-07; the hash is gated, so it is recorded on first install.
        expectedBytes = 584_417_280L,
        url = "https://huggingface.co/litert-community/Gemma3-1B-IT/resolve/main/gemma3-1b-it-int4.litertlm",
        repository = "https://huggingface.co/litert-community/Gemma3-1B-IT",
        license = "Gemma Terms of Use",
        gated = true, sha256 = null,
        // Phones sold as 4 GB report roughly 3.6-3.8 GiB to apps.
        minTotalRam = 3_500L * 1024 * 1024, minFreeRamToLoad = 1_200L * 1024 * 1024,
    )
    val gemma4_e2b = ModelSpec(
        id = "gemma-4-e2b-it",
        name = "Gemma 4 E2B Instruct",
        version = "LiteRT-LM CPU build (litert-community/gemma-4-E2B-it-litert-lm)",
        fileName = "gemma-4-E2B-it.litertlm",
        // Size and SHA-256 published by the Hugging Face API on 2026-10-07; the repository is not gated.
        expectedBytes = 2_588_147_712L,
        url = "https://huggingface.co/litert-community/gemma-4-E2B-it-litert-lm/resolve/main/gemma-4-E2B-it.litertlm",
        repository = "https://huggingface.co/litert-community/gemma-4-E2B-it-litert-lm",
        license = "Apache 2.0",
        gated = false, sha256 = "181938105e0eefd105961417e8da75903eacda102c4fce9ce90f50b97139a63c",
        // Phones sold as 6 GB report roughly 5.5-5.8 GiB to apps.
        minTotalRam = 5_400L * 1024 * 1024, minFreeRamToLoad = 2_600L * 1024 * 1024,
    )
    /** Largest first: the first model the device can run is the recommendation. */
    val all = listOf(gemma4_e2b, gemma3_1b)
    fun byId(id: String?) = all.firstOrNull { it.id == id }
    fun recommended(totalRam: Long) = all.firstOrNull { totalRam <= 0 || totalRam >= it.minTotalRam } ?: gemma3_1b
    val default = gemma3_1b
}

/** Whether this device can reasonably run the model. Decided before any load so a weak device gets a message, not a crash. */
data class Capability(val supported: Boolean, val reasons: List<String>)

object AiCapability {
    const val STORAGE_HEADROOM = 300L * 1024 * 1024

    fun evaluate(totalRam: Long, abis: List<String>, sdk: Int, runtimeLoadable: Boolean, spec: ModelSpec = ModelCatalog.default): Capability {
        val reasons = mutableListOf<String>()
        if ("arm64-v8a" !in abis) reasons.add("The on-device runtime needs a 64-bit ARM processor (arm64-v8a).")
        if (sdk < 26) reasons.add("Android 8.0 or newer is required.")
        if (totalRam in 1 until spec.minTotalRam) reasons.add("${spec.name} needs a phone with at least ${Math.round(spec.minTotalRam / 1_000_000_000.0 + 0.4)} GB of RAM; this device reports ${totalRam / (1024 * 1024)} MB.")
        if (!runtimeLoadable) reasons.add("The LiteRT-LM runtime could not be loaded on this device.")
        return Capability(reasons.isEmpty(), reasons)
    }

    fun canLoadNow(availableRam: Long, spec: ModelSpec = ModelCatalog.default): String? =
        if (availableRam in 0 until spec.minFreeRamToLoad) "Only ${availableRam / (1024 * 1024)} MB of memory is free. Close some apps and try again." else null

    fun canDownload(freeStorage: Long, spec: ModelSpec, alreadyDownloaded: Long): String? {
        val needed = spec.expectedBytes - alreadyDownloaded + STORAGE_HEADROOM
        return if (freeStorage in 0 until needed) "Not enough free storage: ${needed / (1024 * 1024)} MB needed." else null
    }
}

/** Engine lifecycle states reported to the UI. */
enum class EngineState { UNLOADED, LOADING, READY, GENERATING, ERROR }

/** Single source of truth for "is AI available right now, and if not, why". */
object AiAvailability {
    fun describe(enabled: Boolean, capability: Capability, installed: Boolean, downloading: Boolean, engine: EngineState, error: String?): JSONObject {
        val (state, available, message) = when {
            !enabled -> Triple("disabled", false, "AI Security Analyst is off. Tessiv works normally without it.")
            !capability.supported -> Triple("unsupported", false, capability.reasons.joinToString(" "))
            downloading -> Triple("downloading", false, "The model is downloading.")
            !installed -> Triple("not_installed", false, "Download or import the model to use the AI analyst.")
            engine == EngineState.ERROR -> Triple("error", false, error ?: "The model failed to load.")
            engine == EngineState.LOADING -> Triple("loading", false, "Loading the model into memory…")
            engine == EngineState.GENERATING -> Triple("generating", true, "Answering…")
            engine == EngineState.READY -> Triple("ready", true, "Loaded in memory and ready.")
            else -> Triple("installed", true, "Installed. It loads automatically when you ask something.")
        }
        return JSONObject().put("state", state).put("available", available).put("message", message)
    }
}

/**
 * Removes secrets and personal identifiers from any text before it reaches the model, and neutralises
 * attacker-controlled strings (app names can contain instructions) by flattening them to short single lines.
 */
object Sanitizer {
    private val patterns = listOf(
        // Keyword secrets first, and only with an explicit separator, so ordinary words after "token" survive.
        Regex("(?i)\\b(password|passwd|pwd|passcode|pin|secret|token|api[_-]?key|authorization)\\b\\s*[:=]\\s*\\S+") to "[secret]",
        Regex("(?i)\\bbearer\\s+\\S+") to "[secret]",
        Regex("eyJ[A-Za-z0-9_-]{8,}\\.[A-Za-z0-9_-]{8,}\\.[A-Za-z0-9_-]{8,}") to "[token]",
        Regex("\\b(hf|sk|ghp|gho|github_pat|xox[abpr]|AKIA|AIza)[A-Za-z0-9_\\-]{12,}\\b") to "[token]",
        Regex("[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\\.[A-Za-z]{2,}") to "[email]",
        Regex("(?i)\\b(https?|ftp|content|file)://\\S+") to "[url]",
        Regex("\\b[0-9a-fA-F]{32,}\\b") to "[hash]",
        Regex("\\b(?=[A-Za-z0-9_\\-]{32,}\\b)(?=[A-Za-z0-9_\\-]*[0-9])(?=[A-Za-z0-9_\\-]*[A-Za-z])[A-Za-z0-9_\\-]+\\b") to "[redacted]",
        Regex("\\b(?:\\d{1,3}\\.){3}\\d{1,3}\\b") to "[ip]",
        Regex("(?i)\\b(?:[0-9a-f]{1,4}:){3,7}[0-9a-f]{1,4}\\b") to "[ip]",
        Regex("\\+?\\d[\\d ()\\-]{8,}\\d") to "[number]",
    )

    fun text(input: String?, maxLength: Int = 240): String {
        if (input == null) return ""
        var s = input.replace(Regex("[\\p{Cntrl}&&[^\\n]]"), " ")
        for ((pattern, replacement) in patterns) s = pattern.replace(s, replacement)
        s = s.replace(Regex("\\s+"), " ").trim()
        return if (s.length > maxLength) s.take(maxLength - 1).trimEnd() + "…" else s
    }

    /** Names and labels come from other apps: single line, short, no markup that looks like instructions. */
    fun label(input: String?) = text(input, 60).replace(Regex("[<>{}\\[\\]`#]"), "")

    /** A user's question: secrets they may have pasted are redacted, length is bounded. */
    fun question(input: String?) = text(input, 500)
}

/** Converts a stored app record into the structured, minimal facts the model may see. */
object FindingFacts {
    private const val PLAY = "com.android.vending"
    private val grantedSignals = mapOf(
        "android.permission.READ_SMS" to "SMS_READ_GRANTED", "android.permission.CAMERA" to "CAMERA_GRANTED",
        "android.permission.RECORD_AUDIO" to "MICROPHONE_GRANTED", "android.permission.READ_CONTACTS" to "CONTACTS_GRANTED",
        "android.permission.ACCESS_FINE_LOCATION" to "PRECISE_LOCATION_GRANTED",
    )
    private val specialSignals = mapOf(
        "overlay" to "OVERLAY_ALLOWED", "install_apps" to "CAN_INSTALL_APPS", "notification_listener" to "NOTIFICATION_ACCESS",
        "usage_access" to "USAGE_ACCESS", "all_files" to "ALL_FILES_ACCESS", "write_settings" to "MODIFY_SYSTEM_SETTINGS",
        "background_location" to "BACKGROUND_LOCATION",
    )

    fun riskLevel(app: JSONObject, trusted: Boolean): String {
        if (trusted) return "TRUSTED_BY_USER"
        val findings = app.optJSONArray("findings") ?: JSONArray()
        val all = (0 until findings.length()).map { findings.getJSONObject(it) }
        return when {
            all.any { it.optString("severity") == "danger" } -> "CRITICAL_REVIEW"
            all.any { it.optString("priority") == "high" } -> "HIGH_REVIEW"
            all.any { it.optString("severity") == "warning" } -> "MODERATE_REVIEW"
            all.isNotEmpty() -> "INFORMATIONAL"
            else -> "NO_FINDINGS"
        }
    }

    fun signals(app: JSONObject): List<String> {
        val out = mutableListOf<String>()
        val system = app.optBoolean("system")
        if (system) out.add("SYSTEM_APP")
        else when (app.opt("installer")) { PLAY -> out.add("INSTALLED_FROM_PLAY"); null, JSONObject.NULL -> out.add("INSTALLER_UNKNOWN"); else -> out.add("SIDELOADED") }
        if (app.optBoolean("accessibilityEnabled")) out.add("ACCESSIBILITY_ENABLED")
        if (app.optBoolean("adminActive")) out.add("DEVICE_ADMIN_ACTIVE")
        val perms = app.optJSONArray("permissions") ?: JSONArray()
        for (i in 0 until perms.length()) { val p = perms.getJSONObject(i); if (p.optBoolean("granted")) grantedSignals[p.optString("name")]?.let { out.add(it) } }
        val special = app.optJSONArray("special") ?: JSONArray()
        for (i in 0 until special.length()) { val s = special.getJSONObject(i); if (s.optString("state") == "allowed") specialSignals[s.optString("id")]?.let { out.add(it) } }
        return out.distinct()
    }

    /** Only allowlisted fields leave this function. Certificates, hashes, file paths and full permission lists never do. */
    fun app(app: JSONObject, trusted: Boolean, network: JSONObject? = null): JSONObject {
        val findings = app.optJSONArray("findings") ?: JSONArray()
        val reasons = JSONArray()
        for (i in 0 until minOf(findings.length(), 6)) {
            val f = findings.getJSONObject(i)
            reasons.put(JSONObject().put("rule", Sanitizer.label(f.optString("id"))).put("priority", f.optString("priority", "informational")).put("explanation", Sanitizer.text(f.optString("explanation"), 220)))
        }
        return JSONObject().put("app", Sanitizer.label(app.optString("name"))).put("riskLevel", riskLevel(app, trusted))
            .put("signals", JSONArray(signals(app))).put("findings", reasons).also { if (network != null) it.put("network", network) }
    }
}

/** Condenses many timeline events into counts and a few notable lines, so raw history is never sent wholesale. */
object EventDigest {
    private val changeKinds = listOf(
        // Old and new titles, so history recorded before the wording change still counts.
        "appsFirstSeen" to listOf("Application first observed", "New app noticed"), "appsUpdated" to listOf("Application update observed", "App updated"),
        "appsRemoved" to listOf("Application removal observed", "App removed"), "permissionChanges" to listOf("Permission state changed", "Permission changed"),
        "specialAccessChanges" to listOf("Special access changed", "Accessibility service state changed", "Device administrator state changed", "Powerful access changed", "Screen control (accessibility) changed", "Phone management (device admin) changed"),
        "signingChanges" to listOf("Signing metadata changed", "Developer signature changed"), "deviceSettingChanges" to listOf("Device check changed", "Phone setting changed"),
        "dnsRuleChanges" to listOf("DNS rule added", "DNS rule removed", "Website blocked", "Website unblocked", "App blocked from websites", "App unblocked from websites"), "cacheCleans" to listOf("App cache cleared", "Automatic cache clean"),
    )

    /** Deterministic counts the model must not have to infer from wording. */
    fun changeCounts(events: List<JSONObject>): JSONObject {
        val out = JSONObject()
        for ((key, prefixes) in changeKinds) out.put(key, events.count { e -> prefixes.any { e.optString("title").startsWith(it) } })
        return out
    }

    fun build(events: JSONArray, since: Long, maxNotable: Int = 12): JSONObject {
        val inWindow = (0 until events.length()).map { events.getJSONObject(it) }.filter { it.optLong("time") >= since }
        val byTitle = inWindow.groupingBy { it.optString("title") }.eachCount()
        val notable = inWindow.sortedWith(compareByDescending<JSONObject> { if (it.optString("severity") == "warning" || it.optString("severity") == "danger") 1 else 0 }.thenByDescending { it.optLong("time") })
            .filter { it.optString("title") !in setOf("Application scan completed", "Apps checked", "Background check completed") }
            .take(maxNotable)
        return JSONObject().put("events", inWindow.size).put("warnings", inWindow.count { it.optString("severity") in setOf("warning", "danger") })
            .put("changes", changeCounts(inWindow))
            .put("countsByType", JSONObject(byTitle.entries.sortedByDescending { it.value }.take(12).associate { Sanitizer.label(it.key) to it.value }))
            .put("notable", JSONArray(notable.map { JSONObject().put("type", Sanitizer.label(it.optString("title"))).put("severity", it.optString("severity")).put("detail", Sanitizer.text(it.optString("detail"), 160)) }))
    }
}

/** Decides which parts of Tessiv's data a free-form question needs, so the model reads less and answers sooner. */
object QuestionRouter {
    enum class Topic { BATTERY, NETWORK, ACTIVITY, REVIEW, DEVICE, ACCESS }

    private val topicWords = mapOf(
        Topic.BATTERY to setOf("battery", "batteries", "power", "drain", "drains", "draining", "charge", "charging", "energy", "consume", "consumes", "consuming", "consumption", "heat", "hot", "warm", "overheating", "standby", "background"),
        Topic.NETWORK to setOf("data", "upload", "uploads", "uploading", "download", "downloading", "internet", "network", "dns", "traffic", "sending", "send", "sends", "wifi", "mobile", "lookups", "website", "websites", "domain", "domains", "online"),
        Topic.ACTIVITY to setOf("today", "happened", "happen", "unusual", "changed", "change", "changes", "new", "installed", "install", "updated", "update", "updates", "week", "recent", "recently", "removed", "lately", "yesterday"),
        Topic.REVIEW to setOf("review", "risk", "risky", "suspicious", "dangerous", "danger", "flagged", "flag", "malware", "virus", "viruses", "safe", "first", "priority", "worry", "threat", "threats", "spy", "spyware", "hacked", "trust"),
        Topic.DEVICE to setOf("device", "bootloader", "root", "rooted", "patch", "lock", "screen", "encryption", "encrypted", "debugging", "usb", "developer", "secure", "security"),
        Topic.ACCESS to setOf("access", "permission", "permissions", "camera", "microphone", "mic", "location", "notification", "notifications", "accessibility", "overlay", "admin", "contacts", "sms", "messages", "files", "storage", "listen", "listening", "read", "see", "track", "tracking"),
    )

    /** Capability words mapped to the signal names [FindingFacts.signals] produces. */
    private val accessWords = listOf(
        setOf("camera") to listOf("CAMERA_GRANTED"),
        setOf("microphone", "mic", "listen", "listening", "record") to listOf("MICROPHONE_GRANTED"),
        setOf("location", "track", "tracking", "gps") to listOf("PRECISE_LOCATION_GRANTED", "BACKGROUND_LOCATION"),
        setOf("notification", "notifications") to listOf("NOTIFICATION_ACCESS"),
        setOf("accessibility") to listOf("ACCESSIBILITY_ENABLED"),
        setOf("overlay", "draw") to listOf("OVERLAY_ALLOWED"),
        setOf("admin", "administrator") to listOf("DEVICE_ADMIN_ACTIVE"),
        setOf("sms", "messages", "texts") to listOf("SMS_READ_GRANTED"),
        setOf("contacts") to listOf("CONTACTS_GRANTED"),
        setOf("files", "storage") to listOf("ALL_FILES_ACCESS"),
        setOf("install", "sideload") to listOf("CAN_INSTALL_APPS"),
        setOf("usage") to listOf("USAGE_ACCESS"),
    )

    private fun words(q: String) = Regex("[a-z]+").findAll(q.lowercase()).map { it.value }.toSet()

    fun topics(question: String): Set<Topic> { val w = words(question); return topicWords.filterValues { it.any(w::contains) }.keys }

    fun accessSignals(question: String): List<String> { val w = words(question); return accessWords.filter { (k, _) -> k.any(w::contains) }.flatMap { it.second }.distinct() }
}

/**
 * Battery-related clues. Android does not let regular apps read per-app battery use, so this never claims to
 * measure drain; it lists what lets an app run (and spend power) in the background, plus screen and data time.
 */
object PowerFacts {
    const val NOTE = "Android does not let regular apps such as Tessiv read how much battery each app uses; only Settings > Battery shows that. " +
        "These are clues about what can use power, not measurements."
    private const val BOOT = "android.permission.RECEIVE_BOOT_COMPLETED"

    data class Usage(val app: String, val foregroundMinutes: Long, val serviceMinutes: Long, val dataMb: Double)

    private fun names(apps: List<JSONObject>, limit: Int) = JSONArray(apps.sortedBy { it.optBoolean("system") }.take(limit).map { Sanitizer.label(it.optString("name")) })
    private fun allowed(app: JSONObject, id: String): Boolean {
        val s = app.optJSONArray("special") ?: return false
        return (0 until s.length()).any { s.getJSONObject(it).let { o -> o.optString("id") == id && o.optString("state") == "allowed" } }
    }
    private fun requests(app: JSONObject, permission: String): Boolean {
        val p = app.optJSONArray("permissions") ?: return false
        return (0 until p.length()).any { p.getJSONObject(it).optString("name") == permission }
    }

    /** [usage] is null when Tessiv has no Usage access; [battery] comes from the live device status. */
    fun build(apps: List<JSONObject>, usage: List<Usage>?, battery: JSONObject?, limit: Int = 8): JSONObject {
        val user = apps.filter { !it.optBoolean("system") }
        val unrestricted = apps.filter { allowed(it, "battery_unrestricted") }
        val backgroundLocation = apps.filter { allowed(it, "background_location") }
        val out = JSONObject().put("note", NOTE)
        if (battery != null) out.put("phoneBattery", battery)
        out.put("unrestrictedBattery", JSONObject().put("meaning", "Exempt from Android's battery optimization, so they may keep running in the background.")
            .put("count", unrestricted.size).put("installedByUser", unrestricted.count { !it.optBoolean("system") }).put("apps", names(unrestricted, limit)))
        out.put("backgroundLocation", JSONObject().put("count", backgroundLocation.size).put("apps", names(backgroundLocation, limit)))
        out.put("userAppsThatStartAtBoot", user.count { requests(it, BOOT) })
        if (usage == null) out.put("usageToday", "Not available: Tessiv has not been given Usage access.")
        else {
            fun top(sel: (Usage) -> Number, unit: String) = JSONArray(usage.filter { sel(it).toDouble() > 0 }.sortedByDescending { sel(it).toDouble() }.take(5)
                .map { JSONObject().put("app", Sanitizer.label(it.app)).put(unit, sel(it)) })
            out.put("screenTimeLast24h", top({ it.foregroundMinutes }, "minutes"))
                .put("backgroundServiceTimeLast24h", top({ it.serviceMinutes }, "minutes"))
                .put("dataUsedToday", top({ it.dataMb }, "mb"))
        }
        return out
    }
}
