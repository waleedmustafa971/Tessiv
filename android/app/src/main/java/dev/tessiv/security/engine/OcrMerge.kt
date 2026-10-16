package dev.tessiv.security.engine

data class OcrLine(val text: String, val confidence: Float, val left: Int, val top: Int, val right: Int, val bottom: Int)

/**
 * Combines separate English and Arabic OCR passes. A combined eng+ara model drops whole lines of mixed-direction
 * screenshots, so each language reads the page on its own and, for each line position, the more confident reading wins.
 */
object OcrMerge {
    const val MIN_CONFIDENCE = 25f

    fun merge(passes: List<List<OcrLine>>): String {
        val candidates = passes.flatten().filter { it.text.isNotBlank() && it.confidence >= MIN_CONFIDENCE && it.bottom > it.top && it.right > it.left }
            .sortedByDescending { it.confidence }
        val kept = mutableListOf<OcrLine>()
        for (line in candidates) if (kept.none { overlaps(it, line) }) kept += line
        return kept.sortedWith(compareBy({ it.top }, { it.left })).joinToString("\n") { it.text.trim() }
    }

    /** Two readings of the same line: most of the shorter one's height is shared, and they overlap horizontally. */
    fun overlaps(a: OcrLine, b: OcrLine): Boolean {
        val vertical = minOf(a.bottom, b.bottom) - maxOf(a.top, b.top)
        val horizontal = minOf(a.right, b.right) - maxOf(a.left, b.left)
        return horizontal > 0 && vertical > 0.5 * minOf(a.bottom - a.top, b.bottom - b.top)
    }
}
