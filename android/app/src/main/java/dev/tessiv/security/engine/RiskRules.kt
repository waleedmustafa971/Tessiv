package dev.tessiv.security.engine

data class Finding(val id: String, val severity: String, val explanation: String, val recommendation: String)
object RiskRules {
    fun evaluate(permissions: Set<String>, installer: String?, system: Boolean, accessibilityEnabled: Boolean, adminActive: Boolean): List<Finding> {
        val result = mutableListOf<Finding>()
        fun add(id: String, why: String) { result.add(Finding(id, "warning", why, "Review whether this capability is necessary. This signal alone does not establish malware.")) }
        if (!system && installer != "com.android.vending") add("source", if(installer == null) "Installation source is unavailable; verify where this app came from." else "Installer is $installer, rather than Google Play. Other legitimate stores exist.")
        if (permissions.containsAll(setOf("android.permission.RECORD_AUDIO", "android.permission.READ_CONTACTS"))) add("audio_contacts", "Requests both microphone and contacts access.")
        if (permissions.containsAll(setOf("android.permission.READ_SMS", "android.permission.INTERNET"))) add("sms_network", "Requests SMS reading and internet access.")
        if (permissions.containsAll(setOf("android.permission.CAMERA", "android.permission.ACCESS_BACKGROUND_LOCATION"))) add("camera_location", "Requests camera access and background location.")
        if (accessibilityEnabled) add("accessibility", "An accessibility service from this app is currently enabled.")
        if (adminActive) add("administrator", "This app is an active device administrator.")
        if (permissions.contains("android.permission.REQUEST_INSTALL_PACKAGES")) add("installer", "Requests the ability to ask Android to install packages.")
        return result
    }
}
