package dev.tessiv.security.scam

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import dev.tessiv.security.engine.PublicSuffixList
import dev.tessiv.security.engine.ScamRules
import org.json.JSONObject

/** Android glue for the scam checker: loads the bundled suffix list once and reads text shared to Tessiv. */
object ScamCheck {
    @Volatile private var rules: ScamRules? = null

    fun rules(context: Context): ScamRules = rules ?: synchronized(this) {
        rules ?: ScamRules(PublicSuffixList(context.applicationContext.assets.open("public_suffix_list.dat").bufferedReader().use { it.readText() })).also { rules = it }
    }

    /**
     * Text from the share sheet (ACTION_SEND) or the text-selection menu (ACTION_PROCESS_TEXT), or null for any other
     * launch. Messages are untrusted input: only plain text is read, and it is capped before it reaches JavaScript.
     */
    fun sharedText(intent: Intent?): JSONObject? {
        if (intent == null || intent.flags and Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY != 0) return null
        if (sharedImage(intent) != null) return JSONObject().put("kind", "image").put("source", "share")
        val (text, source) = when (intent.action) {
            Intent.ACTION_SEND -> {
                if (intent.type?.startsWith("text/") != true) return null
                val subject = intent.getStringExtra(Intent.EXTRA_SUBJECT)?.takeIf { it.isNotBlank() }
                val body = intent.getCharSequenceExtra(Intent.EXTRA_TEXT)?.toString() ?: return null
                (if (subject != null && !body.contains(subject)) "$subject\n$body" else body) to "share"
            }
            Intent.ACTION_PROCESS_TEXT -> (intent.getCharSequenceExtra(Intent.EXTRA_PROCESS_TEXT)?.toString() ?: return null) to "selection"
            else -> return null
        }
        if (text.isBlank()) return null
        return JSONObject().put("kind", "text").put("text", text.take(ScamRules.MAX_CHARS)).put("truncated", text.length > ScamRules.MAX_CHARS).put("source", source)
    }

    /** Reads text and QR codes from an image, never letting a decoding failure escape as a crash. */
    fun readImage(context: Context, uri: Uri): JSONObject = try { ImageReview.read(context, uri) } catch (_: OutOfMemoryError) {
        JSONObject().put("result", "refused").put("message", "The image is too large to read on this phone.")
    } catch (_: SecurityException) {
        JSONObject().put("result", "refused").put("message", "Tessiv was not given access to this image.")
    } catch (_: Exception) {
        JSONObject().put("result", "refused").put("message", "Tessiv couldn't read this file as an image.")
    }

    /** A single screenshot or photo shared to Tessiv; it is only read when the user's checker asks for it. */
    fun sharedImage(intent: Intent?): Uri? {
        if (intent?.action != Intent.ACTION_SEND || intent.type?.startsWith("image/") != true) return null
        @Suppress("DEPRECATION")
        return if (Build.VERSION.SDK_INT >= 33) intent.getParcelableExtra(Intent.EXTRA_STREAM, Uri::class.java) else intent.getParcelableExtra(Intent.EXTRA_STREAM)
    }
}
