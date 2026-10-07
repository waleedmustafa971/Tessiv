package dev.tessiv.security
import android.app.Activity
import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.Canvas
import android.net.Uri
import android.os.Build
import android.provider.Settings
import android.util.Base64
import androidx.core.app.NotificationCompat
import com.facebook.react.bridge.ActivityEventListener
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.module.annotations.ReactModule
import dev.tessiv.security.data.SecurityDatabase
import dev.tessiv.security.engine.AppScanner
import dev.tessiv.security.specs.NativeSecuritySpec
import org.json.JSONArray
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.util.concurrent.Executors

@ReactModule(name="Security")
class SecurityModule(private val context: ReactApplicationContext) : NativeSecuritySpec(context), ActivityEventListener {
    private val executor=Executors.newSingleThreadExecutor()
    private val db=SecurityDatabase(context)
    private val scanner=AppScanner(context)
    private val storage=StorageAccess(context)
    private var pending: Promise?=null
    private var pendingRequest=0
    init { context.addActivityEventListener(this) }
    override fun getName()="Security"
    private fun run(promise: Promise, block: () -> Any?) { executor.execute { try { promise.resolve(block()) } catch(_: Exception) { promise.reject("SECURITY_OPERATION_FAILED","Operation unavailable or access denied. No result was inferred.") } } }
    private fun caps()=JSONObject()
        .put("mode","STANDARD").put("manufacturer",Build.MANUFACTURER).put("model",Build.MODEL)
        .put("android",Build.VERSION.RELEASE).put("api",Build.VERSION.SDK_INT).put("abi",JSONArray(Build.SUPPORTED_ABIS.toList()))
        .put("appScan",true).put("vpn",false).put("sensorEvents",false).put("firewall",false)
        .put("notifications",(context.getSystemService(NotificationManager::class.java)).areNotificationsEnabled())
        .put("advanced",JSONObject().put("ADB_ASSISTED","Not implemented or verified").put("SHIZUKU_ASSISTED","Not implemented or verified").put("ROOT_ASSISTED","Not implemented; no root requested"))
    override fun capabilities(promise: Promise)=run(promise) { caps().toString() }
    override fun snapshot(promise: Promise)=run(promise) { db.snapshot().toString() }
    override fun scan(promise: Promise)=run(promise) {
        val result=scanner.scan(); val apps=result.getJSONArray("apps")
        val previous=db.array("installed_application"); val old=(0 until previous.length()).associate { val a=previous.getJSONObject(it); a.getString("packageName") to a.getLong("lastUpdate") }
        db.saveScan(apps)
        for(i in 0 until apps.length()) {
            val a=apps.getJSONObject(i); val pkg=a.getString("packageName")
            if(old.isNotEmpty() && !old.containsKey(pkg)) db.event("applications","neutral","Application first observed", "${a.getString("name")} appeared since the previous scan. Exact installation time is in app details.")
            else if(old.containsKey(pkg) && old[pkg]!=a.getLong("lastUpdate")) db.event("applications","neutral","Application update observed", "${a.getString("name")} has a changed update timestamp.")
        }
        db.setSetting("unreadablePackages",result.getInt("unreadablePackages").toString())
        val trusted=db.trusted()
        val review=(0 until apps.length()).count { val a=apps.getJSONObject(it); a.getJSONArray("findings").length()>0 && a.getString("packageName") !in trusted }
        db.event("applications",if(review>0) "warning" else "neutral","Application scan completed","${apps.length()} accessible applications analyzed; $review require review; ${result.getInt("unreadablePackages")} unreadable. No malware verdict implied.")
        if(review>0) notifyReview(review)
        db.snapshot().toString()
    }
    override fun setSetting(key: String, value: String, promise: Promise)=run(promise) {
        require(when(key) {
            "theme" -> value in setOf("system","light","dark")
            "retention" -> value in setOf("1","7","30","90")
            "onboarded","reducedMotion","notifyApplications","quietHours" -> value in setOf("true","false")
            else -> false
        })
        db.setSetting(key,value); if(key=="retention") db.prune(); null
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
                    else -> throw IllegalArgumentException("Unknown destination")
                }.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                if(intent.resolveActivity(context.packageManager)!=null) context.startActivity(intent)
                else context.startActivity(Intent(Settings.ACTION_SETTINGS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
                promise.resolve(null)
            } catch(_: Exception) { promise.reject("SETTINGS_UNAVAILABLE","Android settings could not be opened.") }
        }
    }
    private fun picker(request: Int, intent: Intent, promise: Promise) {
        context.runOnUiQueueThread {
            val activity=context.currentActivity
            if(activity==null || pending!=null) { promise.reject("PICKER_UNAVAILABLE","Another picker is open or activity is unavailable."); return@runOnUiQueueThread }
            pending=promise; pendingRequest=request
            try { activity.startActivityForResult(intent,request) } catch(_: Exception) { pending=null; pendingRequest=0; promise.reject("PICKER_UNAVAILABLE","Android document picker unavailable.") }
        }
    }
    override fun pickFolder(promise: Promise)=picker(801,Intent(Intent.ACTION_OPEN_DOCUMENT_TREE).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_WRITE_URI_PERMISSION),promise)
    override fun exportDiagnostics(promise: Promise)=picker(802,Intent(Intent.ACTION_CREATE_DOCUMENT).setType("application/json").addCategory(Intent.CATEGORY_OPENABLE).putExtra(Intent.EXTRA_TITLE,"tessiv-diagnostics.json"),promise)
    override fun onActivityResult(activity: Activity, requestCode: Int, resultCode: Int, data: Intent?) {
        if(requestCode!=pendingRequest) return
        val promise=pending ?: return; pending=null; pendingRequest=0
        val uri=data?.data
        if(resultCode!=Activity.RESULT_OK || uri==null) { promise.resolve(if(requestCode==801) "{\"files\":[],\"cancelled\":true}" else null); return }
        run(promise) {
            if(requestCode==801) storage.inspect(uri).toString()
            else {
                val diagnostic=caps().put("version","0.1.0").put("build",1).put("vpnState","unavailable").put("databaseVersion",1).put("containsPersonalLogs",false)
                context.contentResolver.openOutputStream(uri,"wt")?.use { it.write(diagnostic.toString(2).toByteArray(Charsets.UTF_8)) } ?: throw IllegalStateException("Export failed")
                null
            }
        }
    }
    override fun onNewIntent(intent: Intent) {}
    override fun deleteFiles(selection: String, promise: Promise)=run(promise) {
        require(selection.length<=300000)
        val result=storage.delete(JSONArray(selection)); db.event("system","neutral","Selected file cleanup completed","Recovered ${result.getLong("recovered")} bytes. Review per-file results for failures."); result.toString()
    }
    override fun clearHistory(promise: Promise)=run(promise) { db.clearHistory(); null }
    private fun notifyReview(count: Int) {
        if(db.setting("notifyApplications","false")!="true") return
        val hour=java.util.Calendar.getInstance().get(java.util.Calendar.HOUR_OF_DAY)
        if(db.setting("quietHours","false")=="true" && (hour>=22 || hour<7)) return
        if(Build.VERSION.SDK_INT>=33 && context.checkSelfPermission("android.permission.POST_NOTIFICATIONS")!=PackageManager.PERMISSION_GRANTED) return
        val nm=context.getSystemService(NotificationManager::class.java)
        if(!nm.areNotificationsEnabled()) return
        // Coalesced scan notification, no personal package names in lock-screen content.
        nm.createNotificationChannel(NotificationChannel("application_review","Application review",NotificationManager.IMPORTANCE_DEFAULT))
        val intent=android.app.PendingIntent.getActivity(context,0,Intent(context,MainActivity::class.java),android.app.PendingIntent.FLAG_IMMUTABLE or android.app.PendingIntent.FLAG_UPDATE_CURRENT)
        nm.notify(101,NotificationCompat.Builder(context,"application_review").setSmallIcon(R.drawable.ic_notification)
            .setContentTitle("Application review available").setContentText("$count applications have explainable review signals.")
            .setContentIntent(intent).setAutoCancel(true).setVisibility(NotificationCompat.VISIBILITY_PRIVATE).build())
    }
    override fun invalidate() {
        context.removeActivityEventListener(this)
        pending?.reject("MODULE_CLOSED","Picker interrupted."); pending=null
        executor.execute { db.close() }; executor.shutdown(); super.invalidate()
    }
}
