package dev.tessiv.security.engine

/** What the spyware and fake-app rules need to know about one installed app. */
data class AppFacts(
    val packageName: String, val label: String, val system: Boolean, val installer: String?,
    val certificatesSha256: List<String>, val certificatesSha1: List<String>, val hasLauncher: Boolean,
    val accessibilityEnabled: Boolean, val adminActive: Boolean, val notificationAccess: Boolean, val requested: Set<String>,
)

/**
 * Deterministic spyware and impostor checks. Indicator matches come from the signed pack; the heuristics combine
 * signals that monitoring software relies on. Every finding says what was observed and what could explain it.
 */
object SpywareRules {
    private const val PLAY = "com.android.vending"
    val ids = setOf("stalkerware_certificate", "stalkerware_package", "monitoring_app", "repackaged", "impostor_name",
        "hidden_monitoring", "hidden_persistent", "system_disguise", "no_icon_access")
    private val systemWords = setOf("system", "systemservice", "systemupdate", "update", "updater", "service", "services", "sync", "backup", "framework", "securityupdate")
    private const val SAFETY = "If you did not install it, someone may be monitoring this phone. Removing it can alert the person who installed it: if you feel unsafe, contact a support service first, from a device they cannot access. Then remove it in Android settings."

    fun evaluate(app: AppFacts, pack: IndicatorPack?, platformCertificates: Set<String>): List<Finding> {
        val out = mutableListOf<Finding>()
        val fromPlay = app.installer == PLAY
        // Built-in system apps are part of the firmware and cannot be installed by someone else, so indicators apply only to installed apps.
        if (pack != null && !app.system) {
            val certFamily = app.certificatesSha1.firstNotNullOfOrNull { pack.byCertificate(it) }
            val packageFamily = pack.byPackage(app.packageName)
            val family = certFamily ?: packageFamily
            when {
                family != null && family.malicious && certFamily != null -> out += Finding("stalkerware_certificate", "danger",
                    "Signed with the same key as ${family.name}, known ${family.kind} (listed by ${family.credit}). This is a strong sign that this app spies on the phone.", SAFETY, "high")
                family != null && family.advanced -> out += Finding("stalkerware_package", "danger",
                    "Has the same app ID as ${family.name}, known ${family.kind} (listed by ${family.credit}). Advanced spyware is rare and usually aimed at specific people.", SAFETY, "high")
                family != null && family.malicious -> out += Finding("stalkerware_package", "warning",
                    "Has the same app ID as ${family.name}, known ${family.kind} (listed by ${family.credit}). Its signing key didn't match the known ones, so it could be a new version or an unrelated app with the same ID.", SAFETY, "high")
                family != null -> out += Finding("monitoring_app", "warning",
                    "This is ${family.name}, a monitoring or remote-support app. That is expected if you or your organisation installed it on purpose.",
                    "If you don't recognise it, check who set it up and remove it in Android settings.", "moderate")
            }
            for (official in pack.officialApps) {
                val signedByOwner = app.certificatesSha256.any { it in official.certificatesSha256 }
                if (app.packageName in official.packages && !signedByOwner && app.certificatesSha256.isNotEmpty()) {
                    out += Finding("repackaged", "warning",
                        "Has the app ID of ${official.name} but a different developer signature than the real app. It is probably a modified copy, which can include hidden tracking or malware.",
                        "Remove it and install ${official.name} from Google Play or the developer's own site.", "high")
                } else if (app.packageName !in official.packages && !signedByOwner && !fromPlay && !app.system &&
                    official.labels.any { normalize(it) == normalize(app.label) }) {
                    out += Finding("impostor_name", "warning",
                        "Is named \"${app.label}\" like ${official.name}, but it is a different app that was not installed from Google Play. Fake copies of popular apps are a common way to spread malware.",
                        "Unless you know where it came from, remove it and use the official app.", "high")
                }
            }
        }
        if (!app.system && !app.hasLauncher) {
            val access = listOfNotNull("accessibility".takeIf { app.accessibilityEnabled }, "device admin".takeIf { app.adminActive }, "notification access".takeIf { app.notificationAccess })
            if (access.isNotEmpty()) {
                if (!fromPlay) out += Finding("hidden_monitoring", "warning",
                    "Has no app icon and holds ${access.joinToString(" and ")}. Monitoring apps hide their icon this way. Some legitimate plugins, such as watch companions, also have no icon.", SAFETY, "high")
                else out += Finding("no_icon_access", "neutral",
                    "Has no app icon and holds ${access.joinToString(" and ")}. It was installed from Google Play; companion plugins often work this way.",
                    "Check that you recognise it.", "informational")
            } else if (!fromPlay && "android.permission.RECEIVE_BOOT_COMPLETED" in app.requested && "android.permission.FOREGROUND_SERVICE" in app.requested) {
                out += Finding("hidden_persistent", "warning",
                    "Has no app icon, starts when the phone starts and can keep running in the background, and was not installed from Google Play. Hidden monitoring apps use this pattern.",
                    "Check that you recognise it; if not, review it in Android settings.", "moderate")
            }
        }
        if (!app.system && !fromPlay && app.certificatesSha256.none { it in platformCertificates }) {
            val words = tokens(app.packageName) + tokens(app.label)
            if (words.any { it in systemWords }) out += Finding("system_disguise", "warning",
                "Its name (\"${app.label}\", ${app.packageName}) suggests a system component, but it is not part of Android and was not installed from Google Play. Spyware often disguises itself this way.",
                "Check whether you installed it. Real system updates come from Settings, not separately installed apps.", "moderate")
        }
        return out
    }

    fun normalize(label: String) = label.lowercase().filter { it.isLetterOrDigit() }
    private fun tokens(s: String) = s.lowercase().split(Regex("[^a-z0-9]+")).filter { it.isNotEmpty() }.toSet()
}
