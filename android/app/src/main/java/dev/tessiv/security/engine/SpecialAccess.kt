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
        "overlay" to "Draw over other apps", "install_apps" to "Install other apps", "usage_access" to "See which apps you use",
        "write_settings" to "Change phone settings", "all_files" to "All your files", "notification_listener" to "Read notifications",
        "background_location" to "Location in the background", "battery_unrestricted" to "Run freely in the background",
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
