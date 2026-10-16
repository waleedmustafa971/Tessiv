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
            true -> add("screen_lock", "Screen lock", OK, "Secure lock set", "A PIN, pattern or password protects this phone.", "security")
            false -> add("screen_lock", "Screen lock", REVIEW, "None", "Anyone who picks up the phone can open it. Set a PIN, pattern or password.", "security")
            null -> missing("screen_lock", "Screen lock", "Android did not say whether a lock is set.", "security")
        }
        when (f.strongBiometric) {
            "enrolled" -> add("biometric", "Fingerprint or face unlock", INFO, "Enrolled", "A secure fingerprint or face unlock is set up.", "security")
            "none_enrolled" -> add("biometric", "Fingerprint or face unlock", INFO, "Not enrolled", "This phone supports secure fingerprint or face unlock, but none is set up.", "security")
            "no_hardware" -> add("biometric", "Fingerprint or face unlock", INFO, "Not supported", "This phone has no secure fingerprint or face unlock.")
            else -> missing("biometric", "Fingerprint or face unlock", "Android did not say whether fingerprint or face unlock is set up.")
        }
        when (f.encryption) {
            "per_user", "active" -> add("encryption", "Data protection (encryption)", OK, "Active", "Your data is scrambled while the phone is locked, so it is unreadable if the phone is lost.")
            "default_key" -> add("encryption", "Data protection (encryption)", REVIEW, "Weak", "Your data is scrambled, but without a screen lock it is easy to unscramble. Set a screen lock.", "security")
            "inactive", "unsupported" -> add("encryption", "Data protection (encryption)", REVIEW, if (f.encryption == "inactive") "Inactive" else "Unsupported", "Your data is not scrambled, so anyone with the phone could read it.")
            else -> missing("encryption", "Data protection (encryption)", "Android did not say whether your data is protected.")
        }
        val patch = f.securityPatch?.let { try { LocalDate.parse(it) } catch (_: Exception) { null } }
        if (patch == null) missing("security_patch", "Security update", "Android did not say when the last security update was installed.", "update")
        else {
            val age = ChronoUnit.DAYS.between(patch, today).coerceAtLeast(0)
            val status = when { age <= 92 -> OK; age <= 183 -> INFO; else -> REVIEW }
            add("security_patch", "Security update", status, f.securityPatch!!, when (status) {
                OK -> "Recent: released $age days ago."
                INFO -> "About ${age / 30} months old. Look for a system update."
                else -> "About ${age / 30} months old. Security holes fixed since then are still open on this phone. Install updates, or consider a phone that still gets them."
            }, "update")
        }
        attestation(f, patch, ::add, ::missing)
        when (f.developerOptions) {
            true -> add("developer_options", "Developer options", INFO, "On", "Hidden settings for app makers are switched on. Turn them off if you don't use them.", "developer")
            false -> add("developer_options", "Developer options", OK, "Off", "Hidden settings for app makers are off.")
            null -> missing("developer_options", "Developer options", "The setting could not be read.")
        }
        when (f.usbDebugging) {
            true -> add("usb_debugging", "Computer control over USB", REVIEW, "On", "A computer you allowed can install apps and read data through a cable (USB debugging). Turn it off unless you need it.", "developer")
            false -> add("usb_debugging", "Computer control over USB", OK, "Off", "Computers cannot control the phone through a cable.")
            null -> missing("usb_debugging", "Computer control over USB", "The setting could not be read.")
        }
        when (f.wirelessDebugging) {
            true -> add("wireless_debugging", "Computer control over Wi-Fi", REVIEW, "On", "Paired computers on the same Wi-Fi can control this phone (wireless debugging). Turn it off unless you need it.", "developer")
            false -> add("wireless_debugging", "Computer control over Wi-Fi", OK, "Off", "Computers cannot control the phone over Wi-Fi.")
            null -> missing("wireless_debugging", "Computer control over Wi-Fi", "Android does not let apps read this setting here.")
        }
        if (f.buildType == null || f.buildTags == null) missing("build", "Official phone software", "Android did not describe its software.")
        else if (f.buildType == "user" && f.buildTags.split(',').contains("release-keys")) add("build", "Official phone software", OK, "Official", "This is the maker's official, finished software.")
        else add("build", "Official phone software", REVIEW, "${f.buildType} / ${f.buildTags}", "This is test or development software, which has weaker security than the official version.")
        when {
            f.rootIndicators == null -> missing("root", "Signs of rooting", "Tessiv could not look for signs of rooting.")
            f.rootIndicators.isNotEmpty() -> add("root", "Signs of rooting", REVIEW, "${f.rootIndicators.size} found", "Found ${f.rootIndicators.joinToString()}. A rooted phone lets apps break out of Android's safety walls. If you didn't root this phone, someone else may have.")
            else -> add("root", "Signs of rooting", OK, "None found", "No signs of rooting found. Some tools can hide them, so this is not proof.")
        }
        when {
            f.userCertificates == null -> missing("user_ca", "Extra security certificates", "Tessiv could not read the installed certificates.", "security")
            f.userCertificates.isNotEmpty() -> add("user_ca", "Extra security certificates", REVIEW, "${f.userCertificates.size} installed", "Installed: ${f.userCertificates.take(5).joinToString("; ")}. Whoever owns these may be able to read some of your private internet traffic. Remove any you don't recognise, unless your school or work installed it.", "security")
            else -> add("user_ca", "Extra security certificates", OK, "None", "No extra certificates installed. Only the ones that came with Android.")
        }
        when {
            f.vpn == null -> missing("vpn", "VPN", "Tessiv could not read the network state.", "vpn")
            f.vpn == "tessiv" -> add("vpn", "VPN", OK, "Tessiv", "Tessiv's website watch or internet blocker is running. Nothing leaves your phone.", "vpn")
            f.vpn == "other" -> add("vpn", "VPN", INFO, "Another app", "Another app's VPN is on, and it can see your internet traffic. Make sure you know and trust that app.", "vpn")
            else -> add("vpn", "VPN", INFO, "None", "No VPN is active.", "vpn")
        }
        when {
            f.privateDns == null -> missing("private_dns", "Private DNS", "Tessiv could not read this setting.", "network")
            f.privateDns.startsWith("strict:") -> add("private_dns", "Private DNS", OK, f.privateDns.removePrefix("strict:"), "Website names are sent privately to this provider. While it is set, Tessiv's website watch can't see them.", "network")
            f.privateDns == "opportunistic" -> add("private_dns", "Private DNS", OK, "Automatic (private)", "Website names are sent privately on this network.", "network")
            else -> add("private_dns", "Private DNS", INFO, "Not private", "Whoever runs this network can see which websites you visit, though not what is on them.", "network")
        }
        when {
            f.proxy == null -> missing("proxy", "Traffic redirect (proxy)", "Tessiv could not read this setting.", "network")
            f.proxy.isEmpty() -> add("proxy", "Traffic redirect (proxy)", OK, "None", "Your web traffic goes straight out, not through someone else's computer.", "network")
            else -> add("proxy", "Traffic redirect (proxy)", REVIEW, f.proxy, "Web traffic from many apps goes through this computer first. Remove it if you didn't set it up.", "network")
        }
        add("play_protect", "Google Play Protect", UNAVAILABLE, "Check in Play Store", "Google does not let apps read this. Open Play Store, tap your profile picture, then Play Protect.")
        return checks
    }

    private fun attestation(f: IntegrityFacts, patch: LocalDate?, add: (String, String, String, String, String, String?) -> Unit, missing: (String, String, String, String?) -> Unit) {
        val record = f.attestation; val chain = f.chain
        when {
            record == null -> missing("verified_boot", "Genuine phone software", "This phone's security chip did not answer Tessiv's check.", null)
            chain == null || !chain.signaturesValid -> add("verified_boot", "Genuine phone software", REVIEW, "Not verifiable", "The phone's security chip gave an answer that could not be checked. This can mean someone tampered with it.", null)
            !chain.anchoredToGoogle -> missing("verified_boot", "Genuine phone software", "The phone's security chip answered, but not with a signature Tessiv can trust.", null)
            record.rootOfTrust == null -> missing("verified_boot", "Genuine phone software", "The phone's security chip did not confirm how the phone started.", null)
            else -> {
                val trust = record.rootOfTrust
                val level = Attestation.securityLevelName(record.securityLevel)
                when {
                    !trust.deviceLocked -> add("verified_boot", "Genuine phone software", REVIEW, "Unlocked", "The phone's security chip says the phone is unlocked, so changed software can be installed on it. If you didn't do this, someone else may have.", null)
                    trust.verifiedBootState == Attestation.VERIFIED -> add("verified_boot", "Genuine phone software", OK, "Genuine", "The phone's security chip confirms the phone runs its maker's untouched software.", null)
                    trust.verifiedBootState == Attestation.SELF_SIGNED -> add("verified_boot", "Genuine phone software", INFO, "Custom, locked", "The phone runs software that is not from its maker, locked by its owner. Expected only if you installed another Android version yourself.", null)
                    else -> add("verified_boot", "Genuine phone software", REVIEW, Attestation.bootStateName(trust.verifiedBootState), "The phone's security chip could not confirm that the software is genuine.", null)
                }
                val attested = record.osPatchLevel
                if (attested != null && patch != null && attested in 190001..999912) {
                    val reported = patch.year * 100L + patch.monthValue
                    if (attested == reported) add("patch_consistency", "Update date matches", OK, "Matches", "The security chip and Settings agree on the last update.", null)
                    else add("patch_consistency", "Update date matches", INFO, "${attested / 100}-${"%02d".format(attested % 100)} attested", "The security chip and Settings show different update months (Settings says ${patch.year}-${"%02d".format(patch.monthValue)}). Some makers do this; it can also mean the software was changed.", null)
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
            changes.add(ObservedChange("system", if (check.status == REVIEW) "warning" else "neutral", "Phone setting changed: ${check.title}",
                "$oldValue → ${check.value}. ${check.detail} Observed between device checks."))
        }
        return changes
    }
}
