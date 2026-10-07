package dev.tessiv.security.engine

data class Finding(val id: String, val severity: String, val explanation: String, val recommendation: String, val priority: String = "informational")
object RiskRules {
    fun evaluate(permissions: Set<String>, installer: String?, system: Boolean, accessibilityEnabled: Boolean, adminActive: Boolean, granted: Set<String> = emptySet()): List<Finding> {
        val result = mutableListOf<Finding>()
        fun add(id: String, why: String, priority: String = "informational") { result.add(Finding(id, if(priority == "informational") "neutral" else "warning", why, "Review whether this capability is necessary. This signal alone does not establish malware.", priority)) }
        if (!system && installer != "com.android.vending") add("source", if(installer == null) "Installation source is unavailable; verify where this app came from." else "Installer is $installer, rather than Google Play. Other legitimate stores exist.")
        if (permissions.containsAll(setOf("android.permission.RECORD_AUDIO", "android.permission.READ_CONTACTS"))) add("audio_contacts", "Requests both microphone and contacts access.")
        if (permissions.containsAll(setOf("android.permission.READ_SMS", "android.permission.INTERNET"))) add("sms_network", if("android.permission.READ_SMS" in granted) "SMS reading is granted and internet access is requested. Messaging and backup apps may legitimately need this combination." else "Requests SMS reading and internet access; SMS access is not granted.", if("android.permission.READ_SMS" in granted) "moderate" else "informational")
        if (permissions.containsAll(setOf("android.permission.CAMERA", "android.permission.ACCESS_BACKGROUND_LOCATION"))) add("camera_location", "Requests camera access and background location.")
        if (accessibilityEnabled) add("accessibility", "An accessibility service from this app is currently enabled. Assistive tools and automation may legitimately require this access.", "moderate")
        if (adminActive) add("administrator", "This app is an active device administrator. Device management apps may legitimately require this access.", "moderate")
        if (accessibilityEnabled && "android.permission.READ_SMS" in granted && permissions.contains("android.permission.SYSTEM_ALERT_WINDOW")) add("combined_control", "Enabled accessibility and granted SMS reading occur together with requested overlay capability. Overlay authorization is not established by this scan; review the combination in Android Settings.", "high")
        if (permissions.contains("android.permission.REQUEST_INSTALL_PACKAGES")) add("installer", "Requests the ability to ask Android to install packages.")
        return result
    }
}
