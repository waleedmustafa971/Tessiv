package dev.tessiv.security.ai

import java.io.File
import java.io.FileOutputStream
import java.io.IOException
import java.io.InputStream
import java.net.HttpURLConnection
import java.net.URL
import java.security.MessageDigest

/** Model files inside Tessiv's private storage. A download only becomes the model after it is complete and verified. */
class ModelFiles(private val root: File, val spec: ModelSpec) {
    val model get() = File(root, spec.fileName)
    val partial get() = File(root, spec.fileName + ".part")
    fun installed() = model.isFile && model.length() > 0
    fun resumeOffset() = if (partial.isFile) partial.length() else 0L
    fun usage() = (root.listFiles()?.sumOf { it.length() } ?: 0L)

    /** Verifies the finished partial file and atomically moves it into place. Returns its SHA-256. */
    fun finish(expectedBytes: Long?, expectedSha256: String? = null): String {
        val part = partial
        if (!part.isFile) throw IOException("No downloaded file to verify.")
        if (expectedBytes != null && part.length() != expectedBytes) throw IOException("Downloaded size ${part.length()} does not match the expected $expectedBytes bytes.")
        if (part.length() < MIN_MODEL_BYTES) throw IOException("The file is too small to be a language model.")
        val hash = sha256(part)
        // A wrong hash means a corrupted or substituted file; it is deleted rather than kept for resuming.
        if (expectedSha256 != null && !hash.equals(expectedSha256, ignoreCase = true)) { part.delete(); throw IOException("The downloaded file does not match the published SHA-256 and was discarded.") }
        if (model.exists() && !model.delete()) throw IOException("Could not replace the previous model.")
        if (!part.renameTo(model)) throw IOException("Could not move the model into place.")
        return hash
    }

    /** Copies a user-selected file into private storage as the partial file, then verifies it like a download. */
    fun import(input: InputStream, maxBytes: Long = MAX_MODEL_BYTES): String {
        root.mkdirs(); partial.delete()
        FileOutputStream(partial).use { out ->
            val buffer = ByteArray(1 shl 16); var total = 0L
            while (true) {
                val n = input.read(buffer); if (n < 0) break
                total += n; if (total > maxBytes) { out.close(); partial.delete(); throw IOException("The file is larger than any supported model.") }
                out.write(buffer, 0, n)
            }
        }
        return finish(null)
    }

    /** Removes the model and any partial download. */
    fun delete(): Boolean { val a = !model.exists() || model.delete(); val b = !partial.exists() || partial.delete(); return a && b }

    companion object {
        const val MIN_MODEL_BYTES = 50L * 1024 * 1024
        const val MAX_MODEL_BYTES = 4L * 1024 * 1024 * 1024
        fun sha256(file: File): String {
            val digest = MessageDigest.getInstance("SHA-256")
            file.inputStream().buffered().use { s -> val b = ByteArray(1 shl 16); while (true) { val n = s.read(b); if (n < 0) break; digest.update(b, 0, n) } }
            return digest.digest().joinToString("") { "%02x".format(it.toInt() and 255) }
        }
    }
}

/**
 * Resumable HTTPS download. Redirects are followed manually so the user's token is sent only to the original
 * Hugging Face host and never to the storage host a redirect points at.
 */
class ModelDownloader(private val files: ModelFiles, private val allowInsecureForTests: Boolean = false) {
    @Volatile var cancelled = false

    fun interface Progress { fun update(downloaded: Long, total: Long) }

    fun download(token: String?, progress: Progress) {
        files.partial.parentFile?.mkdirs()
        var url = URL(files.spec.url)
        val authHost = url.host to url.port
        var redirects = 0
        while (true) {
            if (url.protocol != "https" && !allowInsecureForTests) throw IOException("Refusing a non-HTTPS download location.")
            val offset = files.resumeOffset()
            val connection = (url.openConnection() as HttpURLConnection).apply {
                instanceFollowRedirects = false; connectTimeout = 20_000; readTimeout = 30_000
                setRequestProperty("User-Agent", "Tessiv/0.1 (Android; on-device model download)")
                if (!token.isNullOrBlank() && (url.host to url.port) == authHost) setRequestProperty("Authorization", "Bearer ${token.trim()}")
                if (offset > 0) setRequestProperty("Range", "bytes=$offset-")
            }
            try {
                val code = connection.responseCode
                if (code in 300..399) {
                    val location = connection.getHeaderField("Location") ?: throw IOException("Redirect without a location.")
                    if (++redirects > 5) throw IOException("Too many redirects.")
                    url = URL(url, location); continue
                }
                when (code) {
                    401, 403 -> throw IOException("Access denied ($code). Sign in to Hugging Face, accept the Gemma terms for this model, and use a valid read token.")
                    404 -> throw IOException("The model file was not found at its published location.")
                    416 -> { if (offset >= files.spec.expectedBytes) return; files.partial.delete(); continue }
                }
                if (code != 200 && code != 206) throw IOException("Download failed with HTTP $code.")
                val append = code == 206 && offset > 0
                if (!append) files.partial.delete()
                val total = if (append) offset + connection.contentLengthLong.coerceAtLeast(0) else connection.contentLengthLong
                connection.inputStream.use { input ->
                    FileOutputStream(files.partial, append).use { out ->
                        val buffer = ByteArray(1 shl 16); var done = if (append) offset else 0L; var lastReport = 0L
                        while (true) {
                            if (cancelled) throw IOException("Download cancelled.")
                            val n = input.read(buffer); if (n < 0) break
                            out.write(buffer, 0, n); done += n
                            if (done - lastReport > 1_000_000) { progress.update(done, total); lastReport = done }
                        }
                        progress.update(done, total)
                    }
                }
                return
            } finally { connection.disconnect() }
        }
    }
}
