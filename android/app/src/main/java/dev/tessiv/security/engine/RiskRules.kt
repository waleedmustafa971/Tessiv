package dev.tessiv.security.engine

data class Finding(val id: String, val severity: String, val explanation: String, val recommendation: String, val priority: String = "informational")
object RiskRules {
    private const val PLAY = "com.android.vending"
    fun evaluate(permissions: Set<String>, installer: String?, system: Boolean, accessibilityEnabled: Boolean, adminActive: Boolean, granted: Set<String> = emptySet(), special: Map<String, String> = emptyMap()): List<Finding> {
        val result = mutableListOf<Finding>()
        fun add(id: String, why: String, priority: String = "informational") { result.add(Finding(id, if(priority == "informational") "neutral" else "warning", why, "Check that the app really needs this. On its own, this does not mean the app is harmful.", priority)) }
        fun allowed(id: String) = special[id] == SpecialAccess.ALLOWED
        if (!system && installer != PLAY) add("source", if(installer == null) "Tessiv can't tell where this app came from (the source is unavailable). Make sure you know where you got it." else "Installed from $installer, not Google Play. Other app stores can be fine too.")
        if (permissions.containsAll(setOf("android.permission.RECORD_AUDIO", "android.permission.READ_CONTACTS"))) add("audio_contacts", "Can ask for both your microphone and your contacts.")
        if (permissions.containsAll(setOf("android.permission.READ_SMS", "android.permission.INTERNET"))) add("sms_network", if("android.permission.READ_SMS" in granted) "Can read your text messages and use the internet. Messaging and backup apps often need this." else "Asks to read your text messages and use the internet, but is not allowed to read texts.", if("android.permission.READ_SMS" in granted) "moderate" else "informational")
        if (permissions.containsAll(setOf("android.permission.CAMERA", "android.permission.ACCESS_BACKGROUND_LOCATION"))) add("camera_location", "Can ask for your camera and your location even when you are not using it.")
        if (accessibilityEnabled) add("accessibility", "Can see your screen and tap for you (accessibility is switched on). Helper and automation apps may need this.", "moderate")
        if (adminActive) add("administrator", "Can manage this phone, for example lock or erase it (device admin is on). Work and parental apps may need this.", "moderate")
        if (accessibilityEnabled && "android.permission.READ_SMS" in granted && permissions.contains("android.permission.SYSTEM_ALERT_WINDOW")) {
            val overlay = when(special["overlay"]) { SpecialAccess.ALLOWED -> "can draw over other apps"; SpecialAccess.DENIED -> "asks to draw over other apps but is not allowed"; else -> "asks to draw over other apps (Tessiv could not tell whether it is allowed)" }
            add("combined_control", "Can see your screen and tap for you, read your text messages, and $overlay. Together these allow taking over the phone, so make sure you trust it.", "high")
        }
        if (permissions.contains("android.permission.REQUEST_INSTALL_PACKAGES")) {
            if (!system && allowed("install_apps")) add("installer", "Allowed to install other apps. App stores, browsers and file managers may need this.", "moderate")
            else add("installer", "Can ask to install other apps.")
        }
        if (!system && allowed("notification_listener")) add("notification_access", "Can read all your notifications, including messages and one-time codes. Smartwatch and helper apps may need this.", "moderate")
        if (!system && allowed("overlay")) add("overlay", "Allowed to draw over other apps.")
        if (!system && installer != PLAY && accessibilityEnabled && (allowed("overlay") || allowed("notification_listener")))
            add("sideload_control", "Not from Google Play, can see your screen and tap for you, and can ${if(allowed("overlay")) "draw over other apps" else "read your notifications"}. Banking scams and remote-control tools use this mix; some helper apps do too. Make sure you installed it on purpose.", "high")
        return result
    }
}
