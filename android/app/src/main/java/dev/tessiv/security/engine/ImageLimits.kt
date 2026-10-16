package dev.tessiv.security.engine

/** Bounds for images the user picks for scam review, so hostile or huge files cannot exhaust memory or time. */
object ImageLimits {
    const val MAX_BYTES = 30L * 1024 * 1024
    const val MAX_PIXELS = 120_000_000L
    const val OCR_MAX_SIDE = 2400
    const val QR_MAX_SIDE = 1600
    const val MAX_CODES = 5
    const val MAX_CODE_CHARS = 2000

    /** Why an image is refused, or null when it may be decoded. Sizes come from the file and its header, before decoding. */
    fun refusal(bytes: Long?, width: Int, height: Int): String? = when {
        bytes != null && bytes > MAX_BYTES -> "The image is larger than 30 MB."
        width <= 0 || height <= 0 -> "Tessiv couldn't read this file as an image."
        width.toLong() * height > MAX_PIXELS -> "The image has too many pixels to read safely."
        else -> null
    }

    /** Power-of-two decode step so the longer side is at most [maxSide], as Android's inSampleSize expects. */
    fun sampleSize(width: Int, height: Int, maxSide: Int): Int {
        var sample = 1
        while (maxOf(width, height) / sample > maxSide) sample *= 2
        return sample
    }
}
