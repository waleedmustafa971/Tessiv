package dev.tessiv.security.ai

import android.app.usage.UsageStatsManager
import android.content.Context
import android.os.Build
import dev.tessiv.security.data.SecurityDatabase
import dev.tessiv.security.device.Vitals
import dev.tessiv.security.network.NetworkMonitor
import dev.tessiv.security.network.Traffic
import org.json.JSONArray
import org.json.JSONObject
import java.util.Calendar

/**
 * Assembles the only facts the model may see for each task, from Tessiv's own database.
 * Everything passes through [FindingFacts], [EventDigest] or [Sanitizer]; domains, certificates, file names
 * and raw network events are never included.
 */
class SecurityContext(private val context: Context) {
    private val db = SecurityDatabase.get(context)
    private val rank = mapOf("CRITICAL_REVIEW" to 5, "HIGH_REVIEW" to 4, "MODERATE_REVIEW" to 3, "INFORMATIONAL" to 2, "NO_FINDINGS" to 1, "TRUSTED_BY_USER" to 0)

    private fun apps() = db.array("installed_application").let { a -> (0 until a.length()).map { a.getJSONObject(it) } }
    private fun startOfDay(daysBack: Int = 0) = Calendar.getInstance().apply { set(Calendar.HOUR_OF_DAY, 0); set(Calendar.MINUTE, 0); set(Calendar.SECOND, 0); set(Calendar.MILLISECOND, 0); add(Calendar.DAY_OF_YEAR, -daysBack) }.timeInMillis

    /** Counts only: how many lookups and distinct names, never the names themselves. */
    private fun networkFor(pkg: String, usage: JSONObject?): JSONObject {
        val rows = db.connections(5000)
        val mine = (0 until rows.length()).map { rows.getJSONObject(it) }.filter { it.optString("packageName") == pkg }
        val out = JSONObject().put("dnsMonitorRunning", NetworkMonitor.running)
            .put("lookupsRecorded", mine.sumOf { it.optLong("queries") }).put("distinctHostnames", mine.size).put("refusedLookups", mine.sumOf { it.optLong("blocked") })
        usage?.optJSONArray("apps")?.let { list -> (0 until list.length()).map { list.getJSONObject(it) }.firstOrNull { it.optString("packageName") == pkg } }?.let {
            out.put("uploadMbToday", mb(it.optLong("wifiTx") + it.optLong("mobileTx"))).put("downloadMbToday", mb(it.optLong("wifiRx") + it.optLong("mobileRx")))
        }
        return out
    }
    private fun mb(bytes: Long) = Math.round(bytes / 104857.6) / 10.0
    private fun usageToday() = try { Traffic.appUsage(context, startOfDay(), System.currentTimeMillis()).takeIf { it.optBoolean("available") } } catch (_: Exception) { null }

    fun forApp(pkg: String): JSONObject {
        val app = apps().firstOrNull { it.optString("packageName") == pkg } ?: return JSONObject().put("error", "Tessiv has no scan record for this app.")
        return FindingFacts.app(app, pkg in db.trusted(), networkFor(pkg, usageToday())).put("confirmedThreat", false)
    }

    private fun deviceReview(): JSONArray {
        val checks = try { JSONObject(db.setting("integrity", "{}")).optJSONArray("checks") } catch (_: Exception) { null } ?: return JSONArray()
        return JSONArray((0 until checks.length()).map { checks.getJSONObject(it) }.filter { it.optString("status") == "review" }
            .map { JSONObject().put("check", Sanitizer.label(it.optString("title"))).put("value", Sanitizer.label(it.optString("value"))) })
    }

    private fun ranked(): List<Pair<JSONObject, String>> {
        val trusted = db.trusted()
        return apps().map { it to FindingFacts.riskLevel(it, it.optString("packageName") in trusted) }.sortedByDescending { rank[it.second] ?: 0 }
    }

    private fun overview(): JSONObject {
        val counts = ranked().groupingBy { it.second }.eachCount()
        fun n(level: String) = counts[level] ?: 0
        // Explicit names: small models misread bare level tables and raw epoch timestamps.
        val last = db.setting("lastScan", "").toLongOrNull()
        return JSONObject().put("appsAnalyzed", counts.values.sum())
            .put("appsNeedingReview", n("CRITICAL_REVIEW") + n("HIGH_REVIEW") + n("MODERATE_REVIEW"))
            .put("appsNeedingReviewByPriority", JSONObject().put("critical", n("CRITICAL_REVIEW")).put("high", n("HIGH_REVIEW")).put("moderate", n("MODERATE_REVIEW")))
            .put("appsWithInformationalSignalsOnly", n("INFORMATIONAL")).put("appsWithNoFindings", n("NO_FINDINGS")).put("appsTrustedByUser", n("TRUSTED_BY_USER"))
            .put("lastAudit", if (last == null) "never" else java.text.SimpleDateFormat("yyyy-MM-dd HH:mm", java.util.Locale.US).format(java.util.Date(last)))
    }

    private fun uploaders(): JSONArray {
        val usage = usageToday() ?: return JSONArray().put(JSONObject().put("note", "Per-app data usage needs Usage access, which is not granted."))
        val list = usage.optJSONArray("apps") ?: JSONArray()
        return JSONArray((0 until list.length()).map { list.getJSONObject(it) }.sortedByDescending { it.optLong("wifiTx") + it.optLong("mobileTx") }.take(5)
            .map { JSONObject().put("app", Sanitizer.label(it.optString("app"))).put("uploadMbToday", mb(it.optLong("wifiTx") + it.optLong("mobileTx"))) })
    }

    /**
     * Screen and foreground-service time from Android's usage stats for about the last 24 hours (its buckets do not
     * start at midnight, so "today" would overstate), joined with today's data use. Null without Usage access.
     */
    private fun usageForPower(): List<PowerFacts.Usage>? {
        if (!Traffic.usageAccess(context)) return null
        val stats = try { context.getSystemService(UsageStatsManager::class.java).queryAndAggregateUsageStats(System.currentTimeMillis() - 86_400_000L, System.currentTimeMillis()) } catch (_: Exception) { return null }
        val names = apps().associate { it.optString("packageName") to it.optString("name") }
        val data = usageToday()?.optJSONArray("apps")?.let { a -> (0 until a.length()).map { a.getJSONObject(it) } }.orEmpty()
            .filter { it.optString("packageName").isNotEmpty() && !it.isNull("packageName") }.associate { it.optString("packageName") to it.optLong("total") }
        return (stats.keys + data.keys).filter { it != context.packageName }.map { pkg ->
            val u = stats[pkg]
            val service = if (u != null && Build.VERSION.SDK_INT >= 29) u.totalTimeForegroundServiceUsed else 0L
            PowerFacts.Usage(names[pkg] ?: pkg, (u?.totalTimeInForeground ?: 0L) / 60_000, service / 60_000, mb(data[pkg] ?: 0L))
        }
    }

    private fun batteryNow(): JSONObject? = try {
        val v = Vitals.read(context); val b = v.optJSONObject("battery")
        b?.let { JSONObject().put("levelPercent", it.optDouble("level").takeIf { l -> !l.isNaN() }?.let { l -> Math.round(l) } ?: JSONObject.NULL)
            .put("charging", it.optBoolean("charging")).put("temperatureC", it.opt("temperature")).put("batterySaverOn", v.optBoolean("powerSave")) }
    } catch (_: Exception) { null }

    /** Which apps hold each capability the question asks about; apps the user installed are listed first. */
    private fun holders(all: List<JSONObject>, signals: List<String>): JSONObject {
        val bySignal = all.map { it to FindingFacts.signals(it) }
        val out = JSONObject()
        for (signal in signals) {
            val list = bySignal.filter { signal in it.second }.map { it.first }.sortedBy { it.optBoolean("system") }
            out.put(signal, JSONObject().put("count", list.size).put("installedByUser", list.count { !it.optBoolean("system") })
                .put("apps", JSONArray(list.take(10).map { Sanitizer.label(it.optString("name")) })))
        }
        return out
    }

    /** Only the parts of Tessiv's data that the question needs: less to read means a faster answer on a phone CPU. */
    fun forQuestion(question: String): JSONObject {
        val q = question.lowercase()
        val trusted = db.trusted()
        val all = apps()
        val mentioned = all.filter { a -> val name = a.optString("name").lowercase(); name.length >= 3 && name in q }.take(3)
        val topics = QuestionRouter.topics(question).toMutableSet()
        val access = QuestionRouter.accessSignals(question)
        if (access.isNotEmpty()) topics.add(QuestionRouter.Topic.ACCESS)
        // No recognisable topic: give the broad picture rather than nothing.
        if (topics.isEmpty() && mentioned.isEmpty()) topics.addAll(listOf(QuestionRouter.Topic.REVIEW, QuestionRouter.Topic.ACTIVITY))
        val out = JSONObject().put("overview", overview())
        if (mentioned.isNotEmpty()) out.put("appsMentioned", JSONArray(mentioned.map { FindingFacts.app(it, it.optString("packageName") in trusted, networkFor(it.optString("packageName"), null)) }))
        if (QuestionRouter.Topic.REVIEW in topics)
            out.put("topReview", JSONArray(ranked().filter { (rank[it.second] ?: 0) >= 3 }.take(8).map { (a, level) -> JSONObject().put("app", Sanitizer.label(a.optString("name"))).put("riskLevel", level).put("signals", JSONArray(FindingFacts.signals(a))) }))
        if (QuestionRouter.Topic.ACTIVITY in topics) out.put("today", EventDigest.build(db.array("security_event", "ORDER BY time DESC LIMIT 500"), startOfDay(), 8))
        if (QuestionRouter.Topic.DEVICE in topics) out.put("deviceChecksNeedingReview", deviceReview())
        if (QuestionRouter.Topic.NETWORK in topics)
            out.put("network", JSONObject().put("dnsMonitorRunning", NetworkMonitor.running).put("topUploadersToday", uploaders())
                .put("note", "Android records per-app totals for the whole day; it does not separate background from foreground use."))
        // Tessiv itself needs unrestricted battery for the background watch; listing it would only be noise here.
        if (QuestionRouter.Topic.BATTERY in topics) out.put("battery", PowerFacts.build(all.filter { it.optString("packageName") != context.packageName }, usageForPower(), batteryNow()))
        if (QuestionRouter.Topic.ACCESS in topics)
            out.put("appsHoldingAccess", holders(all, access.ifEmpty { listOf("ACCESSIBILITY_ENABLED", "NOTIFICATION_ACCESS", "DEVICE_ADMIN_ACTIVE", "OVERLAY_ALLOWED") }))
        return out.put("note", "Only the parts of Tessiv's data related to this question are included.").put("confirmedThreat", false)
    }

    fun forSummary(days: Int): JSONObject = JSONObject().put("period", if (days <= 1) "today" else "last $days days")
        .put("activity", EventDigest.build(db.array("security_event", "ORDER BY time DESC LIMIT 500"), startOfDay(days - 1), 12))
        .put("deviceChecksNeedingReview", deviceReview())
        .put("network", JSONObject().put("dnsMonitorRunning", NetworkMonitor.running).put("topUploadersToday", uploaders()))
        .put("overview", overview()).put("confirmedThreat", false)

    fun forPrioritization(): JSONObject {
        val ranked = ranked().filter { (rank[it.second] ?: 0) >= 3 }
        val groups = ranked.groupBy { it.second }.map { (level, list) ->
            JSONObject().put("riskLevel", level).put("count", list.size)
                .put("apps", JSONArray(list.take(10).map { (a, _) -> JSONObject().put("app", Sanitizer.label(a.optString("name"))).put("signals", JSONArray(FindingFacts.signals(a))) }))
        }
        return JSONObject().put("overview", overview()).put("groupsInPriorityOrder", JSONArray(groups)).put("confirmedThreat", false)
    }
}
