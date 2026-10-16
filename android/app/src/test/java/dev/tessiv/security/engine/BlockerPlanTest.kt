package dev.tessiv.security.engine

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class BlockerPlanTest {
    private val self = "dev.tessiv.security"

    @Test fun parsesAndValidatesSelections() {
        assertEquals(listOf("com.a.b", "org.example"), BlockerPlan.parse(" org.example,com.a.b,,com.a.b, bad name ,1.bad"))
        assertTrue(BlockerPlan.parse("").isEmpty())
        assertTrue(BlockerPlan.valid(""))
        assertTrue(BlockerPlan.valid("com.a.b,org.example"))
        assertFalse(BlockerPlan.valid("com.a.b,;rm"))
        assertFalse(BlockerPlan.valid("x".repeat(40_001)))
    }

    /** An empty allowed-application list would route every app into the tunnel, so these selections must never start. */
    @Test fun emptyResultsAreRejected() {
        val none = BlockerPlan.plan(emptyList(), self) { true }
        assertNotNull(none.error); assertTrue(none.packages.isEmpty())
        val selfOnly = BlockerPlan.plan(listOf(self), self) { true }
        assertNotNull(selfOnly.error); assertTrue(selfOnly.packages.isEmpty()); assertEquals(listOf(self), selfOnly.skipped)
        val uninstalled = BlockerPlan.plan(listOf("com.gone.app"), self) { false }
        assertNotNull(uninstalled.error); assertTrue(uninstalled.packages.isEmpty())
        val mixed = BlockerPlan.plan(listOf("com.gone.app", "com.kept.app", self), self) { it == "com.kept.app" }
        assertNull(mixed.error); assertEquals(listOf("com.kept.app"), mixed.packages)
        assertEquals(setOf("com.gone.app", self), mixed.skipped.toSet())
    }

    @Test fun countsConnectionStartsOnly() {
        val src = byteArrayOf(10, 0, 0, 2); val dst = byteArrayOf(93.toByte(), 184.toByte(), 216.toByte(), 34)
        val udp = IpPackets.buildUdp(4, src, dst, 40000, 443, ByteArray(20))
        val quic = BlockerPlan.attempt(udp)!!
        assertEquals("udp", quic.protocol); assertEquals(443, quic.destinationPort); assertEquals(40000, quic.sourcePort)
        val syn = tcp(src, dst, flags = 0x02)
        assertEquals("tcp", BlockerPlan.attempt(syn)!!.protocol)
        // A SYN-ACK or plain ACK is not a new outgoing connection.
        assertNull(BlockerPlan.attempt(tcp(src, dst, flags = 0x12)))
        assertNull(BlockerPlan.attempt(tcp(src, dst, flags = 0x10)))
        assertNull(BlockerPlan.attempt(byteArrayOf(0x45, 0, 0)))
        val v6src = ByteArray(16).also { it[0] = 0xfd.toByte(); it[15] = 2 }; val v6dst = ByteArray(16).also { it[0] = 0x20; it[1] = 0x01; it[15] = 1 }
        assertEquals(6, BlockerPlan.attempt(IpPackets.buildUdp(6, v6src, v6dst, 5353, 53, ByteArray(12)))!!.version)
    }

    /** Minimal IPv4 TCP segment with the given flags; checksums are not needed for parsing. */
    private fun tcp(src: ByteArray, dst: ByteArray, flags: Int): ByteArray {
        val p = ByteArray(40)
        p[0] = 0x45; p[2] = 0; p[3] = 40; p[8] = 64; p[9] = 6
        System.arraycopy(src, 0, p, 12, 4); System.arraycopy(dst, 0, p, 16, 4)
        p[20] = (40001 shr 8).toByte(); p[21] = 40001.toByte(); p[22] = 1; p[23] = 0xbb.toByte()
        p[32] = 0x50; p[33] = flags.toByte()
        return p
    }
}

class ImageLimitsTest {
    @Test fun refusesOversizedOrUnreadableImages() {
        assertNull(ImageLimits.refusal(2_000_000, 1080, 2400))
        assertNull(ImageLimits.refusal(null, 4000, 3000))
        assertNotNull(ImageLimits.refusal(31L * 1024 * 1024, 100, 100))
        assertNotNull(ImageLimits.refusal(1000, 0, 100))
        assertNotNull(ImageLimits.refusal(1000, -1, -1))
        // A small file can still declare a huge canvas (a decompression bomb).
        assertNotNull(ImageLimits.refusal(50_000, 20_000, 20_000))
    }

    @Test fun decodeStepKeepsLongerSideWithinLimit() {
        assertEquals(1, ImageLimits.sampleSize(1080, 2400, 2400))
        assertEquals(2, ImageLimits.sampleSize(1440, 3200, 2400))
        assertEquals(4, ImageLimits.sampleSize(8000, 6000, 2400))
        for ((w, h) in listOf(1 to 1, 4000 to 3000, 12000 to 9000, 2401 to 10)) {
            val s = ImageLimits.sampleSize(w, h, 2400)
            assertTrue(maxOf(w, h) / s <= 2400)
            assertTrue(s == 1 || maxOf(w, h) / (s / 2) > 2400)
        }
    }
}

class OcrMergeTest {
    @Test fun keepsTheMoreConfidentReadingOfEachLine() {
        val english = listOf(
            OcrLine("DHL: Your parcel could not be delivered.", 91f, 100, 160, 900, 200),
            OcrLine("dhl-redelivery.top/pay", 88f, 100, 270, 500, 310),
            OcrLine("Ce! LUI JIAY", 31f, 190, 860, 980, 905),
        )
        val arabic = listOf(
            OcrLine("DHL: Yuur parcel", 40f, 100, 160, 900, 200),
            OcrLine("عميلنا العزيز، تم إيقاف بطاقتك.", 86f, 192, 858, 975, 906),
            OcrLine("بياناتك فوراً", 84f, 780, 915, 975, 960),
        )
        assertEquals("DHL: Your parcel could not be delivered.\ndhl-redelivery.top/pay\nعميلنا العزيز، تم إيقاف بطاقتك.\nبياناتك فوراً",
            OcrMerge.merge(listOf(english, arabic)))
    }

    @Test fun dropsBlankAndLowConfidenceNoise() {
        assertEquals("", OcrMerge.merge(listOf(listOf(OcrLine("[=] 3 [=]", 12f, 0, 0, 50, 20), OcrLine("  ", 90f, 0, 30, 50, 50)))))
        assertEquals("", OcrMerge.merge(emptyList()))
        // Lines side by side on the same row are both kept.
        assertEquals("left\nright", OcrMerge.merge(listOf(listOf(OcrLine("right", 80f, 600, 0, 900, 30), OcrLine("left", 80f, 0, 0, 300, 30)))))
    }
}
