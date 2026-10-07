package dev.tessiv.security.network

import android.app.AppOpsManager
import android.app.usage.NetworkStats
import android.app.usage.NetworkStatsManager
import android.content.Context
import android.content.pm.PackageManager
import android.net.ConnectivityManager
import android.net.TrafficStats
import android.os.Build
import android.os.Process
import android.os.SystemClock
import dev.tessiv.security.engine.SpecialAccess
import org.json.JSONArray
import org.json.JSONObject

/** Real byte counters from public APIs. Unsupported counters are reported as null, never as zero. */
object Traffic {
    fun snapshot(): JSONObject {
        fun value(v: Long): Any = if (v == TrafficStats.UNSUPPORTED.toLong() || v < 0) JSONObject.NULL else v
        return JSONObject().put("time", SystemClock.elapsedRealtime())
            .put("rx", value(TrafficStats.getTotalRxBytes())).put("tx", value(TrafficStats.getTotalTxBytes()))
            .put("mobileRx", value(TrafficStats.getMobileRxBytes())).put("mobileTx", value(TrafficStats.getMobileTxBytes()))
    }

    @Suppress("DEPRECATION")
    fun usageAccess(context: Context): Boolean = try {
        val appOps = context.getSystemService(AppOpsManager::class.java)
        val mode = if (Build.VERSION.SDK_INT >= 29) appOps.unsafeCheckOpNoThrow(AppOpsManager.OPSTR_GET_USAGE_STATS, Process.myUid(), context.packageName)
            else appOps.checkOpNoThrow(AppOpsManager.OPSTR_GET_USAGE_STATS, Process.myUid(), context.packageName)
        SpecialAccess.resolve(mode, context.checkSelfPermission("android.permission.PACKAGE_USAGE_STATS") == PackageManager.PERMISSION_GRANTED) == SpecialAccess.ALLOWED
    } catch (_: Exception) { false }

    /** Per-app totals from Android's own accounting (2-hour buckets). Requires the user to grant Tessiv usage access. */
    @Suppress("DEPRECATION")
    fun appUsage(context: Context, start: Long, end: Long): JSONObject {
        if (!usageAccess(context)) return JSONObject().put("available", false).put("reason", "usage_access")
        val nsm = context.getSystemService(NetworkStatsManager::class.java)
        data class Totals(var wifiRx: Long = 0, var wifiTx: Long = 0, var mobileRx: Long = 0, var mobileTx: Long = 0)
        val byUid = HashMap<Int, Totals>()
        val errors = mutableListOf<String>()
        for ((type, wifi) in listOf(ConnectivityManager.TYPE_WIFI to true, ConnectivityManager.TYPE_MOBILE to false)) {
            try {
                nsm.querySummary(type, null, start, end).use { stats ->
                    val bucket = NetworkStats.Bucket()
                    while (stats.hasNextBucket()) {
                        stats.getNextBucket(bucket)
                        val t = byUid.getOrPut(bucket.uid) { Totals() }
                        if (wifi) { t.wifiRx += bucket.rxBytes; t.wifiTx += bucket.txBytes } else { t.mobileRx += bucket.rxBytes; t.mobileTx += bucket.txBytes }
                    }
                }
            } catch (_: Exception) { errors.add(if (wifi) "wifi" else "mobile") }
        }
        val rows = byUid.entries.map { (uid, t) ->
            val (pkg, label) = when (uid) {
                NetworkStats.Bucket.UID_REMOVED -> null to "Removed apps"
                NetworkStats.Bucket.UID_TETHERING -> null to "Hotspot and tethering"
                else -> NetworkMonitor.identity(context, uid)
            }
            JSONObject().put("uid", uid).put("app", label).put("packageName", pkg ?: JSONObject.NULL)
                .put("wifiRx", t.wifiRx).put("wifiTx", t.wifiTx).put("mobileRx", t.mobileRx).put("mobileTx", t.mobileTx)
                .put("total", t.wifiRx + t.wifiTx + t.mobileRx + t.mobileTx)
        }.filter { it.getLong("total") > 0 }.sortedByDescending { it.getLong("total") }
        return JSONObject().put("available", true).put("start", start).put("end", end).put("apps", JSONArray(rows.take(100))).put("unavailableTypes", JSONArray(errors))
    }
}
