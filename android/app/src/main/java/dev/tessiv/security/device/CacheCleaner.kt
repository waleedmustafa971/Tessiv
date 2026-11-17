package dev.tessiv.security.device

import android.app.usage.StorageStatsManager
import android.content.Context
import android.content.Intent
import android.content.pm.ApplicationInfo
import android.content.pm.PackageManager
import android.os.Build
import android.os.Environment
import android.os.Process
import android.os.storage.StorageManager
import dev.tessiv.security.data.SecurityDatabase
import dev.tessiv.security.network.Traffic
import org.json.JSONArray
import org.json.JSONObject

/**
 * Measures app caches with StorageStatsManager (needs Usage access). Since Android 6 an app cannot delete other
 * apps' caches directly. Android 11+ offers its own "clear all app cache" dialog to apps with All files access, but
 * it only trims what Android chooses (observed on HyperOS / Android 16: 0.5 GB of 7.9 GB). Clearing an app's whole
 * cache is done by the optional accessibility service in cleaner/AutoClean.
 */
class CacheCleaner(private val context: Context) {
    private val stats = context.getSystemService(StorageStatsManager::class.java)

    fun canClean() = Build.VERSION.SDK_INT >= 30 && Intent(StorageManager.ACTION_CLEAR_APP_CACHE).resolveActivity(context.packageManager) != null
    fun hasAllFilesAccess() = Build.VERSION.SDK_INT >= 30 && Environment.isExternalStorageManager()

    /** Total cache for this user on internal storage, as Android accounts it. */
    fun total(): Long? = try { stats.queryStatsForUser(StorageManager.UUID_DEFAULT, Process.myUserHandle()).cacheBytes } catch (_: Exception) { null }

    /** Current cache of one app, used to confirm a guided per-app clean actually freed space. */
    fun appCache(pkg: String): Long? = try {
        stats.queryStatsForPackage(context.packageManager.getApplicationInfo(pkg, 0).storageUuid, pkg, Process.myUserHandle()).cacheBytes
    } catch (_: Exception) { null }

    @Suppress("DEPRECATION")
    fun scan(): JSONObject {
        val started = android.os.SystemClock.elapsedRealtime()
        val base = JSONObject().put("usageAccess", Traffic.usageAccess(context)).put("canClean", canClean()).put("allFilesAccess", hasAllFilesAccess())
        if (!base.getBoolean("usageAccess")) return base.put("available", false)
        val pm = context.packageManager
        val user = Process.myUserHandle()
        val apps = if (Build.VERSION.SDK_INT >= 33) pm.getInstalledApplications(PackageManager.ApplicationInfoFlags.of(0)) else pm.getInstalledApplications(0)
        // Each query is a separate size calculation in the system; a few in parallel cut the wait substantially.
        val pool = java.util.concurrent.Executors.newFixedThreadPool(4)
        val results = try {
            pool.invokeAll(apps.map { app -> java.util.concurrent.Callable { try { app to stats.queryStatsForPackage(app.storageUuid, app.packageName, user).cacheBytes } catch (_: Exception) { app to -1L } } }).map { it.get() }
        } finally { pool.shutdown() }
        val unreadable = results.count { it.second < 0 }
        // Tessiv's own cache holds the AI model's compiled kernels, which take over a minute to rebuild, so it is not offered.
        val rows = results.filter { it.second > 0 && it.first.packageName != context.packageName }.toMutableList()
        rows.sortByDescending { it.second }
        val list = JSONArray()
        rows.take(100).forEach { (app, bytes) ->
            list.put(JSONObject().put("packageName", app.packageName).put("name", try { pm.getApplicationLabel(app).toString() } catch (_: Exception) { app.packageName })
                .put("cache", bytes).put("system", (app.flags and ApplicationInfo.FLAG_SYSTEM) != 0))
        }
        val total = total() ?: rows.sumOf { it.second }
        val now = System.currentTimeMillis()
        SecurityDatabase.get(context).apply { setSetting("cacheTotal", total.toString()); setSetting("cacheScan", now.toString()) }
        return base.put("available", true).put("time", now).put("total", total).put("appsWithCache", rows.size)
            .put("appsScanned", apps.size).put("unreadable", unreadable).put("apps", list)
            .put("durationMs", android.os.SystemClock.elapsedRealtime() - started)
    }
}
