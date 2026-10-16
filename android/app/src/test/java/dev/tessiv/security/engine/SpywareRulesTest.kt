package dev.tessiv.security.engine

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File
import java.security.KeyPairGenerator
import java.security.Signature
import java.security.spec.ECGenParameterSpec
import java.util.Base64

class SpywareRulesTest {
    companion object {
        private val bundled by lazy {
            IndicatorPack.load(File("android/app/src/main/assets/indicators/pack.json").readBytes(),
                File("android/app/src/main/assets/indicators/pack.sig").readText())
        }
        private const val WA_OLD = "3987d043d10aefaf5a8710b3671418fe57e0e19b653c9df82558feb5ffce5d44"
        private const val WA_NEW = "fb920d381bee1b2093f27dc8f13d994da629dc91887d0529b35c9a2dc4f4a6c2"
        private const val PLATFORM = "c8a2e9bccf597c2fb6dc66bee293fc13f2fc47ec77bc6b2b0d52c11f51192ab8"

        fun app(pkg: String = "com.example.app", label: String = "Example", system: Boolean = false, installer: String? = null,
                sha256: List<String> = listOf("a".repeat(64)), sha1: List<String> = listOf("b".repeat(40)), launcher: Boolean = true,
                accessibility: Boolean = false, admin: Boolean = false, notifications: Boolean = false, requested: Set<String> = emptySet()) =
            AppFacts(pkg, label, system, installer, sha256, sha1, launcher, accessibility, admin, notifications, requested)

        fun ids(app: AppFacts) = SpywareRules.evaluate(app, bundled, setOf(PLATFORM)).map { it.id }
    }

    @Test fun bundledPackVerifiesAgainstThePinnedKey() {
        val summary = bundled.summary()
        assertTrue(summary.getInt("stalkerware") > 100)
        assertTrue(summary.getInt("certificates") > 500)
        assertTrue(summary.getInt("domains") > 500)
        assertTrue(summary.getInt("officialApps") >= 7)
        assertTrue(summary.getInt("advanced") >= 10)
        // Advanced-spyware infrastructure is refused too (Predator, listed by MVT).
        assertEquals("mercenary", bundled.byDomain("02s.co")?.type)
        assertNull(bundled.byDomain("google.com"))
        assertEquals("TheTruthSpy", bundled.byPackage("com.thetruth")?.name)
        assertEquals("TheTruthSpy", bundled.byCertificate("31A6ECECD97CF39BC4126B8745CD94A7C30BF81C")?.name)
        // Subdomains of a listed domain match; parents and unrelated sites do not.
        assertEquals("TheTruthSpy", bundled.byDomain("app.copy9.com")?.name)
        assertNull(bundled.byDomain("com"))
        assertNull(bundled.byDomain("example.com"))
    }

    @Test fun tamperedOrWronglySignedPacksAreRejected() {
        val pack = File("android/app/src/main/assets/indicators/pack.json").readBytes()
        val signature = File("android/app/src/main/assets/indicators/pack.sig").readText()
        val tampered = pack.copyOf().also { it[it.size / 2] = (it[it.size / 2] + 1).toByte() }
        assertFalse(IndicatorPack.verify(tampered, signature))
        assertFalse(IndicatorPack.verify(pack, "not-base64!"))
        // A pack correctly signed by some other key is still refused.
        val other = KeyPairGenerator.getInstance("EC").apply { initialize(ECGenParameterSpec("secp256r1")) }.generateKeyPair()
        val foreign = Base64.getEncoder().encodeToString(Signature.getInstance("SHA256withECDSA").run { initSign(other.private); update(pack); sign() })
        assertFalse(IndicatorPack.verify(pack, foreign))
        assertTrue(IndicatorPack.verify(pack, foreign, Base64.getEncoder().encodeToString(other.public.encoded)))
        assertTrue(runCatching { IndicatorPack.load(tampered, signature) }.isFailure)
    }

    @Test fun knownStalkerwareIsFlaggedByKeyOrPackage() {
        val byKey = SpywareRules.evaluate(app(sha1 = listOf("31a6ececd97cf39bc4126b8745cd94a7c30bf81c")), bundled, emptySet()).single()
        assertEquals("stalkerware_certificate", byKey.id); assertEquals("danger", byKey.severity)
        assertTrue(byKey.recommendation.contains("alert the person"))
        assertEquals(listOf("stalkerware_package"), ids(app(pkg = "com.thetruth", launcher = true)))
        val watchware = bundled.families.first { !it.stalkerware && it.packages.isNotEmpty() }
        assertEquals(listOf("monitoring_app"), ids(app(pkg = watchware.packages.first())))
    }

    @Test fun officialAppsIncludingRotatedKeysAreRecognised() {
        // Either key in WhatsApp's rotation history is genuine.
        assertTrue(ids(app(pkg = "com.whatsapp", label = "WhatsApp", installer = "com.android.vending", sha256 = listOf(WA_OLD, WA_NEW))).isEmpty())
        assertTrue(ids(app(pkg = "com.whatsapp", label = "WhatsApp", sha256 = listOf(WA_OLD))).isEmpty())
        assertEquals(listOf("repackaged"), ids(app(pkg = "com.whatsapp", label = "WhatsApp")))
        assertEquals(listOf("impostor_name"), ids(app(pkg = "com.free.wa", label = "Whats App")))
        // The same name from Google Play, or a different name, is not an impostor.
        assertTrue(ids(app(pkg = "com.free.wa", label = "WhatsApp", installer = "com.android.vending")).isEmpty())
        assertTrue(ids(app(pkg = "com.chat.plus", label = "WhatsApp Plus Tools")).isEmpty())
    }

    @Test fun hiddenMonitoringHeuristicsRespectInstallSource() {
        assertEquals(listOf("hidden_monitoring"), ids(app(launcher = false, accessibility = true)))
        assertEquals(listOf("no_icon_access"), ids(app(launcher = false, notifications = true, installer = "com.android.vending")))
        val persistent = setOf("android.permission.RECEIVE_BOOT_COMPLETED", "android.permission.FOREGROUND_SERVICE")
        assertEquals(listOf("hidden_persistent"), ids(app(launcher = false, requested = persistent)))
        assertTrue(ids(app(launcher = true, requested = persistent)).isEmpty())
        assertTrue(ids(app(launcher = false, requested = persistent, installer = "com.android.vending")).isEmpty())
        // System apps are never judged by these heuristics.
        assertTrue(ids(app(launcher = false, accessibility = true, system = true)).isEmpty())
    }

    @Test fun systemLookingNamesNeedAnUnofficialInstallAndKey() {
        assertEquals(listOf("system_disguise"), ids(app(pkg = "com.android.system.update", label = "System Update")))
        assertEquals(listOf("system_disguise"), ids(app(pkg = "com.example.helper", label = "Sync Service")))
        assertTrue(ids(app(pkg = "com.android.system.update", label = "System Update", sha256 = listOf(PLATFORM))).isEmpty())
        assertTrue(ids(app(pkg = "com.android.system.update", label = "System Update", installer = "com.android.vending")).isEmpty())
        // "Systematic" or "updates" inside a longer word are not system words.
        assertTrue(ids(app(pkg = "com.systematic.notes", label = "Notes")).isEmpty())
    }

    @Test fun publicAndroidKeysAndSystemAppsAreNeverIndicators() {
        // AOSP testkey and platform key: public, so a match proves nothing (a real false positive on a test phone).
        for (key in listOf("61ed377e85d386a8dfee6b864bd85b0bfaa5af81", "27196e386b875e76adf700e7ea84e4c6eee33dfa")) assertNull(bundled.byCertificate(key))
        assertTrue(ids(app(pkg = "com.thetruth", system = true, sha1 = listOf("31a6ececd97cf39bc4126b8745cd94a7c30bf81c"))).isEmpty())
    }

    @Test fun noPackStillRunsHeuristicsOnly() {
        val findings = SpywareRules.evaluate(app(pkg = "com.thetruth", launcher = false, accessibility = true), null, emptySet())
        assertEquals(listOf("hidden_monitoring"), findings.map { it.id })
        assertNotNull(SpywareRules.ids)
    }
}
