package dev.tessiv.security.scam

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.net.Uri
import android.os.SystemClock
import android.provider.OpenableColumns
import com.google.zxing.BarcodeFormat
import com.google.zxing.BinaryBitmap
import com.google.zxing.DecodeHintType
import com.google.zxing.MultiFormatReader
import com.google.zxing.NotFoundException
import com.google.zxing.RGBLuminanceSource
import com.google.zxing.Result
import com.google.zxing.common.HybridBinarizer
import com.google.zxing.multi.qrcode.QRCodeMultiReader
import com.googlecode.tesseract.android.TessBaseAPI
import dev.tessiv.security.engine.ImageLimits
import dev.tessiv.security.engine.OcrLine
import dev.tessiv.security.engine.OcrMerge
import org.json.JSONArray
import org.json.JSONObject
import java.io.File

/**
 * Reads a screenshot or photo the user picked: QR codes with ZXing and text with Tesseract (English and Arabic).
 * Everything runs on the phone with models bundled in the app; nothing is downloaded, uploaded, opened or kept.
 */
object ImageReview {
    private const val LANGUAGES = "eng+ara"

    fun read(context: Context, uri: Uri): JSONObject {
        val resolver = context.contentResolver
        val bytes = try { resolver.query(uri, arrayOf(OpenableColumns.SIZE), null, null, null)?.use { if (it.moveToFirst() && !it.isNull(0)) it.getLong(0) else null } } catch (_: Exception) { null }
        val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        resolver.openInputStream(uri)?.use { BitmapFactory.decodeStream(it, null, bounds) }
        ImageLimits.refusal(bytes, bounds.outWidth, bounds.outHeight)?.let { return JSONObject().put("result", "refused").put("message", it) }

        val bitmap = decode(context, uri, bounds.outWidth, bounds.outHeight, ImageLimits.OCR_MAX_SIDE)
            ?: return JSONObject().put("result", "refused").put("message", "Tessiv couldn't read this file as an image.")
        try {
            val codes = qr(bitmap)
            val started = SystemClock.elapsedRealtime()
            val (text, ocrError) = try { ocr(context, bitmap) to null } catch (e: Throwable) { "" to "Text could not be read from this image." }
            return JSONObject().put("result", "read").put("width", bounds.outWidth).put("height", bounds.outHeight)
                .put("codes", JSONArray(codes.map { JSONObject().put("text", it.text.take(ImageLimits.MAX_CODE_CHARS)).put("format", it.barcodeFormat.name) }))
                .put("text", text.take(dev.tessiv.security.engine.ScamRules.MAX_CHARS)).put("ocrMillis", SystemClock.elapsedRealtime() - started)
                .put("ocrError", ocrError ?: JSONObject.NULL)
        } finally {
            bitmap.recycle()
        }
    }

    private fun decode(context: Context, uri: Uri, width: Int, height: Int, maxSide: Int): Bitmap? {
        val options = BitmapFactory.Options().apply { inSampleSize = ImageLimits.sampleSize(width, height, maxSide); inPreferredConfig = Bitmap.Config.ARGB_8888 }
        return try { context.contentResolver.openInputStream(uri)?.use { BitmapFactory.decodeStream(it, null, options) } } catch (_: OutOfMemoryError) { null } catch (_: Exception) { null }
    }

    /** All QR codes in the image, trying a smaller copy too because large photos often decode better downscaled. */
    private fun qr(bitmap: Bitmap): List<Result> {
        val hints = mapOf(DecodeHintType.TRY_HARDER to true, DecodeHintType.POSSIBLE_FORMATS to listOf(BarcodeFormat.QR_CODE))
        val candidates = mutableListOf(bitmap)
        val scale = ImageLimits.QR_MAX_SIDE.toFloat() / maxOf(bitmap.width, bitmap.height)
        if (scale < 1f) candidates += Bitmap.createScaledBitmap(bitmap, (bitmap.width * scale).toInt().coerceAtLeast(1), (bitmap.height * scale).toInt().coerceAtLeast(1), true)
        try {
            for (candidate in candidates) {
                val pixels = IntArray(candidate.width * candidate.height)
                candidate.getPixels(pixels, 0, candidate.width, 0, 0, candidate.width, candidate.height)
                val binary = BinaryBitmap(HybridBinarizer(RGBLuminanceSource(candidate.width, candidate.height, pixels)))
                val found = try { QRCodeMultiReader().decodeMultiple(binary, hints).toList() } catch (_: NotFoundException) { emptyList() } catch (_: Exception) { emptyList() }
                    .ifEmpty { try { listOf(MultiFormatReader().decode(binary, hints)) } catch (_: Exception) { emptyList() } }
                if (found.isNotEmpty()) return found.distinctBy { it.text }.take(ImageLimits.MAX_CODES)
            }
            return emptyList()
        } finally {
            candidates.drop(1).forEach { it.recycle() }
        }
    }

    /** One pass per language, merged line by line; see [OcrMerge] for why a combined model is not used. */
    private fun ocr(context: Context, bitmap: Bitmap): String {
        val path = dataPath(context)
        val passes = LANGUAGES.split('+').map { language -> lines(path, language, bitmap) }
        return OcrMerge.merge(passes)
    }

    private fun lines(path: String, language: String, bitmap: Bitmap): List<OcrLine> {
        val api = TessBaseAPI()
        try {
            if (!api.init(path, language)) throw IllegalStateException("OCR unavailable")
            // Sparse-text layout finds every line on chat screenshots; the default single-block layout skipped whole lines on the test phone.
            api.setPageSegMode(TessBaseAPI.PageSegMode.PSM_SPARSE_TEXT)
            api.setImage(bitmap)
            api.getUTF8Text()
            val out = mutableListOf<OcrLine>()
            val it = api.resultIterator ?: return out
            try {
                it.begin()
                val level = TessBaseAPI.PageIteratorLevel.RIL_TEXTLINE
                do {
                    val text = it.getUTF8Text(level) ?: continue
                    val box = it.getBoundingRect(level)
                    out += OcrLine(text, it.confidence(level), box.left, box.top, box.right, box.bottom)
                } while (it.next(level) && out.size < 400)
            } finally {
                it.delete()
            }
            return out
        } finally {
            api.recycle()
        }
    }

    /** Tesseract reads models from files, so the bundled ones are copied once into Tessiv's private storage. */
    @Synchronized private fun dataPath(context: Context): String {
        val root = File(context.noBackupFilesDir, "ocr")
        val dir = File(root, "tessdata").apply { mkdirs() }
        for (language in LANGUAGES.split('+')) {
            val name = "$language.traineddata"
            val target = File(dir, name)
            val size = context.assets.openFd("tessdata/$name").use { it.length }
            if (target.length() == size) continue
            val temp = File(dir, "$name.tmp")
            context.assets.open("tessdata/$name").use { input -> temp.outputStream().use { input.copyTo(it) } }
            if (!temp.renameTo(target)) { target.delete(); temp.renameTo(target) }
        }
        return root.absolutePath
    }
}
