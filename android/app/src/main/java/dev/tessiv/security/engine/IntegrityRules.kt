package dev.tessiv.security.engine

import org.json.JSONArray
import org.json.JSONObject
import java.time.LocalDate
import java.time.temporal.ChronoUnit

/** Raw observations from public Android APIs. null means the platform did not provide a reliable answer. */
data class IntegrityFacts(
    val screenLock: Boolean? = null,
    val strongBiometric: String? = null,
    val encryption: String? = null,
    val securityPatch: String? = null,
    val developerOptions: Boolean? = null,
    val usbDebugging: Boolean? = null,
    val wirelessDebugging: Boolean? = null,
    val buildType: String? = null,
    val buildTags: String? = null,
    val rootIndicators: List<String>? = null,
    val userCertificates: List<String>? = null,
    val vpn: String? = null,
    val privateDns: String? = null,
    /** "" when no proxy is configured; null when proxy settings could not be read. */
    val proxy: String? = null,
    val attestation: AttestationRecord? = null,
    val chain: ChainResult? = null,
    val attestationError: String? = null,
)

data class IntegrityCheck(val id: String, val title: String, val status: String, val value: String, val detail: String, val action: String? = null) {
    fun json(): JSONObject = JSONObject().put("id", id).put("title", title).put("status", status).put("value", value).put("detail", detail).put("action", action ?: JSONObject.NULL)
}

/** Converts observations into explainable checks. Status is ok, review, info or unavailable; never a security score. */
object IntegrityRules {
    const val OK = "ok"; const val REVIEW = "review"; const val INFO = "info"; const val UNAVAILABLE = "unavailable"

    fun evaluate(f: IntegrityFacts, today: LocalDate): List<IntegrityCheck> {
        val checks = mutableListOf<IntegrityCheck>()
        fun add(id: String, title: String, status: String, value: String, detail: String, action: String? = null) { checks.add(IntegrityCheck(id, title, status, value, detail, action)) }
        fun missing(id: String, title: String, detail: String, action: String? = null) = add(id, title, UNAVAILABLE, "Unavailable", detail, action)

        when (f.screenLock) {
            true -> add("screen_lock", "Screen lock", OK, "Secure lock set", "A PIN, pattern or password protects this device.", "security")
            false -> add("screen_lock", "Screen lock", REVIEW, "None", "Anyone holding the phone can open it, and file encryption is not tied to a credential.", "security")
            null -> missing("screen_lock", "Screen lock", "Android did not report the lock state.", "security")
        }
        when (f.strongBiometric) {
            "enrolled" -> add("biometric", "Strong biometrics", INFO, "Enrolled", "A Class 3 biometric can unlock the device and authorize apps.", "security")
            "none_enrolled" -> add("biometric", "Strong biometrics", INFO, "Not enrolled", "Supported hardware is present but nothing is enrolled.", "security")
            "no_hardware" -> add("biometric", "Strong biometrics", INFO, "Not supported", "No Class 3 biometric hardware is available.")
            else -> missing("biometric", "Strong biometrics", "Biometric status is unavailable on this Android version or was not reported.")
        }
        when (f.encryption) {
            "per_user", "active" -> add("encryption", "Storage encryption", OK, "Active", "User data is encrypted at rest.")
            "default_key" -> add("encryption", "Storage encryption", REVIEW, "Default key", "Data is encrypted with a key that no screen-lock credential protects. Set a screen lock.", "security")
            "inactive", "unsupported" -> add("encryption", "Storage encryption", REVIEW, if (f.encryption == "inactive") "Inactive" else "Unsupported", "User data is not encrypted at rest.")
            else -> missing("encryption", "Storage encryption", "Android did not report encryption status.")
        }
        val patch = f.securityPatch?.let { try { LocalDate.parse(it) } catch (_: Exception) { null } }
        if (patch == null) missing("security_patch", "Security patch", "The security patch date was not reported or could not be read.", "update")
        else {
            val age = ChronoUnit.DAYS.between(patch, today).coerceAtLeast(0)
            val status = when { age <= 92 -> OK; age <= 183 -> INFO; else -> REVIEW }
            add("security_patch", "Security patch", status, f.securityPatch!!, when (status) {
                OK -> "Published within about the last three months ($age days ago)."
                INFO -> "About ${age / 30} months old. Check for system updates."
                else -> "About ${age / 30} months old. Known vulnerabilities fixed since then are not patched on this device."
            }, "update")
        }
        attestation(f, patch, ::add, ::missing)
        when (f.developerOptions) {
            true -> add("developer_options", "Developer options", INFO, "On", "Advanced settings are unlocked. Turn them off if you don't use them.", "developer")
            false -> add("developer_options", "Developer options", OK, "Off", "Advanced debugging settings are hidden.")
            null -> missing("developer_options", "Developer options", "The setting could not be read.")
        }
        when (f.usbDebugging) {
            true -> add("usb_debugging", "USB debugging", REVIEW, "On", "A computer you authorized can install apps and read data over USB. Turn it off when you aren't developing.", "developer")
            false -> add("usb_debugging", "USB debugging", OK, "Off", "Computers cannot issue debugging commands over USB.")
            null -> missing("usb_debugging", "USB debugging", "The setting could not be read.")
        }
        when (f.wirelessDebugging) {
            true -> add("wireless_debugging", "Wireless debugging", REVIEW, "On", "Paired computers on the same network can control this device. Turn it off when not in use.", "developer")
            false -> add("wireless_debugging", "Wireless debugging", OK, "Off", "Debugging over Wi-Fi is not enabled.")
            null -> missing("wireless_debugging", "Wireless debugging", "Android does not let apps read this setting here.")
        }
        if (f.buildType == null || f.buildTags == null) missing("build", "System build", "Build metadata was not reported.")
        else if (f.buildType == "user" && f.buildTags.split(',').contains("release-keys")) add("build", "System build", OK, "Release", "A production build signed with release keys (${f.buildTags}).")
        else add("build", "System build", REVIEW, "${f.buildType} / ${f.buildTags}", "This is not a production release build. Engineering and test-key builds relax security restrictions.")
        when {
            f.rootIndicators == null -> missing("root", "Root indicators", "Indicator paths could not be checked.")
            f.rootIndicators.isNotEmpty() -> add("root", "Root indicators", REVIEW, "${f.rootIndicators.size} found", "Found ${f.rootIndicators.joinToString()}. Rooting lets apps with root access bypass Android's app sandbox. If you didn't root this device, investigate.")
            else -> add("root", "Root indicators", OK, "None found", "No su binaries at common locations. Root hiding tools can conceal these, so this is not proof the device is unrooted.")
        }
        when {
            f.userCertificates == null -> missing("user_ca", "User certificates", "The certificate store could not be read.", "security")
            f.userCertificates.isNotEmpty() -> add("user_ca", "User certificates", REVIEW, "${f.userCertificates.size} installed", "User-installed certificate authorities: ${f.userCertificates.take(5).joinToString("; ")}. Apps that trust user certificates can have their encrypted traffic inspected by whoever holds these. Remove any you don't recognize.", "security")
            else -> add("user_ca", "User certificates", OK, "None", "No user-installed certificate authorities. Only system-trusted authorities are present.")
        }
        when {
            f.vpn == null -> missing("vpn", "VPN", "Network state could not be read.", "vpn")
            f.vpn == "tessiv" -> add("vpn", "VPN", OK, "Tessiv DNS monitor", "Tessiv's local DNS monitor is the active VPN.", "vpn")
            f.vpn == "other" -> add("vpn", "VPN", INFO, "Another app", "Another app's VPN is active and can route your traffic. Make sure you know which app it is.", "vpn")
            else -> add("vpn", "VPN", INFO, "None", "No VPN is active.", "vpn")
        }
        when {
            f.privateDns == null -> missing("private_dns", "Private DNS", "Private DNS status could not be read.", "network")
            f.privateDns.startsWith("strict:") -> add("private_dns", "Private DNS", OK, f.privateDns.removePrefix("strict:"), "Lookups are encrypted to this provider. Tessiv's DNS monitor cannot observe them while this is set.", "network")
            f.privateDns == "opportunistic" -> add("private_dns", "Private DNS", OK, "Automatic (encrypted)", "The current network supports encrypted DNS and it is in use.", "network")
            else -> add("private_dns", "Private DNS", INFO, "Not encrypted", "Lookups on the current network are not encrypted. Anyone operating the network can see them.", "network")
        }
        when {
            f.proxy == null -> missing("proxy", "HTTP proxy", "Proxy settings could not be read.", "network")
            f.proxy.isEmpty() -> add("proxy", "HTTP proxy", OK, "None", "No global HTTP proxy is configured for the current network.", "network")
            else -> add("proxy", "HTTP proxy", REVIEW, f.proxy, "Web traffic from many apps is sent through this proxy. Remove it if you didn't set it up.", "network")
        }
        add("play_protect", "Play Protect", UNAVAILABLE, "Check in Play Store", "Android has no public on-device API for Play Protect status. Open Play Store > Profile > Play Protect.")
        return checks
    }

    private fun attestation(f: IntegrityFacts, patch: LocalDate?, add: (String, String, String, String, String, String?) -> Unit, missing: (String, String, String, String?) -> Unit) {
        val record = f.attestation; val chain = f.chain
        when {
            record == null -> missing("verified_boot", "Verified boot", f.attestationError ?: "Key attestation did not produce a record on this device.", null)
            chain == null || !chain.signaturesValid -> add("verified_boot", "Verified boot", REVIEW, "Not verifiable", (chain?.reason ?: "The attestation chain was not checked.") + " A broken chain can mean the keystore is being tampered with.", null)
            !chain.anchoredToGoogle -> missing("verified_boot", "Verified boot", chain.reason + " Boot state cannot be trusted without a recognized root.", null)
            record.rootOfTrust == null -> missing("verified_boot", "Verified boot", "Attestation came from ${Attestation.securityLevelName(record.securityLevel)} without a hardware root of trust.", null)
            else -> {
                val trust = record.rootOfTrust
                val level = Attestation.securityLevelName(record.securityLevel)
                when {
                    !trust.deviceLocked -> add("verified_boot", "Verified boot", REVIEW, "Bootloader unlocked", "Secure hardware ($level) reports an unlocked bootloader, boot state ${Attestation.bootStateName(trust.verifiedBootState)}. A modified system can be installed. If you didn't unlock it, investigate.", null)
                    trust.verifiedBootState == Attestation.VERIFIED -> add("verified_boot", "Verified boot", OK, "Locked, verified", "Secure hardware ($level) reports a locked bootloader and an operating system signed by the manufacturer. ${chain.reason}", null)
                    trust.verifiedBootState == Attestation.SELF_SIGNED -> add("verified_boot", "Verified boot", INFO, "Locked, custom key", "The bootloader is locked to a user-installed signing key. This is expected for alternative operating systems you installed yourself.", null)
                    else -> add("verified_boot", "Verified boot", REVIEW, Attestation.bootStateName(trust.verifiedBootState), "Secure hardware ($level) reports that the operating system could not be verified.", null)
                }
                val attested = record.osPatchLevel
                if (attested != null && patch != null && attested in 190001..999912) {
                    val reported = patch.year * 100L + patch.monthValue
                    if (attested == reported) add("patch_consistency", "Patch level consistency", OK, "Matches", "Secure hardware reports the same patch month as the system settings.", null)
                    else add("patch_consistency", "Patch level consistency", INFO, "${attested / 100}-${"%02d".format(attested % 100)} attested", "Secure hardware reports a different patch month than the system displays (${patch.year}-${"%02d".format(patch.monthValue)}). Some manufacturers report these differently; a mismatch can also indicate modified system properties.", null)
                }
            }
        }
    }

    // These follow the current network or user enrolment and would flood the timeline when switching Wi-Fi.
    private val transient = setOf("vpn", "private_dns", "biometric")

    /** Emits observed transitions between two check lists. Unavailable states and network-dependent values never produce events. */
    fun compare(previous: JSONArray?, current: List<IntegrityCheck>): List<ObservedChange> {
        if (previous == null) return emptyList()
        val old = (0 until previous.length()).map { previous.getJSONObject(it) }.associateBy { it.optString("id") }
        val changes = mutableListOf<ObservedChange>()
        for (check in current) {
            val before = old[check.id] ?: continue
            val oldStatus = before.optString("status"); val oldValue = before.optString("value")
            if (check.id in transient || check.status == UNAVAILABLE || oldStatus == UNAVAILABLE) continue
            if (oldStatus == check.status && oldValue == check.value) continue
            changes.add(ObservedChange("system", if (check.status == REVIEW) "warning" else "neutral", "Device check changed: ${check.title}",
                "$oldValue → ${check.value}. ${check.detail} Observed between device checks."))
        }
        return changes
    }
}
