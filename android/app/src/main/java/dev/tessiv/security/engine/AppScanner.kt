package dev.tessiv.security.engine
import android.app.AppOpsManager
import android.app.admin.DevicePolicyManager
import android.content.Context
import android.content.pm.ApplicationInfo
import android.content.pm.PackageInfo
import android.content.pm.PackageManager
import android.os.Build
import android.os.PowerManager
import android.provider.Settings
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.security.MessageDigest

class AppScanner(private val context: Context) {
    private val pm=context.packageManager
    private val appOps=context.getSystemService(AppOpsManager::class.java)
    private val power=context.getSystemService(PowerManager::class.java)
    private val threatDatabase by lazy { context.assets.open("threat-signatures.json").bufferedReader().use { ThreatDatabase.parse(it.readText()) } }
    @Suppress("DEPRECATION")
    fun scan(): JSONObject {
        val flags=PackageManager.GET_PERMISSIONS or PackageManager.GET_SIGNING_CERTIFICATES or PackageManager.GET_SERVICES or PackageManager.GET_RECEIVERS
        val packages=if(Build.VERSION.SDK_INT>=33) pm.getInstalledPackages(PackageManager.PackageInfoFlags.of(flags.toLong())) else pm.getInstalledPackages(flags)
        val enabledAccessibility=Settings.Secure.getString(context.contentResolver,Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES).orEmpty().split(':').map { it.substringBefore('/') }.toSet()
        val admins=(context.getSystemService(Context.DEVICE_POLICY_SERVICE) as DevicePolicyManager).activeAdmins.orEmpty().map { it.packageName }.toSet()
        // Not a public Settings constant; if Android refuses the read, listener state is reported as unavailable rather than denied.
        val listeners=try { SpecialAccess.enabledPackages(Settings.Secure.getString(context.contentResolver,"enabled_notification_listeners")) } catch(_: Exception) { null }
        val apps=JSONArray(); var errors=0
        for(info in packages) { try { apps.put(metadata(info,enabledAccessibility,admins,listeners)) } catch(_: Exception) { errors++ } }
        return JSONObject().put("apps",apps).put("unreadablePackages",errors).put("visiblePackages",packages.size)
    }
    @Suppress("DEPRECATION")
    private fun metadata(info: PackageInfo, accessibility: Set<String>, admins: Set<String>, listeners: Set<String>?): JSONObject {
        val ai=info.applicationInfo ?: throw IllegalArgumentException("No application metadata")
        val requested=info.requestedPermissions.orEmpty()
        val perms=JSONArray()
        requested.forEachIndexed { index,name -> perms.put(JSONObject().put("name",name).put("granted", ((info.requestedPermissionsFlags?.getOrNull(index) ?: 0) and PackageInfo.REQUESTED_PERMISSION_GRANTED) != 0)) }
        val installer=try { if(Build.VERSION.SDK_INT>=30) pm.getInstallSourceInfo(info.packageName).installingPackageName else pm.getInstallerPackageName(info.packageName) } catch(_: Exception) { null }
        val system=(ai.flags and ApplicationInfo.FLAG_SYSTEM)!=0
        val certificates=JSONArray()
        val signing=info.signingInfo
        val signatures=if(signing?.hasMultipleSigners()==true) signing.apkContentsSigners else signing?.signingCertificateHistory
        signatures.orEmpty().forEach { certificates.put(hex(MessageDigest.getInstance("SHA-256").digest(it.toByteArray()))) }
        val findings=JSONArray()
        val granted = requested.filterIndexed { index, _ -> ((info.requestedPermissionsFlags?.getOrNull(index) ?: 0) and PackageInfo.REQUESTED_PERMISSION_GRANTED) != 0 }.toSet()
        val special=special(info,ai,requested.toSet(),granted,listeners)
        RiskRules.evaluate(requested.toSet(),installer,system,info.packageName in accessibility,info.packageName in admins,granted,special).forEach { findings.put(JSONObject().put("id",it.id).put("severity",it.severity).put("priority",it.priority).put("explanation",it.explanation).put("recommendation",it.recommendation)) }
        return JSONObject().put("name",pm.getApplicationLabel(ai).toString()).put("packageName",info.packageName)
            .put("version",info.versionName ?: "Unknown").put("versionCode",info.longVersionCode)
            .put("installer",installer ?: JSONObject.NULL).put("firstInstall",info.firstInstallTime).put("lastUpdate",info.lastUpdateTime)
            .put("system",system).put("permissions",perms).put("certificates",certificates)
            .put("apkReadable",File(ai.sourceDir).canRead()).put("splitApks",ai.splitSourceDirs?.size ?: 0)
            .put("accessibilityDeclared",info.services.orEmpty().any { it.permission=="android.permission.BIND_ACCESSIBILITY_SERVICE" })
            .put("adminDeclared",info.receivers.orEmpty().any { it.permission=="android.permission.BIND_DEVICE_ADMIN" })
            .put("accessibilityEnabled",info.packageName in accessibility).put("adminActive",info.packageName in admins).put("findings",findings)
            .put("special",JSONArray().apply { special.forEach { (id,state) -> put(JSONObject().put("id",id).put("state",state)) } })
    }
    /** Only capabilities the app requests or declares are listed, so "denied" always means requested-but-not-allowed. */
    private fun special(info: PackageInfo, ai: ApplicationInfo, requested: Set<String>, granted: Set<String>, listeners: Set<String>?): Map<String,String> {
        val result=linkedMapOf<String,String>()
        for(op in SpecialAccess.ops) if(op.permission in requested && Build.VERSION.SDK_INT>=op.minSdk) result[op.id]=SpecialAccess.resolve(mode(op.op,ai.uid,info.packageName),op.permission in granted)
        if(info.services.orEmpty().any { it.permission=="android.permission.BIND_NOTIFICATION_LISTENER_SERVICE" })
            result["notification_listener"]=when { listeners==null -> SpecialAccess.UNAVAILABLE; info.packageName in listeners -> SpecialAccess.ALLOWED; else -> SpecialAccess.DENIED }
        if("android.permission.ACCESS_BACKGROUND_LOCATION" in requested) result["background_location"]=if("android.permission.ACCESS_BACKGROUND_LOCATION" in granted) SpecialAccess.ALLOWED else SpecialAccess.DENIED
        if(try { power.isIgnoringBatteryOptimizations(info.packageName) } catch(_: Exception) { false }) result["battery_unrestricted"]=SpecialAccess.ALLOWED
        return result
    }
    @Suppress("DEPRECATION")
    private fun mode(op: String, uid: Int, pkg: String): Int? = try {
        if(Build.VERSION.SDK_INT>=29) appOps.unsafeCheckOpNoThrow(op,uid,pkg) else appOps.checkOpNoThrow(op,uid,pkg)
    } catch(_: Exception) { null }
    @Suppress("DEPRECATION")
    fun hash(pkg: String): JSONObject {
        val ai=pm.getApplicationInfo(pkg,0); val paths=listOf(ai.sourceDir)+ai.splitSourceDirs.orEmpty().toList()
        val result=JSONArray()
        for((index,path) in paths.withIndex()) {
            val digest=MessageDigest.getInstance("SHA-256")
            File(path).inputStream().buffered().use { stream -> val buffer=ByteArray(65536); while(true) { val count=stream.read(buffer); if(count<0) break; digest.update(buffer,0,count) } }
            val hash=hex(digest.digest()); val match=threatDatabase.match(hash)
            result.put(JSONObject().put("part",if(index==0) "base" else "split-$index").put("sha256",hash).put("matchedSignature",match?.label ?: JSONObject.NULL))
        }
        return JSONObject().put("hashes",result).put("signatureCount",threatDatabase.signatures.size).put("databaseVersion",threatDatabase.version)
            .put("assessment",if(threatDatabase.signatures.isEmpty()) "No threat signatures installed. These hashes are fingerprints, not a malware verdict." else "Only exact local signature matches are supported. Absence of a match does not establish safety.")
    }
    private fun hex(data: ByteArray)=data.joinToString("") { "%02x".format(it.toInt() and 255) }
}
