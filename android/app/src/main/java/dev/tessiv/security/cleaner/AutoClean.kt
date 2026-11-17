package dev.tessiv.security.cleaner

import android.accessibilityservice.AccessibilityService
import android.accessibilityservice.GestureDescription
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.graphics.Path
import android.graphics.PixelFormat
import android.graphics.Rect
import android.net.Uri
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.provider.Settings
import android.text.format.Formatter
import android.util.Log
import android.view.Gravity
import android.view.WindowManager
import android.view.accessibility.AccessibilityEvent
import android.view.accessibility.AccessibilityNodeInfo
import android.widget.TextView
import dev.tessiv.security.MainActivity
import dev.tessiv.security.data.SecurityDatabase
import dev.tessiv.security.device.CacheCleaner
import dev.tessiv.security.engine.CacheClickPlanner
import dev.tessiv.security.engine.CacheClickPlanner.Action
import org.json.JSONObject
import java.util.concurrent.Executors

/** Runs one user-started automated cache clean: open an app's info page, let the service tap Clear cache, measure, next. */
object AutoClean {
    data class Item(val packageName: String, val label: String)
    private class Session(val queue: List<Item>) {
        var index = 0; var cleaned = 0; var skipped = 0; var freed = 0L
        var itemStarted = 0L; var before: Long? = null
        var clickedAt = 0L; var confirmedAt = 0L; var waitUntil = 0L; var confirms = 0; var finishing = false
        /** Cache size of each app just before it was cleared, for the final measurement. */
        val cleared = LinkedHashMap<String, Long>()
    }

    @Volatile private var session: Session? = null
    @Volatile var service: CacheCleanerService? = null
    @Volatile private var last: JSONObject? = null
    /** The queue size while the final measurement of a finished clean is still running, otherwise 0. */
    @Volatile private var settling = 0
    private val worker = Executors.newSingleThreadExecutor()
    private const val ITEM_TIMEOUT = 12_000L

    val active get() = session != null

    fun enabled(context: Context): Boolean {
        val component = ComponentName(context, CacheCleanerService::class.java).flattenToString()
        val setting = try { Settings.Secure.getString(context.contentResolver, Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES) } catch (_: Exception) { null }
        // A connected service is proof it is enabled even if the setting string uses a short component form.
        return service != null || setting.orEmpty().split(':').any { it.equals(component, ignoreCase = true) || it.startsWith(context.packageName + "/") }
    }

    /**
     * "ready" when Android has the service bound, "off" when the user has not turned it on, and "stalled" when it is
     * turned on in Settings but Android is not running it. HyperOS leaves it stalled after killing Tessiv in the
     * background; Android only binds it again once the user turns it off and on.
     */
    fun state(context: Context): String = when { service != null -> "ready"; enabled(context) -> "stalled"; else -> "off" }

    @Synchronized fun start(context: Context, items: List<Item>): String {
        when (state(context)) { "off" -> return "needs_accessibility"; "stalled" -> return "needs_restart" }
        if (items.isEmpty()) return "nothing"
        if (session != null) return "running"
        last = null
        session = Session(items)
        worker.execute { begin(context.applicationContext) }
        return "started"
    }

    @Synchronized fun stop(context: Context) {
        val s = session ?: return
        s.finishing = true
        finish(context.applicationContext, s, stopped = true)
    }

    fun status(context: Context): JSONObject {
        val s = session
        val base = JSONObject().put("enabled", enabled(context)).put("connected", service != null).put("state", state(context)).put("running", s != null)
        if (s != null) return base.put("index", s.index).put("total", s.queue.size).put("current", s.queue.getOrNull(s.index)?.label ?: JSONObject.NULL)
            .put("cleaned", s.cleaned).put("skipped", s.skipped).put("freed", s.freed)
        // Still "running" until the freed amount has been measured, so the app never shows an early, too-small figure.
        val measuring = settling
        if (measuring > 0) return base.put("running", true).put("measuring", true).put("index", measuring).put("total", measuring).put("current", JSONObject.NULL)
        return base.put("last", last ?: JSONObject.NULL)
    }

    private fun begin(context: Context) {
        val s = session ?: return
        val item = s.queue.getOrNull(s.index) ?: return finish(context, s, stopped = false)
        s.before = CacheCleaner(context).appCache(item.packageName)
        s.itemStarted = SystemClock.uptimeMillis(); s.clickedAt = 0; s.confirmedAt = 0; s.waitUntil = s.itemStarted + 900; s.confirms = 0
        Handler(Looper.getMainLooper()).post {
            service?.showProgress("Tessiv is clearing cache ${s.index + 1} of ${s.queue.size}: ${item.label}. Tap here to stop.")
            try {
                context.startActivity(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:${item.packageName}"))
                    .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TASK or Intent.FLAG_ACTIVITY_NO_ANIMATION))
            } catch (_: Exception) { complete(context, cleaned = false) }
            service?.kick()
        }
    }

    /** Ends the current app and moves on. Measures the app's cache again so "freed" is observed, not assumed. */
    private fun complete(context: Context, cleaned: Boolean) {
        val s = session ?: return
        if (s.finishing) return
        s.finishing = true
        worker.execute {
            val item = s.queue[s.index]
            // Android's storage figures can lag a clear by a moment, so give them a short head start before measuring.
            if (cleaned) Thread.sleep(800)
            val after = CacheCleaner(context).appCache(item.packageName)
            val freed = if (s.before != null && after != null) (s.before!! - after).coerceAtLeast(0) else 0
            if (cleaned) { s.cleaned++; s.freed += freed; s.before?.let { s.cleared[item.packageName] = it } } else s.skipped++
            Log.i("TessivAutoClean", "app ${s.index + 1}/${s.queue.size}: ${if (cleaned) "cleared" else "skipped"}, measured freed=$freed")
            s.index++
            s.finishing = false
            if (session === s && s.index < s.queue.size) begin(context) else if (session === s) finish(context, s, stopped = false)
        }
    }

    private fun finish(context: Context, s: Session, stopped: Boolean) {
        synchronized(this) { if (session !== s) return; session = null; settling = s.queue.size }
        worker.execute {
            val freed = try { settle(context, s) } catch (_: Exception) { s.freed }
            last = JSONObject().put("cleaned", s.cleaned).put("skipped", s.skipped).put("freed", freed).put("total", s.queue.size).put("stopped", stopped).put("time", System.currentTimeMillis())
            settling = 0
            try {
                SecurityDatabase.get(context).event("system", "neutral", if (stopped) "Automatic cache clean stopped" else "Automatic cache clean finished",
                    "${Formatter.formatFileSize(context, freed)} measured as freed from ${s.cleaned} app${if (s.cleaned == 1) "" else "s"}; ${s.skipped} skipped. App data was not cleared.")
            } catch (_: Exception) {}
        }
        Handler(Looper.getMainLooper()).post {
            service?.hideProgress()
            try { context.startActivity(Intent(context, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_REORDER_TO_FRONT)) } catch (_: Exception) {}
        }
    }

    /**
     * Measures every cleared app once more after the whole run. Android queues cache deletions one after another
     * (seen on HyperOS: three apps were only deleted 3 to 10 s after their dialog was confirmed, behind a 1.8 GB
     * deletion), so the reading taken during the run under-counts. Apps that still read as unchanged are measured
     * again for up to about 12 s; whatever has not shrunk by then is reported as not freed.
     */
    private fun settle(context: Context, s: Session): Long {
        if (s.cleared.isEmpty()) return 0
        val cleaner = CacheCleaner(context)
        val after = HashMap<String, Long>()
        var pending = s.cleared.filterValues { it > 0 }.keys
        for (round in 0 until 8) {
            Thread.sleep(1500)
            pending.forEach { pkg -> cleaner.appCache(pkg)?.let { after[pkg] = it } }
            pending = pending.filter { pkg -> (after[pkg] ?: Long.MAX_VALUE) >= s.cleared.getValue(pkg) }.toSet()
            if (pending.isEmpty()) break
        }
        val freed = s.cleared.entries.sumOf { (pkg, before) -> (before - (after[pkg] ?: before)).coerceAtLeast(0) }
        Log.i("TessivAutoClean", "final measurement: freed=$freed from ${s.cleared.size} apps (during run: ${s.freed}); ${pending.size} unchanged")
        return freed
    }

    /** One evaluation of the active window, called repeatedly by the service while a clean runs. */
    fun step(svc: CacheCleanerService) {
        val s = session ?: return
        if (s.finishing) return
        val now = SystemClock.uptimeMillis()
        val item = s.queue.getOrNull(s.index) ?: return
        if (now - s.itemStarted > ITEM_TIMEOUT) { svc.performGlobalAction(AccessibilityService.GLOBAL_ACTION_BACK); complete(svc, cleaned = false); return }
        if (now < s.waitUntil) return
        // After "Clear cache?" is confirmed nothing else is read or tapped for this app. MIUI relabels its button to
        // "Clear all data" once the cache is empty, which must never be mistaken for a step of this clean.
        if (s.confirmedAt > 0) { if (now - s.confirmedAt > 1000) complete(svc, cleaned = true); return }
        val root = svc.rootInActiveWindow ?: return
        val pkg = root.packageName?.toString() ?: return
        // Only Settings screens are ever inspected; any other app's window is ignored entirely.
        if (pkg !in svc.settingsPackages) return
        val nodes = mutableListOf<AccessibilityNodeInfo>(); collect(root, nodes, 0)
        val texts = nodes.mapNotNull { it.text?.toString() ?: it.contentDescription?.toString() }
        val action = CacheClickPlanner.decide(pkg, texts, item.label, s.clickedAt > 0, now - s.clickedAt, svc.localizedClearCache)
        // Action names only; screen text is never logged.
        if (action != Action.WAIT) Log.i("TessivAutoClean", "app ${s.index + 1}: $action in $pkg")
        when (action) {
            Action.CLEAR_CACHE -> if (click(svc, nodes, CacheClickPlanner.clearCache + svc.localizedClearCache.map { it.lowercase() })) { s.clickedAt = now; s.waitUntil = now + 700 }
            Action.OPEN_CLEAR_MENU -> if (click(svc, nodes, setOf("clear data"))) s.waitUntil = now + 800
            Action.OPEN_STORAGE -> if (click(svc, nodes, setOf("storage & cache", "storage and cache", "storage"))) s.waitUntil = now + 1000
            Action.CONFIRM -> {
                if (++s.confirms > 2) { svc.performGlobalAction(AccessibilityService.GLOBAL_ACTION_BACK); complete(svc, cleaned = false); return }
                if (click(svc, nodes, CacheClickPlanner.confirm)) { s.confirmedAt = now; s.waitUntil = now + 700 }
            }
            Action.BACK_OUT -> { svc.performGlobalAction(AccessibilityService.GLOBAL_ACTION_BACK); complete(svc, cleaned = false) }
            Action.DONE -> complete(svc, cleaned = true)
            Action.WAIT -> {}
        }
    }

    private fun collect(node: AccessibilityNodeInfo?, out: MutableList<AccessibilityNodeInfo>, depth: Int) {
        if (node == null || depth > 40 || out.size > 600) return
        if (node.isVisibleToUser) out.add(node)
        for (i in 0 until node.childCount) collect(node.getChild(i), out, depth + 1)
    }

    /** Clicks the first visible, enabled node whose whole text equals one of [labels]; falls back to a tap gesture. */
    private fun click(svc: CacheCleanerService, nodes: List<AccessibilityNodeInfo>, labels: Set<String>): Boolean {
        val target = nodes.firstOrNull { n -> (n.text ?: n.contentDescription)?.toString()?.trim()?.lowercase() in labels && n.isEnabled } ?: return false
        var clickable: AccessibilityNodeInfo? = target
        while (clickable != null && !clickable.isClickable) clickable = clickable.parent
        if (clickable != null && clickable.isEnabled && clickable.performAction(AccessibilityNodeInfo.ACTION_CLICK)) return true
        val bounds = Rect().also { target.getBoundsInScreen(it) }
        if (bounds.isEmpty) return false
        val path = Path().apply { moveTo(bounds.exactCenterX(), bounds.exactCenterY()) }
        return svc.dispatchGesture(GestureDescription.Builder().addStroke(GestureDescription.StrokeDescription(path, 0, 60)).build(), null, null)
    }
}

/** Accessibility service that only acts during a user-started clean, and only on Settings screens. */
class CacheCleanerService : AccessibilityService() {
    val settingsPackages = setOf("com.android.settings", CacheClickPlanner.HYPEROS_SETTINGS, "com.google.android.settings")
    /** "Clear cache" in the device language, read from the Settings app's own strings when available. */
    var localizedClearCache: Set<String> = emptySet(); private set
    private val handler = Handler(Looper.getMainLooper())
    private var progressBar: TextView? = null
    private val tick = object : Runnable {
        override fun run() {
            try { AutoClean.step(this@CacheCleanerService) } catch (_: Exception) {}
            if (AutoClean.active) handler.postDelayed(this, 350)
        }
    }

    override fun onServiceConnected() {
        AutoClean.service = this
        localizedClearCache = try {
            val res = packageManager.getResourcesForApplication("com.android.settings")
            listOf("clear_cache_btn_text").mapNotNull { name -> res.getIdentifier(name, "string", "com.android.settings").takeIf { it != 0 }?.let { res.getString(it) } }.toSet()
        } catch (_: Exception) { emptySet() }
    }

    fun kick() { handler.removeCallbacks(tick); handler.post(tick) }
    override fun onAccessibilityEvent(event: AccessibilityEvent?) { if (AutoClean.active) kick() }
    override fun onInterrupt() {}
    override fun onUnbind(intent: Intent?): Boolean { if (AutoClean.service === this) AutoClean.service = null; hideProgress(); return super.onUnbind(intent) }

    fun showProgress(text: String) {
        val view = progressBar ?: TextView(this).apply {
            setBackgroundColor(Color.argb(235, 17, 18, 19)); setTextColor(Color.WHITE); textSize = 14f
            val pad = (14 * resources.displayMetrics.density).toInt(); setPadding(pad, pad, pad, pad)
            setOnClickListener { AutoClean.stop(this@CacheCleanerService) }
            val params = WindowManager.LayoutParams(WindowManager.LayoutParams.MATCH_PARENT, WindowManager.LayoutParams.WRAP_CONTENT,
                WindowManager.LayoutParams.TYPE_ACCESSIBILITY_OVERLAY, WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE, PixelFormat.TRANSLUCENT).apply { gravity = Gravity.TOP }
            try { getSystemService(WindowManager::class.java).addView(this, params); progressBar = this } catch (_: Exception) {}
        }
        view.text = text
    }

    fun hideProgress() {
        progressBar?.let { try { getSystemService(WindowManager::class.java).removeView(it) } catch (_: Exception) {} }
        progressBar = null
    }
}
