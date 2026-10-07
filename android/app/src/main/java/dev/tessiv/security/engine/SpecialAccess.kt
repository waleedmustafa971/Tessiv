package dev.tessiv.security.engine

/** Special app access that Android gates behind App Ops or settings rather than runtime permission dialogs. */
object SpecialAccess {
    const val ALLOWED = "allowed"; const val DENIED = "denied"; const val UNAVAILABLE = "unavailable"
    // AppOpsManager mode constants (public API values).
    const val MODE_ALLOWED = 0; const val MODE_IGNORED = 1; const val MODE_ERRORED = 2; const val MODE_DEFAULT = 3; const val MODE_FOREGROUND = 4

    data class Op(val id: String, val permission: String, val op: String, val minSdk: Int = 26)
    val ops = listOf(
        Op("overlay", "android.permission.SYSTEM_ALERT_WINDOW", "android:system_alert_window"),
        Op("install_apps", "android.permission.REQUEST_INSTALL_PACKAGES", "android:request_install_packages"),
        Op("usage_access", "android.permission.PACKAGE_USAGE_STATS", "android:get_usage_stats"),
        Op("write_settings", "android.permission.WRITE_SETTINGS", "android:write_settings"),
        Op("all_files", "android.permission.MANAGE_EXTERNAL_STORAGE", "android:manage_external_storage", 30),
    )
    val labels = mapOf(
        "overlay" to "Display over other apps", "install_apps" to "Install unknown apps", "usage_access" to "Usage access",
        "write_settings" to "Modify system settings", "all_files" to "All files access", "notification_listener" to "Notification access",
        "background_location" to "Background location", "battery_unrestricted" to "Unrestricted battery use",
    )
    /** Becoming allowed for these is worth a warning-level timeline entry. */
    val sensitive = setOf("overlay", "install_apps", "notification_listener", "all_files", "usage_access", "background_location")

    /** MODE_DEFAULT defers to the underlying permission grant, matching how Android itself evaluates these ops. */
    fun resolve(mode: Int?, permissionGranted: Boolean): String = when (mode) {
        null -> UNAVAILABLE
        MODE_ALLOWED, MODE_FOREGROUND -> ALLOWED
        MODE_DEFAULT -> if (permissionGranted) ALLOWED else DENIED
        else -> DENIED
    }

    /** Parses Settings.Secure enabled-listener strings ("pkg/cls:pkg2/cls2") into package names. */
    fun enabledPackages(setting: String?): Set<String> =
        setting.orEmpty().split(':').map { it.substringBefore('/').trim() }.filter { it.isNotEmpty() }.toSet()

    fun label(id: String) = labels[id] ?: id
}
