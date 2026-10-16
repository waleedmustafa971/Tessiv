package dev.tessiv.security
import android.app.Activity
import android.app.NotificationManager
import android.app.admin.DevicePolicyManager
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.Canvas
import android.net.Uri
import android.net.VpnService
import android.os.Build
import android.provider.Settings
import android.util.Base64
import com.facebook.react.bridge.ActivityEventListener
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.module.annotations.ReactModule
import dev.tessiv.security.ai.AiService
import dev.tessiv.security.ai.PromptBuilder
import dev.tessiv.security.data.SecurityDatabase
import dev.tessiv.security.device.CacheCleaner
import dev.tessiv.security.device.DeviceIntegrity
import dev.tessiv.security.device.Vitals
import dev.tessiv.security.engine.AppScanner
import dev.tessiv.security.engine.Dns
import dev.tessiv.security.network.BlockerVpnService
import dev.tessiv.security.network.DnsVpnService
import dev.tessiv.security.network.NetworkMonitor
import dev.tessiv.security.network.Traffic
import dev.tessiv.security.scam.ScamCheck
import dev.tessiv.security.specs.NativeSecuritySpec
import dev.tessiv.security.watch.AuditRunner
import dev.tessiv.security.watch.Watch
import org.json.JSONArray
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.util.Calendar
import java.util.concurrent.Executors

@ReactModule(name="Security")
class SecurityModule(private val context: ReactApplicationContext) : NativeSecuritySpec(context), ActivityEventListener {
    private val executor=Executors.newSingleThreadExecutor()
    // Status polling must not queue behind a multi-second audit on the main executor.
    private val fast=Executors.newSingleThreadExecutor()
    private val db=SecurityDatabase.get(context)
    private val scanner=AppScanner(context)
    private val storage=StorageAccess(context)
    private var pending: Promise?=null
    private var pendingRequest=0
    private var cacheBefore: Long?=null
    private var pendingStarted=0L
    // Shared text waits here until JavaScript takes it; the launch intent that delivered it is remembered so it is read once.
    private var shared: JSONObject?=null
    private var sharedImage: Uri?=null
    private var consumedLaunch: Intent?=null
    init {
        context.addActivityEventListener(this)
        // Streams AI chunks to JavaScript; payloads are JSON strings so the bridge contract stays simple.
        AiService.listener = { event -> try { context.emitDeviceEvent("TessivAi", Arguments.createMap().apply { putString("payload", event.toString()) }) } catch (_: Exception) {} }
    }
    override fun getName()="Security"
    private fun run(promise: Promise, block: () -> Any?) = submit(executor,promise,block)
    private fun submit(target: java.util.concurrent.ExecutorService, promise: Promise, block: () -> Any?) { target.execute { try { promise.resolve(block()) } catch(_: Exception) { promise.reject("SECURITY_OPERATION_FAILED","Operation unavailable or access denied. No result was inferred.") } } }
    private fun caps()=JSONObject()
        .put("mode","STANDARD").put("manufacturer",Build.MANUFACTURER).put("model",Build.MODEL)
        .put("android",Build.VERSION.RELEASE).put("api",Build.VERSION.SDK_INT).put("abi",JSONArray(Build.SUPPORTED_ABIS.toList()))
        .put("appScan",true).put("vpn",true).put("dnsMonitor",true).put("sensorEvents",false).put("firewall",false).put("appBlocker",true)
        .put("integrity",true).put("backgroundWatch",true)
        .put("notifications",(context.getSystemService(NotificationManager::class.java)).areNotificationsEnabled())
        .put("advanced",JSONObject().put("ADB_ASSISTED","Not implemented or verified").put("SHIZUKU_ASSISTED","Not implemented or verified").put("ROOT_ASSISTED","Not implemented; no root requested"))
    override fun capabilities(promise: Promise)=run(promise) { caps().toString() }
    override fun snapshot(promise: Promise)=run(promise) { db.snapshot().toString() }
    override fun scan(promise: Promise)=run(promise) { AuditRunner.run(context, background=false); db.snapshot().toString() }
    override fun integrity(promise: Promise)=run(promise) { DeviceIntegrity(context).check().toString() }
    override fun setSetting(key: String, value: String, promise: Promise)=run(promise) {
        require(when(key) {
            "theme" -> value in setOf("system","light","dark")
            "retention" -> value in setOf("1","7","30","90")
            "backgroundWatch" -> value in Watch.intervals
            // Packages the user keeps out of cache cleaning, comma separated.
            "cacheKeep" -> value.length<=40000 && (value.isEmpty() || value.split(',').all { it.matches(Regex("[A-Za-z0-9_]+(\\.[A-Za-z0-9_]+)+")) })
            "aiIdleMinutes" -> value in setOf("1","5","15","30")
            "aiModelId" -> dev.tessiv.security.ai.ModelCatalog.byId(value)!=null
            "onboarded","reducedMotion","notifyApplications","notifyChanges","quietHours","aiEnabled","blockKnownThreats","zcTwoG","zcMessaging","zcLinks" -> value in setOf("true","false")
            else -> false
        })
        db.setSetting(key,value)
        if(key=="retention") db.prune()
        if(key=="blockKnownThreats") NetworkMonitor.loadRules(context)
        if(key=="aiEnabled" && value=="false") { AiService.cancelDownload(); AiService.unload() }
        // A different model must never answer with the previous one still loaded.
        if(key=="aiModelId") { AiService.cancelDownload(); AiService.unload() }
        if(key=="backgroundWatch") { Watch.reschedule(context); db.event("system","neutral",if(value=="off") "Background watch turned off" else "Background watch turned on",if(value=="off") "Changes are only compared when you scan." else "Tessiv asks Android to check for app, access and device changes about every $value hour${if(value=="1") "" else "s"}. Android may delay checks to save battery.") }
        null
    }
    override fun setTrusted(packageName: String, trusted: Boolean, promise: Promise)=run(promise) {
        require(packageName.length in 1..255)
        db.trust(packageName,trusted); db.event("applications","neutral",if(trusted) "Application marked trusted" else "Trust removed",packageName); null
    }
    override fun appIcon(packageName: String, promise: Promise)=run(promise) {
        val icon=context.packageManager.getApplicationIcon(packageName)
        val bitmap=Bitmap.createBitmap(96,96,Bitmap.Config.ARGB_8888)
        icon.setBounds(0,0,96,96); icon.draw(Canvas(bitmap))
        val bytes=ByteArrayOutputStream(); bitmap.compress(Bitmap.CompressFormat.PNG,100,bytes); bitmap.recycle()
        "data:image/png;base64,"+Base64.encodeToString(bytes.toByteArray(),Base64.NO_WRAP)
    }
    override fun hashApk(packageName: String, promise: Promise)=run(promise) { scanner.hash(packageName).toString() }
    override fun openSettings(target: String, promise: Promise) {
        context.runOnUiQueueThread {
            try {
                val intent=when {
                    target.startsWith("app:") -> Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS,Uri.parse("package:"+target.removePrefix("app:")))
                    target=="privacy" -> Intent(Settings.ACTION_PRIVACY_SETTINGS)
                    target=="permissions" -> Intent("android.settings.MANAGE_PERMISSIONS")
                    target=="battery" -> Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS)
                    target=="notifications" -> Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE,context.packageName)
                    target=="vpn" -> Intent(Settings.ACTION_VPN_SETTINGS)
                    target=="security" -> Intent(Settings.ACTION_SECURITY_SETTINGS)
                    target=="developer" -> Intent(Settings.ACTION_APPLICATION_DEVELOPMENT_SETTINGS)
                    target=="network" -> Intent(Settings.ACTION_WIRELESS_SETTINGS)
                    target=="update" -> Intent("android.settings.SYSTEM_UPDATE_SETTINGS")
                    target=="mobile_network" -> Intent(Settings.ACTION_NETWORK_OPERATOR_SETTINGS)
                    target=="lock" -> Intent(DevicePolicyManager.ACTION_SET_NEW_PASSWORD)
                    target=="accessibility" -> Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS)
                    target=="overlay" -> Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION)
                    target=="install_apps" -> Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES)
                    target=="usage" -> Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS)
                    target=="notification_listener" -> Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS)
                    target=="write_settings" -> Intent(Settings.ACTION_MANAGE_WRITE_SETTINGS)
                    target=="all_files" && Build.VERSION.SDK_INT>=30 -> Intent(Settings.ACTION_MANAGE_ALL_FILES_ACCESS_PERMISSION)
                    target=="location" -> Intent(Settings.ACTION_LOCATION_SOURCE_SETTINGS)
                    target=="storage" -> Intent(Settings.ACTION_INTERNAL_STORAGE_SETTINGS)
                    target=="all_files_self" && Build.VERSION.SDK_INT>=30 -> Intent(Settings.ACTION_MANAGE_APP_ALL_FILES_ACCESS_PERMISSION,Uri.parse("package:"+context.packageName))
                    else -> throw IllegalArgumentException("Unknown destination")
                }.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                if(intent.resolveActivity(context.packageManager)!=null) context.startActivity(intent)
                else context.startActivity(Intent(Settings.ACTION_SETTINGS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
                promise.resolve(null)
            } catch(_: Exception) { promise.reject("SETTINGS_UNAVAILABLE","Android settings could not be opened.") }
        }
    }
    override fun networkStatus(promise: Promise)=submit(fast,promise) { NetworkMonitor.status(context).toString() }
    override fun appTraffic(days: Double, promise: Promise)=submit(fast,promise) {
        val span=days.toInt().coerceIn(1,30)
        val start=Calendar.getInstance().apply { set(Calendar.HOUR_OF_DAY,0);set(Calendar.MINUTE,0);set(Calendar.SECOND,0);set(Calendar.MILLISECOND,0);add(Calendar.DAY_OF_YEAR,-(span-1)) }.timeInMillis
        Traffic.appUsage(context,start,System.currentTimeMillis()).toString()
    }
    override fun dnsActivity(promise: Promise)=submit(fast,promise) { NetworkMonitor.flush(context); db.connections(1000).toString() }
    override fun setNetworkRule(target: String, enabled: Boolean, promise: Promise)=submit(fast,promise) {
        val type=target.substringBefore(':'); val raw=target.substringAfter(':',"")
        val value=when(type) {
            "domain" -> Dns.normalizeDomain(raw)
            "app" -> raw.takeIf { it.length in 1..255 && (!enabled || try { context.packageManager.getApplicationInfo(it,0); true } catch(_: Exception) { false }) }
            else -> null
        } ?: throw IllegalArgumentException("Invalid rule")
        val label=if(type=="app") try { context.packageManager.getApplicationLabel(context.packageManager.getApplicationInfo(value,0)).toString() } catch(_: Exception) { value } else value
        db.setRule("$type:$value",enabled,JSONObject().put("target","$type:$value").put("type",type).put("value",value).put("label",label).put("created",System.currentTimeMillis()))
        NetworkMonitor.loadRules(context)
        db.event("network","neutral",if(type=="app") (if(enabled) "App blocked from websites" else "App unblocked from websites") else (if(enabled) "Website blocked" else "Website unblocked"),if(type=="app") "$label ${if(enabled) "can no longer reach websites while website watch is on. Some apps can still get through; the internet blocker stops them completely." else "can reach websites again."}" else "$value and its sub-sites ${if(enabled) "are now blocked while website watch is on" else "are no longer blocked"}.")
        null
    }
    /** Waits for a VPN service to reach a state; Android shares one VPN slot between the blocker and the DNS monitor. */
    private fun waitFor(timeoutMs: Long=4000, check: () -> Boolean): Boolean {
        val end=android.os.SystemClock.elapsedRealtime()+timeoutMs
        while(android.os.SystemClock.elapsedRealtime()<end) { if(check()) return true; Thread.sleep(100) }
        return check()
    }
    override fun blockerStatus(promise: Promise)=submit(fast,promise) { BlockerVpnService.status(context).toString() }
    override fun setBlockedApps(packages: String, promise: Promise)=submit(fast,promise) {
        require(dev.tessiv.security.engine.BlockerPlan.valid(packages))
        val list=dev.tessiv.security.engine.BlockerPlan.parse(packages)
        db.setSetting("blockedApps",list.joinToString(","))
        // A running blocker applies the new selection at once; an empty selection turns it off rather than capturing every app.
        if(BlockerVpnService.running) { if(list.isEmpty()) BlockerVpnService.stop(context) else BlockerVpnService.start(context) }
        BlockerVpnService.status(context).toString()
    }
    override fun startBlocker(promise: Promise) {
        context.runOnUiQueueThread {
            val consent=try { VpnService.prepare(context) } catch(_: Exception) { promise.reject("VPN_UNAVAILABLE","Android VPN service is unavailable."); return@runOnUiQueueThread }
            if(consent==null) fast.execute { promise.resolve(launchBlocker()) } else picker(806,consent,promise)
        }
    }
    private fun launchBlocker(): String {
        val plan=dev.tessiv.security.engine.BlockerPlan.plan(dev.tessiv.security.engine.BlockerPlan.parse(db.setting("blockedApps","")),context.packageName) { pkg ->
            try { context.packageManager.getApplicationInfo(pkg,0); true } catch(_: Exception) { false }
        }
        if(plan.error!=null) return JSONObject().put("result","invalid").put("message",plan.error).toString()
        if(NetworkMonitor.running) {
            db.setSetting("dnsResumeAfterBlocker","true")
            DnsVpnService.stop(context,"Paused while the internet blocker runs. It starts again when you stop the blocker in Tessiv.")
            waitFor { !NetworkMonitor.running }
        }
        BlockerVpnService.start(context)
        val started=waitFor { BlockerVpnService.running }
        val status=BlockerVpnService.status(context)
        return JSONObject().put("result",if(started) "started" else "failed").put("message",status.opt("lastError") ?: JSONObject.NULL).toString()
    }
    override fun stopBlocker(promise: Promise)=submit(fast,promise) {
        BlockerVpnService.stop(context)
        waitFor { !BlockerVpnService.running }
        // The DNS monitor was paused for the blocker; it comes back only if the user had it on and VPN permission still holds.
        val resume=db.setting("dnsResumeAfterBlocker","false")=="true"
        db.setSetting("dnsResumeAfterBlocker","false")
        val resumed=resume && VpnService.prepare(context)==null
        if(resumed) DnsVpnService.start(context)
        JSONObject().put("resumedDns",resumed).toString()
    }
    override fun startDnsMonitor(promise: Promise) {
        if(BlockerVpnService.running) {
            // The user confirmed in Tessiv that starting the monitor ends blocking.
            fast.execute {
                db.setSetting("dnsResumeAfterBlocker","false")
                BlockerVpnService.stop(context); waitFor { !BlockerVpnService.running }
                startDnsMonitor(promise)
            }
            return
        }
        context.runOnUiQueueThread {
            // prepare() is only called after the user asked to start: for a previously approved app it replaces any active VPN.
            val consent=try { VpnService.prepare(context) } catch(_: Exception) { promise.reject("VPN_UNAVAILABLE","Android VPN service is unavailable."); return@runOnUiQueueThread }
            if(consent==null) { DnsVpnService.start(context); promise.resolve("started") }
            else picker(803,consent,promise)
        }
    }
    override fun stopDnsMonitor(promise: Promise)=submit(fast,promise) { DnsVpnService.stop(context); null }
    override fun deviceVitals(promise: Promise)=submit(fast,promise) { Vitals.read(context).toString() }
    override fun cacheScan(promise: Promise)=run(promise) { CacheCleaner(context).scan().toString() }
    override fun autoClean(packages: String, promise: Promise)=submit(fast,promise) {
        require(packages.length<=60000)
        val pm=context.packageManager
        val items=JSONArray(packages).let { list -> (0 until minOf(list.length(),300)).map { list.getString(it) } }.distinct().mapNotNull { pkg ->
            try { dev.tessiv.security.cleaner.AutoClean.Item(pkg,pm.getApplicationLabel(pm.getApplicationInfo(pkg,0)).toString()) } catch(_: Exception) { null }
        }
        JSONObject().put("result",dev.tessiv.security.cleaner.AutoClean.start(context,items)).toString()
    }
    override fun autoCleanStatus(promise: Promise)=submit(fast,promise) { dev.tessiv.security.cleaner.AutoClean.status(context).toString() }
    override fun stopAutoClean(promise: Promise)=submit(fast,promise) { dev.tessiv.security.cleaner.AutoClean.stop(context); null }
    override fun aiStatus(promise: Promise)=submit(fast,promise) { AiService.status(context).toString() }
    override fun aiDownload(token: String, promise: Promise)=submit(fast,promise) {
        require(token.length<=200)
        if(!AiService.enabled(context)) throw IllegalStateException("AI is off")
        JSONObject().put("result",AiService.startDownload(context,token.ifBlank { null })).toString()
    }
    override fun aiCancelDownload(promise: Promise)=submit(fast,promise) { AiService.cancelDownload(); null }
    override fun aiImport(promise: Promise)=picker(805,Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*"),promise)
    override fun aiLoad(promise: Promise)=submit(fast,promise) { AiService.load(context); null }
    override fun aiUnload(promise: Promise)=submit(fast,promise) { AiService.unload(); null }
    override fun aiDelete(promise: Promise)=submit(fast,promise) { AiService.delete(context); null }
    override fun aiGenerate(requestId: String, task: String, packageName: String, question: String, days: Double, promise: Promise)=submit(fast,promise) {
        // A message to check may be longer than a question; it is still capped and only a short sanitized excerpt reaches the model.
        require(requestId.length in 1..64 && question.length<=(if(task=="scam") dev.tessiv.security.engine.ScamRules.MAX_CHARS else 2000) && packageName.length<=255)
        if(!AiService.enabled(context)) throw IllegalStateException("AI is off")
        val kind=when(task) { "explain" -> PromptBuilder.Task.EXPLAIN; "why" -> PromptBuilder.Task.WHY_FLAGGED; "actions" -> PromptBuilder.Task.ACTIONS
            "summary" -> PromptBuilder.Task.SUMMARY; "prioritize" -> PromptBuilder.Task.PRIORITIZE; "ask" -> PromptBuilder.Task.ASK; "scam" -> PromptBuilder.Task.SCAM; else -> throw IllegalArgumentException("Unknown task") }
        AiService.generate(context,requestId,kind,packageName.ifBlank { null },question.ifBlank { null },days.toInt().coerceIn(1,7)); null
    }
    override fun aiCancel(requestId: String, promise: Promise)=submit(fast,promise) { AiService.cancel(requestId); null }
    override fun appCache(packageName: String, promise: Promise)=submit(fast,promise) {
        require(packageName.length in 1..255)
        JSONObject().put("packageName",packageName).put("cache",CacheCleaner(context).appCache(packageName) ?: JSONObject.NULL).toString()
    }
    override fun clearAppCache(promise: Promise) {
        executor.execute {
            val cleaner=CacheCleaner(context)
            val blocked=when { !cleaner.canClean() -> "unsupported"; !cleaner.hasAllFilesAccess() -> "needs_permission"; else -> null }
            if(blocked!=null) { promise.resolve(JSONObject().put("result",blocked).toString()); return@execute }
            cacheBefore=cleaner.total()
            // Android requires startActivityForResult; the system dialog asks the user to confirm.
            // Android 14+ hides the caller's identity unless shared; the clear-cache dialog needs it to check All files access.
            val options=if(Build.VERSION.SDK_INT>=34) android.app.ActivityOptions.makeBasic().setShareIdentityEnabled(true).toBundle() else null
            picker(804,Intent(android.os.storage.StorageManager.ACTION_CLEAR_APP_CACHE),promise,options)
        }
    }
    private fun picker(request: Int, intent: Intent, promise: Promise, options: android.os.Bundle?=null) {
        context.runOnUiQueueThread {
            val activity=context.currentActivity
            if(activity==null || pending!=null) { promise.reject("PICKER_UNAVAILABLE","Another picker is open or activity is unavailable."); return@runOnUiQueueThread }
            pending=promise; pendingRequest=request; pendingStarted=android.os.SystemClock.elapsedRealtime()
            try { activity.startActivityForResult(intent,request,options) } catch(_: Exception) { pending=null; pendingRequest=0; promise.reject("PICKER_UNAVAILABLE","Android document picker unavailable.") }
        }
    }
    override fun pickFolder(promise: Promise)=picker(801,Intent(Intent.ACTION_OPEN_DOCUMENT_TREE).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_WRITE_URI_PERMISSION),promise)
    override fun exportDiagnostics(promise: Promise)=picker(802,Intent(Intent.ACTION_CREATE_DOCUMENT).setType("application/json").addCategory(Intent.CATEGORY_OPENABLE).putExtra(Intent.EXTRA_TITLE,"tessiv-diagnostics.json"),promise)
    override fun onActivityResult(activity: Activity, requestCode: Int, resultCode: Int, data: Intent?) {
        if(requestCode!=pendingRequest) return
        val promise=pending ?: return; pending=null; pendingRequest=0
        if(requestCode==804) {
            val before=cacheBefore; cacheBefore=null
            val elapsed=android.os.SystemClock.elapsedRealtime()-pendingStarted
            run(promise) {
                // A person cannot dismiss a dialog this fast: Android closed it without asking, i.e. refused the request.
                if(resultCode!=Activity.RESULT_OK) return@run JSONObject().put("result",if(elapsed<700) "refused" else "cancelled").toString()
                // Give the system a moment to finish, then measure what was actually freed instead of trusting an estimate.
                Thread.sleep(1200)
                val cleaner=CacheCleaner(context); val after=cleaner.total()
                val freed=if(before!=null && after!=null) (before-after).coerceAtLeast(0) else null
                if(after!=null) db.setSetting("cacheTotal",after.toString())
                db.setSetting("cacheScan",System.currentTimeMillis().toString())
                db.event("system","neutral","App cache cleared",if(freed!=null) "Android cleared app caches; ${android.text.format.Formatter.formatFileSize(context,freed)} measured as freed. Apps rebuild cache as they are used." else "Android cleared app caches. The freed amount could not be measured.")
                JSONObject().put("result","cleared").put("before",before ?: JSONObject.NULL).put("after",after ?: JSONObject.NULL).put("freed",freed ?: JSONObject.NULL).toString()
            }
            return
        }
        if(requestCode==805) {
            val uri=data?.data
            if(resultCode!=Activity.RESULT_OK || uri==null) { promise.resolve(JSONObject().put("result","cancelled").toString()); return }
            run(promise) {
                context.contentResolver.openInputStream(uri)?.use { AiService.importModel(context,it).put("result","imported").toString() } ?: throw IllegalStateException("File unreadable")
            }
            return
        }
        if(requestCode==807) {
            val uri=data?.data
            if(resultCode!=Activity.RESULT_OK || uri==null) { promise.resolve(JSONObject().put("result","cancelled").toString()); return }
            run(promise) { ScamCheck.readImage(context,uri).toString() }
            return
        }
        if(requestCode==806) {
            if(resultCode==Activity.RESULT_OK) fast.execute { promise.resolve(launchBlocker()) }
            else promise.resolve(JSONObject().put("result","denied").toString())
            return
        }
        if(requestCode==803) {
            if(resultCode==Activity.RESULT_OK) { DnsVpnService.start(context); promise.resolve("started") } else promise.resolve("denied")
            return
        }
        val uri=data?.data
        if(resultCode!=Activity.RESULT_OK || uri==null) { promise.resolve(if(requestCode==801) "{\"files\":[],\"cancelled\":true}" else null); return }
        run(promise) {
            if(requestCode==801) storage.inspect(uri).toString()
            else {
                val diagnostic=caps().put("version",appVersion().first).put("build",appVersion().second).put("vpnState",if(NetworkMonitor.running) "dns_monitor_running" else if(BlockerVpnService.running) "blocker_running" else "stopped").put("databaseVersion",1).put("containsPersonalLogs",false)
                context.contentResolver.openOutputStream(uri,"wt")?.use { it.write(diagnostic.toString(2).toByteArray(Charsets.UTF_8)) } ?: throw IllegalStateException("Export failed")
                null
            }
        }
    }
    @Suppress("DEPRECATION")
    private fun appVersion(): Pair<String,Long> = context.packageManager.getPackageInfo(context.packageName,0).let { (it.versionName ?: "unknown") to (if(Build.VERSION.SDK_INT>=28) it.longVersionCode else it.versionCode.toLong()) }
    override fun onNewIntent(intent: Intent) {
        val text=ScamCheck.sharedText(intent) ?: return
        synchronized(this) { shared=text; sharedImage=ScamCheck.sharedImage(intent) }
        try { context.emitDeviceEvent("TessivShare", Arguments.createMap()) } catch (_: Exception) {}
    }
    override fun takeSharedText(promise: Promise) {
        context.runOnUiQueueThread {
            val result=synchronized(this) {
                val launch=context.currentActivity?.intent
                val fresh=launch?.takeIf { it!==consumedLaunch }
                val pendingText=shared ?: fresh?.let { ScamCheck.sharedText(it) }
                if(shared==null && fresh!=null) ScamCheck.sharedImage(fresh)?.let { sharedImage=it }
                if(launch!=null) consumedLaunch=launch
                shared=null
                pendingText
            }
            promise.resolve(result?.toString() ?: "")
        }
    }
    override fun reviewImage(promise: Promise) {
        // The Android 13+ photo picker needs no storage permission; older versions use the document picker.
        val intent=if(Build.VERSION.SDK_INT>=33) Intent(android.provider.MediaStore.ACTION_PICK_IMAGES).setType("image/*")
            else Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("image/*")
        picker(807,intent,promise)
    }
    override fun reviewSharedImage(promise: Promise) {
        val uri=synchronized(this) { sharedImage.also { sharedImage=null } }
        if(uri==null) { promise.resolve(JSONObject().put("result","cancelled").toString()); return }
        run(promise) { ScamCheck.readImage(context,uri).toString() }
    }
    /** Facts for the zero-click checklist that only native code can read. */
    override fun hardeningStatus(promise: Promise)=submit(fast,promise) {
        val advanced=if(Build.VERSION.SDK_INT<36) "unsupported" else try {
            val manager=context.getSystemService(android.security.advancedprotection.AdvancedProtectionManager::class.java)
            when(manager?.isAdvancedProtectionEnabled) { true -> "on"; false -> "off"; null -> "unavailable" }
        } catch(_: SecurityException) { "unavailable" } catch(_: Exception) { "unavailable" }
        JSONObject().put("api",Build.VERSION.SDK_INT).put("advancedProtection",advanced).put("uptime",android.os.SystemClock.elapsedRealtime()).toString()
    }
    override fun indicatorStatus(promise: Promise)=submit(fast,promise) { dev.tessiv.security.threat.Indicators.status(context).toString() }
    override fun checkMessage(text: String, promise: Promise)=submit(fast,promise) {
        require(text.length<=200_000)
        ScamCheck.rules(context).check(text).json().toString()
    }
    override fun deleteFiles(selection: String, promise: Promise)=run(promise) {
        require(selection.length<=300000)
        val result=storage.delete(JSONArray(selection)); db.event("system","neutral","Selected file cleanup completed","Recovered ${result.getLong("recovered")} bytes. Review per-file results for failures."); result.toString()
    }
    override fun clearHistory(promise: Promise)=run(promise) { db.clearHistory(); null }
    override fun invalidate() {
        context.removeActivityEventListener(this)
        AiService.listener=null
        pending?.reject("MODULE_CLOSED","Picker interrupted."); pending=null
        // The database is a process singleton shared with the VPN service and background job, so it stays open.
        executor.shutdown(); fast.shutdown(); super.invalidate()
    }
}
