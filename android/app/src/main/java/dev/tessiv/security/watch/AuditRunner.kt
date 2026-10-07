package dev.tessiv.security.watch

import android.content.Context
import android.content.pm.PackageManager
import android.os.Build
import android.provider.Settings
import dev.tessiv.security.data.SecurityDatabase
import dev.tessiv.security.device.DeviceIntegrity
import dev.tessiv.security.engine.AppScanner
import dev.tessiv.security.engine.ObservedChange
import dev.tessiv.security.engine.ScanChanges
import org.json.JSONObject

/** Serializes audits so the foreground scan and background watcher never compare against a half-written snapshot. */
object AuditRunner {
    private val lock = Any()

    data class Result(val changes: List<ObservedChange>, val review: Int, val total: Int, val unreadable: Int)

    fun run(context: Context, background: Boolean): Result = synchronized(lock) {
        val db = SecurityDatabase.get(context)
        val scan = AppScanner(context).scan(); val apps = scan.getJSONArray("apps")
        val previous = db.array("installed_application")
        val changes = ScanChanges.compare(previous, apps, db.setting("lastScan", "").isNotEmpty(), confirmedRemovals(context, db))
        db.saveScan(apps, changes)
        db.setSetting("unreadablePackages", scan.getInt("unreadablePackages").toString())
        val trusted = db.trusted()
        val review = (0 until apps.length()).count { i ->
            val a = apps.getJSONObject(i); val f = a.getJSONArray("findings")
            (0 until f.length()).any { f.getJSONObject(it).optString("severity") in setOf("warning", "danger") } && a.getString("packageName") !in trusted
        }
        if (background) {
            db.setSetting("lastBackgroundCheck", System.currentTimeMillis().toString())
            // Device checks also run in the background so new USB debugging, user certificates or an unlocked bootloader are noticed.
            val integrity = try { DeviceIntegrity(context).check().optInt("changes") } catch (_: Exception) { 0 }
            if (changes.isNotEmpty() || integrity > 0)
                db.event("system", "neutral", "Background check completed", "${changes.size} application and access changes, $integrity device changes observed. Timing depends on Android's background scheduling.")
            Notifier.observedChanges(context, changes, integrity)
        } else {
            db.event("applications", if (review > 0) "warning" else "neutral", "Application scan completed",
                "${apps.length()} accessible applications analyzed; $review require review; ${scan.getInt("unreadablePackages")} unreadable. No malware verdict implied.")
            if (review > 0) Notifier.review(context, review)
        }
        Result(changes, review, apps.length(), scan.getInt("unreadablePackages"))
    }

    /**
     * Packages Android itself reports as changed since the last audit. Sequence numbers reset at boot, so after a
     * reboot only changes since boot are known and earlier removals stay unreported rather than guessed.
     */
    private fun confirmedRemovals(context: Context, db: SecurityDatabase): Set<String> {
        val pm = context.packageManager
        val boot = try { Settings.Global.getInt(context.contentResolver, Settings.Global.BOOT_COUNT) } catch (_: Exception) { -1 }
        val state = try { JSONObject(db.setting("packageSequence", "{}")) } catch (_: Exception) { JSONObject() }
        val sameBoot = boot >= 0 && state.optInt("boot", -2) == boot
        val changed = try { pm.getChangedPackages(if (sameBoot) state.optInt("sequence") else 0) } catch (_: Exception) { null }
        if (changed != null) db.setSetting("packageSequence", JSONObject().put("boot", boot).put("sequence", changed.sequenceNumber).toString())
        else if (!sameBoot) db.setSetting("packageSequence", JSONObject().put("boot", boot).put("sequence", 0).toString())
        return changed?.packageNames.orEmpty().filter { !installed(pm, it) }.toSet()
    }

    @Suppress("DEPRECATION")
    private fun installed(pm: PackageManager, pkg: String) = try {
        if (Build.VERSION.SDK_INT >= 33) pm.getPackageInfo(pkg, PackageManager.PackageInfoFlags.of(0)) else pm.getPackageInfo(pkg, 0); true
    } catch (_: PackageManager.NameNotFoundException) { false }
}
