package dev.tessiv.security.device

import android.app.KeyguardManager
import android.app.admin.DevicePolicyManager
import android.content.Context
import android.hardware.biometrics.BiometricManager
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.os.Build
import android.provider.Settings
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import dev.tessiv.security.data.SecurityDatabase
import dev.tessiv.security.engine.Attestation
import dev.tessiv.security.engine.AttestationRecord
import dev.tessiv.security.engine.RootOfTrust
import dev.tessiv.security.engine.ChainResult
import dev.tessiv.security.engine.IntegrityFacts
import dev.tessiv.security.engine.IntegrityRules
import dev.tessiv.security.engine.ObservedChange
import dev.tessiv.security.network.NetworkMonitor
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.security.KeyPairGenerator
import java.security.KeyStore
import java.security.SecureRandom
import java.security.cert.X509Certificate
import java.security.spec.ECGenParameterSpec
import java.time.LocalDate

/** Collects device-security observations through public APIs only. No hidden APIs, reflection, or root access. */
class DeviceIntegrity(private val context: Context) {
    private val db = SecurityDatabase.get(context)

    /** Runs all checks, records observed transitions as events, and returns the result for display. */
    fun check(): JSONObject {
        val facts = collect()
        val checks = IntegrityRules.evaluate(facts, LocalDate.now())
        val array = JSONArray().apply { checks.forEach { put(it.json()) } }
        val previous = db.setting("integrity", "").takeIf { it.isNotEmpty() }?.let { try { JSONObject(it).getJSONArray("checks") } catch (_: Exception) { null } }
        val changes: List<ObservedChange> = IntegrityRules.compare(previous, checks)
        changes.forEach { db.event(it.category, it.severity, it.title, it.detail) }
        val result = JSONObject().put("time", System.currentTimeMillis()).put("checks", array).put("changes", changes.size)
        db.setSetting("integrity", result.toString())
        return result
    }

    private fun collect(): IntegrityFacts {
        val (record, chain, error) = attestation()
        return IntegrityFacts(
            screenLock = attempt { context.getSystemService(KeyguardManager::class.java).isDeviceSecure },
            strongBiometric = biometric(),
            encryption = attempt {
                when ((context.getSystemService(Context.DEVICE_POLICY_SERVICE) as DevicePolicyManager).storageEncryptionStatus) {
                    DevicePolicyManager.ENCRYPTION_STATUS_ACTIVE_PER_USER -> "per_user"
                    DevicePolicyManager.ENCRYPTION_STATUS_ACTIVE -> "active"
                    DevicePolicyManager.ENCRYPTION_STATUS_ACTIVE_DEFAULT_KEY -> "default_key"
                    DevicePolicyManager.ENCRYPTION_STATUS_INACTIVE -> "inactive"
                    DevicePolicyManager.ENCRYPTION_STATUS_UNSUPPORTED -> "unsupported"
                    else -> null
                }
            },
            securityPatch = Build.VERSION.SECURITY_PATCH.takeIf { it.isNotBlank() },
            developerOptions = globalFlag(Settings.Global.DEVELOPMENT_SETTINGS_ENABLED),
            usbDebugging = globalFlag(Settings.Global.ADB_ENABLED),
            // "adb_wifi_enabled" is not a public constant; reading it may be refused, which is reported as unavailable.
            wirelessDebugging = if (Build.VERSION.SDK_INT >= 30) globalFlag("adb_wifi_enabled") else false,
            buildType = Build.TYPE, buildTags = Build.TAGS,
            rootIndicators = attempt { ROOT_PATHS.filter { File(it).exists() } },
            userCertificates = userCertificates(),
            vpn = vpnState(),
            privateDns = privateDns(),
            proxy = attempt { context.getSystemService(ConnectivityManager::class.java).defaultProxy?.let { "${it.host}:${it.port}" } ?: "" },
            attestation = record, chain = chain, attestationError = error,
        )
    }

    private fun <T> attempt(block: () -> T): T? = try { block() } catch (_: Exception) { null }
    private fun globalFlag(key: String): Boolean? = attempt { Settings.Global.getInt(context.contentResolver, key) != 0 }

    private fun biometric(): String? = attempt {
        if (Build.VERSION.SDK_INT < 30) return@attempt null
        when (context.getSystemService(BiometricManager::class.java).canAuthenticate(BiometricManager.Authenticators.BIOMETRIC_STRONG)) {
            BiometricManager.BIOMETRIC_SUCCESS -> "enrolled"
            BiometricManager.BIOMETRIC_ERROR_NONE_ENROLLED -> "none_enrolled"
            BiometricManager.BIOMETRIC_ERROR_NO_HARDWARE -> "no_hardware"
            else -> null
        }
    }

    private fun userCertificates(): List<String>? = attempt {
        val store = KeyStore.getInstance("AndroidCAStore").apply { load(null) }
        store.aliases().toList().filter { it.startsWith("user:") }.map { alias ->
            (store.getCertificate(alias) as? X509Certificate)?.subjectX500Principal?.name?.let { name ->
                Regex("(?:^|,)CN=([^,]+)").find(name)?.groupValues?.get(1) ?: name
            }?.take(120) ?: alias
        }
    }

    private fun vpnState(): String? = attempt {
        if (NetworkMonitor.running) return@attempt "tessiv"
        val cm = context.getSystemService(ConnectivityManager::class.java)
        @Suppress("DEPRECATION")
        val vpn = cm.allNetworks.any { cm.getNetworkCapabilities(it)?.hasTransport(NetworkCapabilities.TRANSPORT_VPN) == true }
        if (vpn) "other" else "none"
    }

    private fun privateDns(): String? = attempt {
        if (Build.VERSION.SDK_INT < 28) return@attempt null
        val cm = context.getSystemService(ConnectivityManager::class.java)
        val properties = NetworkMonitor.underlyingNetwork(context)?.let { cm.getLinkProperties(it) } ?: return@attempt null
        properties.privateDnsServerName?.let { "strict:$it" } ?: if (properties.isPrivateDnsActive) "opportunistic" else "off"
    }

    /** Generates a throwaway hardware key with a fresh challenge, parses its attestation, then deletes it. Cached per boot. */
    private fun attestation(): Triple<AttestationRecord?, ChainResult?, String?> {
        val boot = attempt { Settings.Global.getInt(context.contentResolver, Settings.Global.BOOT_COUNT) } ?: -1
        val alias = "tessiv_attestation_probe"
        val challenge = ByteArray(32).also { SecureRandom().nextBytes(it) }
        val store = try { KeyStore.getInstance("AndroidKeyStore").apply { load(null) } } catch (_: Exception) { return Triple(null, null, "The Android keystore is unavailable.") }
        cached(boot)?.let { return it }
        return try {
            val spec = KeyGenParameterSpec.Builder(alias, KeyProperties.PURPOSE_SIGN).setDigests(KeyProperties.DIGEST_SHA256)
                .setAlgorithmParameterSpec(ECGenParameterSpec("secp256r1")).setAttestationChallenge(challenge).build()
            KeyPairGenerator.getInstance(KeyProperties.KEY_ALGORITHM_EC, "AndroidKeyStore").apply { initialize(spec) }.generateKeyPair()
            val chain = store.getCertificateChain(alias)?.map { it as X509Certificate } ?: return Triple(null, null, "The keystore returned no attestation certificates.")
            val extension = chain.first().getExtensionValue(Attestation.OID) ?: return Triple(null, null, "This device's keystore does not provide key attestation.")
            val record = Attestation.parseExtension(extension)
            if (!record.challenge.contentEquals(challenge)) return Triple(null, ChainResult(false, false, "The attestation did not echo Tessiv's challenge."), null)
            val result = Triple(record, Attestation.verifyChain(chain), null)
            db.setSetting("attestationCache", JSONObject().put("boot", boot).put("locked", record.rootOfTrust?.deviceLocked).put("state", record.rootOfTrust?.verifiedBootState)
                .put("level", record.securityLevel).put("os", record.osPatchLevel).put("signatures", result.second.signaturesValid).put("anchored", result.second.anchoredToGoogle).put("reason", result.second.reason).toString())
            result
        } catch (e: Exception) {
            Triple(null, null, "Key attestation failed on this device (${e.javaClass.simpleName}).")
        } finally {
            try { store.deleteEntry(alias) } catch (_: Exception) {}
        }
    }

    /** Boot state cannot change without a reboot, so one attestation per boot avoids repeated hardware key generation. */
    private fun cached(boot: Int): Triple<AttestationRecord?, ChainResult?, String?>? {
        if (boot < 0) return null
        val json = db.setting("attestationCache", "").takeIf { it.isNotEmpty() }?.let { attempt { JSONObject(it) } } ?: return null
        if (json.optInt("boot", -2) != boot || !json.has("signatures")) return null
        val trust = if (json.has("locked") && json.has("state")) RootOfTrust(json.getBoolean("locked"), json.getInt("state")) else null
        val record = AttestationRecord(0, json.optInt("level"), 0, ByteArray(0), trust, if (json.has("os")) json.getLong("os") else null, null, null)
        return Triple(record, ChainResult(json.getBoolean("signatures"), json.getBoolean("anchored"), json.optString("reason")), null)
    }

    companion object {
        private val ROOT_PATHS = listOf("/system/bin/su", "/system/xbin/su", "/sbin/su", "/system/sbin/su", "/vendor/bin/su", "/su/bin/su", "/data/local/xbin/su", "/data/local/bin/su", "/system/app/Superuser.apk")
    }
}
