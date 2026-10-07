package dev.tessiv.security.engine

data class Finding(val id: String, val severity: String, val explanation: String, val recommendation: String, val priority: String = "informational")
object RiskRules {
    private const val PLAY = "com.android.vending"
    fun evaluate(permissions: Set<String>, installer: String?, system: Boolean, accessibilityEnabled: Boolean, adminActive: Boolean, granted: Set<String> = emptySet(), special: Map<String, String> = emptyMap()): List<Finding> {
        val result = mutableListOf<Finding>()
        fun add(id: String, why: String, priority: String = "informational") { result.add(Finding(id, if(priority == "informational") "neutral" else "warning", why, "Review whether this capability is necessary. This signal alone does not establish malware.", priority)) }
        fun allowed(id: String) = special[id] == SpecialAccess.ALLOWED
        if (!system && installer != PLAY) add("source", if(installer == null) "Installation source is unavailable; verify where this app came from." else "Installer is $installer, rather than Google Play. Other legitimate stores exist.")
        if (permissions.containsAll(setOf("android.permission.RECORD_AUDIO", "android.permission.READ_CONTACTS"))) add("audio_contacts", "Requests both microphone and contacts access.")
        if (permissions.containsAll(setOf("android.permission.READ_SMS", "android.permission.INTERNET"))) add("sms_network", if("android.permission.READ_SMS" in granted) "SMS reading is granted and internet access is requested. Messaging and backup apps may legitimately need this combination." else "Requests SMS reading and internet access; SMS access is not granted.", if("android.permission.READ_SMS" in granted) "moderate" else "informational")
        if (permissions.containsAll(setOf("android.permission.CAMERA", "android.permission.ACCESS_BACKGROUND_LOCATION"))) add("camera_location", "Requests camera access and background location.")
        if (accessibilityEnabled) add("accessibility", "An accessibility service from this app is currently enabled. Assistive tools and automation may legitimately require this access.", "moderate")
        if (adminActive) add("administrator", "This app is an active device administrator. Device management apps may legitimately require this access.", "moderate")
        if (accessibilityEnabled && "android.permission.READ_SMS" in granted && permissions.contains("android.permission.SYSTEM_ALERT_WINDOW")) {
            val overlay = when(special["overlay"]) { SpecialAccess.ALLOWED -> "overlay access is allowed"; SpecialAccess.DENIED -> "overlay capability is requested but not allowed"; else -> "overlay capability is requested. Overlay authorization was not determined by this scan" }
            add("combined_control", "Enabled accessibility and granted SMS reading occur together, and $overlay. Review the combination in Android Settings.", "high")
        }
        if (permissions.contains("android.permission.REQUEST_INSTALL_PACKAGES")) {
            if (!system && allowed("install_apps")) add("installer", "Allowed to install other apps. App stores, browsers and file managers may legitimately need this.", "moderate")
            else add("installer", "Requests the ability to ask Android to install packages.")
        }
        if (!system && allowed("notification_listener")) add("notification_access", "Can read all notifications, which may include message text and one-time codes. Wearable, automation and assistant apps may legitimately need this.", "moderate")
        if (!system && allowed("overlay")) add("overlay", "Allowed to display over other apps.")
        if (!system && installer != PLAY && accessibilityEnabled && (allowed("overlay") || allowed("notification_listener")))
            add("sideload_control", "Installed outside Google Play with an enabled accessibility service plus ${if(allowed("overlay")) "overlay" else "notification"} access. Remote-control and banking malware commonly use this combination; some legitimate automation tools do too. Confirm you installed it deliberately.", "high")
        return result
    }
}
