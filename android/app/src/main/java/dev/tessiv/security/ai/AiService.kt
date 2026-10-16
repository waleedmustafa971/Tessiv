package dev.tessiv.security.ai

import android.app.ActivityManager
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder
import android.os.StatFs
import android.os.SystemClock
import androidx.core.app.NotificationCompat
import com.google.ai.edge.litertlm.Backend
import com.google.ai.edge.litertlm.Content
import com.google.ai.edge.litertlm.Contents
import com.google.ai.edge.litertlm.Conversation
import com.google.ai.edge.litertlm.ConversationConfig
import com.google.ai.edge.litertlm.Engine
import com.google.ai.edge.litertlm.EngineConfig
import com.google.ai.edge.litertlm.Message
import com.google.ai.edge.litertlm.MessageCallback
import com.google.ai.edge.litertlm.SamplerConfig
import com.google.ai.edge.litertlm.ThinkingConfig
import android.util.Log
import dev.tessiv.security.MainActivity
import dev.tessiv.security.R
import dev.tessiv.security.data.SecurityDatabase
import org.json.JSONObject
import java.io.File
import java.io.InputStream
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors
import java.util.concurrent.ScheduledFuture
import java.util.concurrent.TimeUnit

/**
 * On-device inference with LiteRT-LM. Lazily loads the model on first use, runs every request on one background
 * thread, streams chunks to the UI, and unloads after the configured idle time. Nothing here uses the network
 * except the explicit, user-started model download.
 */
object AiService {
    private val worker = Executors.newSingleThreadExecutor { Thread(it, "tessiv-ai") }
    private val timer = Executors.newSingleThreadScheduledExecutor()
    @Volatile private var engine: Engine? = null
    @Volatile private var conversation: Conversation? = null
    @Volatile private var activeRequest: String? = null
    @Volatile private var cancelled: String? = null
    @Volatile var state = EngineState.UNLOADED; private set
    @Volatile private var error: String? = null
    @Volatile private var loadMillis = 0L
    /** "gpu" or "cpu" once loaded. */
    @Volatile private var backendName: String? = null
    @Volatile private var idle: ScheduledFuture<*>? = null
    @Volatile private var knowledge: KnowledgeBase? = null
    @Volatile var download: ModelDownloader? = null
    @Volatile private var downloadProgress = 0L to 0L
    @Volatile private var downloadError: String? = null
    /** Set by the React module; receives streamed events. */
    @Volatile var listener: ((JSONObject) -> Unit)? = null

    private fun totalRam(context: Context) = ActivityManager.MemoryInfo().also { context.getSystemService(ActivityManager::class.java).getMemoryInfo(it) }.totalMem
    /** The user's chosen model, or the largest one this phone can run. */
    fun spec(context: Context) = ModelCatalog.byId(db(context).setting("aiModelId", "")) ?: ModelCatalog.recommended(totalRam(context))
    fun files(context: Context, spec: ModelSpec = spec(context)) = ModelFiles(File(context.filesDir, "ai/models"), spec)
    private fun db(context: Context) = SecurityDatabase.get(context)
    fun enabled(context: Context) = db(context).setting("aiEnabled", "false") == "true"

    fun capability(context: Context): Capability {
        val info = ActivityManager.MemoryInfo().also { context.getSystemService(ActivityManager::class.java).getMemoryInfo(it) }
        return AiCapability.evaluate(info.totalMem, Build.SUPPORTED_ABIS.toList(), Build.VERSION.SDK_INT, runtimeLoadable = true, spec = spec(context))
    }

    fun status(context: Context): JSONObject {
        val files = files(context); val spec = files.spec
        val meta = try { JSONObject(db(context).setting("aiModel", "{}")) } catch (_: Exception) { JSONObject() }
        val capability = capability(context)
        val info = ActivityManager.MemoryInfo().also { context.getSystemService(ActivityManager::class.java).getMemoryInfo(it) }
        val downloading = download != null
        return JSONObject()
            .put("enabled", enabled(context))
            .put("availability", AiAvailability.describe(enabled(context), capability, files.installed(), downloading, state, error))
            .put("capability", JSONObject().put("supported", capability.supported).put("reasons", org.json.JSONArray(capability.reasons)))
            .put("model", JSONObject().put("id", spec.id)
                // An imported file that isn't the published size is not presented as Gemma.
                .put("name", if (files.installed() && meta.optString("source") == "imported" && files.model.length() != spec.expectedBytes) "Imported model" else spec.name)
                .put("version", if (files.installed() && meta.optString("source") == "imported" && files.model.length() != spec.expectedBytes) "Not the published ${spec.name} file; answers may differ" else spec.version).put("license", spec.license).put("repository", spec.repository)
                .put("installed", files.installed()).put("bytes", if (files.installed()) files.model.length() else 0).put("expectedBytes", spec.expectedBytes)
                .put("sha256", meta.optString("sha256").ifEmpty { null } ?: JSONObject.NULL).put("installedAt", meta.optLong("installedAt").takeIf { it > 0 } ?: JSONObject.NULL)
                .put("source", meta.optString("source").ifEmpty { null } ?: JSONObject.NULL))
            .put("storageBytes", files.usage())
            .put("engine", JSONObject().put("state", state.name.lowercase()).put("loadMillis", loadMillis).put("error", error ?: JSONObject.NULL)
                .put("backend", backendName ?: JSONObject.NULL).put("gpu", GpuProbe.state(db(context)))
                .put("deviceRamTotal", info.totalMem).put("deviceRamAvailable", info.availMem))
            .put("download", JSONObject().put("active", downloading).put("downloaded", if (downloading) downloadProgress.first else files.resumeOffset())
                .put("total", if (downloading) downloadProgress.second else spec.expectedBytes).put("error", downloadError ?: JSONObject.NULL))
            .put("idleMinutes", db(context).setting("aiIdleMinutes", "5").toIntOrNull() ?: 5)
            .put("models", org.json.JSONArray(ModelCatalog.all.map { m ->
                val c = AiCapability.evaluate(info.totalMem, Build.SUPPORTED_ABIS.toList(), Build.VERSION.SDK_INT, true, m)
                JSONObject().put("id", m.id).put("name", m.name).put("bytes", m.expectedBytes).put("gated", m.gated).put("license", m.license)
                    .put("supported", c.supported).put("reasons", org.json.JSONArray(c.reasons)).put("installed", files(context, m).installed())
                    .put("selected", m.id == spec.id).put("recommended", m.id == ModelCatalog.recommended(info.totalMem).id)
            }))
            .put("gated", spec.gated)
    }

    /** Loads the engine if needed. Called on the worker thread only. */
    private fun ensureLoaded(context: Context) {
        if (engine != null) return
        if (!enabled(context)) throw IllegalStateException("AI Security Analyst is turned off.")
        val capability = capability(context)
        if (!capability.supported) throw IllegalStateException(capability.reasons.joinToString(" "))
        val files = files(context)
        if (!files.installed()) throw IllegalStateException("The model is not installed.")
        val info = ActivityManager.MemoryInfo().also { context.getSystemService(ActivityManager::class.java).getMemoryInfo(it) }
        AiCapability.canLoadNow(info.availMem, files.spec)?.let { throw IllegalStateException(it) }
        state = EngineState.LOADING; error = null
        val started = SystemClock.elapsedRealtime()
        fun config(backend: Backend) = EngineConfig(modelPath = files.model.absolutePath, backend = backend, maxNumTokens = 2048, cacheDir = context.cacheDir.absolutePath)
        try {
            var e: Engine? = null
            if (GpuProbe.shouldTry(db(context))) {
                // A broken vendor GPU driver can kill the process outright, which no catch sees. The probe is marked
                // before the attempt, so if Tessiv dies here the next load skips the GPU (see GpuProbe).
                GpuProbe.begin(db(context))
                try { e = Engine(config(Backend.GPU())).also { it.initialize() }; backendName = "gpu"; GpuProbe.loaded(db(context)) }
                catch (t: Throwable) { GpuProbe.fail(db(context)); Log.i("TessivAi", "gpu unavailable (${t.javaClass.simpleName}); using cpu"); e = null }
            }
            if (e == null) { e = Engine(config(Backend.CPU())).also { it.initialize() }; backendName = "cpu" }
            engine = e; loadMillis = SystemClock.elapsedRealtime() - started; state = EngineState.READY
            Log.i("TessivAi", "engine loaded: backend=$backendName ms=$loadMillis")
        } catch (t: Throwable) {
            state = EngineState.ERROR
            error = if (t is UnsatisfiedLinkError) "The LiteRT-LM runtime could not be loaded on this device." else "The model could not be loaded (${t.javaClass.simpleName}). Try unloading other apps or re-downloading the model."
            throw IllegalStateException(error)
        }
    }

    fun load(context: Context) = worker.submit { try { ensureLoaded(context.applicationContext); scheduleIdle(context) } catch (_: Exception) {} }

    fun unload() {
        idle?.cancel(false)
        worker.execute {
            try { conversation?.close() } catch (_: Exception) {}
            try { engine?.close() } catch (_: Exception) {}
            conversation = null; engine = null; backendName = null
            if (state != EngineState.ERROR) state = EngineState.UNLOADED
        }
    }

    private fun scheduleIdle(context: Context) {
        idle?.cancel(false)
        val minutes = (db(context).setting("aiIdleMinutes", "5").toLongOrNull() ?: 5L).coerceIn(1, 60)
        idle = timer.schedule({ if (activeRequest == null) unload() }, minutes, TimeUnit.MINUTES)
    }

    private fun emit(requestId: String, type: String, text: String? = null, extra: JSONObject? = null) {
        listener?.invoke(JSONObject().put("requestId", requestId).put("type", type).put("text", text ?: JSONObject.NULL).put("data", extra ?: JSONObject.NULL))
    }

    private fun kb(context: Context) = knowledge ?: context.assets.open("security-knowledge.json").bufferedReader().use { KnowledgeBase.parse(it.readText()) }.also { knowledge = it }

    /** Builds sanitized facts for the task natively, then streams the answer. JS only sends a task name and identifiers. */
    fun generate(context: Context, requestId: String, task: PromptBuilder.Task, packageName: String?, question: String?, days: Int) {
        val app = context.applicationContext
        idle?.cancel(false)
        worker.execute {
            activeRequest = requestId
            try {
                val facts = SecurityContext(app)
                val data = when (task) {
                    PromptBuilder.Task.EXPLAIN, PromptBuilder.Task.WHY_FLAGGED, PromptBuilder.Task.ACTIONS -> facts.forApp(packageName ?: throw IllegalArgumentException("No app selected."))
                    PromptBuilder.Task.SUMMARY -> facts.forSummary(days)
                    PromptBuilder.Task.PRIORITIZE -> facts.forPrioritization()
                    // Re-checked here from the message itself, so the model sees exactly the deterministic result the user sees.
                    PromptBuilder.Task.SCAM -> dev.tessiv.security.scam.ScamCheck.rules(app).check(question.orEmpty()).facts()
                        .put("messageExcerptUntrusted", Sanitizer.text(question, 300))
                        .also { if (it.optString("tessivLevel") == "none") it.put("note", "Tessiv found no warning signs. That does not prove the message is safe.") }
                    PromptBuilder.Task.ASK -> if (packageName != null) facts.forApp(packageName).put("question_context", "about this app") else facts.forQuestion(question.orEmpty())
                }
                val knowledgeQuery = when (task) { PromptBuilder.Task.ASK -> question.orEmpty(); PromptBuilder.Task.SCAM -> ""; PromptBuilder.Task.SUMMARY, PromptBuilder.Task.PRIORITIZE -> ""; else -> data.optJSONArray("signals")?.join(" ").orEmpty() }
                val prompt = PromptBuilder.build(task, data, kb(app).search(knowledgeQuery), if (task == PromptBuilder.Task.SCAM) null else question)
                // Shown to the user so they can see exactly what the model received.
                emit(requestId, "context", extra = data)
                emit(requestId, "status", "loading")
                ensureLoaded(app)
                state = EngineState.GENERATING
                val conv = engine!!.createConversation(ConversationConfig(systemInstruction = Contents.of(PromptBuilder.system),
                    samplerConfig = SamplerConfig(40, 0.9, 0.3, 0), maxOutputToken = 256,
                    // Hidden reasoning would spend the small output budget on text the user never sees.
                    thinkingConfig = ThinkingConfig(false)))
                conversation = conv
                val finished = CountDownLatch(1)
                emit(requestId, "status", "generating")
                if (backendName == "gpu") GpuProbe.generating(db(app))
                var chunks = 0; var visible = 0; var inThought = false
                val sent = SystemClock.elapsedRealtime(); var firstToken = 0L
                conv.sendMessageAsync(prompt, object : MessageCallback {
                    override fun onMessage(message: Message) {
                        chunks++
                        // Some models still emit <think>…</think>; that reasoning is never shown as the answer.
                        var t = text(message)
                        if (t.contains("<think>")) { inThought = true; t = t.substringBefore("<think>") }
                        if (inThought) { if (t.contains("</think>")) { inThought = false; t = t.substringAfter("</think>") } else t = "" }
                        if (t.isNotEmpty()) { if (firstToken == 0L) firstToken = SystemClock.elapsedRealtime() - sent; visible += t.length; emit(requestId, "token", t) }
                    }
                    override fun onDone() { finished.countDown() }
                    override fun onError(throwable: Throwable) { emit(requestId, "error", "Generation stopped: ${throwable.message ?: throwable.javaClass.simpleName}"); finished.countDown() }
                })
                if (!finished.await(3, TimeUnit.MINUTES)) { conv.cancelProcess(); emit(requestId, "error", "The answer took too long and was stopped.") }
                // Counts only; prompts and answers are never logged.
                Log.i("TessivAi", "generation finished: backend=$backendName promptChars=${prompt.length} firstTokenMs=$firstToken totalMs=${SystemClock.elapsedRealtime() - sent} chunks=$chunks visibleChars=$visible")
                if (backendName == "gpu") GpuProbe.finished(db(app), visible > 0)
                if (cancelled == requestId) emit(requestId, "status", "cancelled")
                else if (visible == 0) emit(requestId, "error", "The model finished without a readable answer. Try asking again, or use the published Gemma 3 1B model.")
                try { conv.close() } catch (_: Exception) {}
                conversation = null
                emit(requestId, "done")
            } catch (e: Exception) {
                // A Java-level error is not a driver crash; it must not disable the GPU next time.
                if (backendName == "gpu") GpuProbe.finished(db(app), false)
                emit(requestId, "error", e.message ?: "The AI analyst is unavailable.")
            } finally {
                if (state == EngineState.GENERATING) state = EngineState.READY
                activeRequest = null
                scheduleIdle(app)
            }
        }
    }

    /** Stops between model steps; while the prompt is still being read this can take several seconds on slow CPUs. */
    fun cancel(requestId: String) { if (activeRequest == requestId) { cancelled = requestId; try { conversation?.cancelProcess() } catch (_: Exception) {} } }

    private fun text(message: Message) = message.contents.contents.filterIsInstance<Content.Text>().joinToString("") { it.text }

    /** Frees memory when Android is short of it; never interrupts an answer in progress. */
    fun trim() { if (activeRequest == null && engine != null) unload() }

    fun startDownload(context: Context, token: String?): String {
        if (download != null) return "running"
        val files = files(context)
        val free = try { StatFs(context.filesDir.absolutePath).availableBytes } catch (_: Exception) { -1L }
        AiCapability.canDownload(free, files.spec, files.resumeOffset())?.let { return it }
        downloadError = null
        val intent = Intent(context, ModelDownloadService::class.java).putExtra("token", token)
        if (Build.VERSION.SDK_INT >= 26) context.startForegroundService(intent) else context.startService(intent)
        return "started"
    }
    fun cancelDownload() { download?.cancelled = true }

    internal fun runDownload(context: Context, token: String?, progress: (Long, Long) -> Unit) {
        val files = files(context)
        val downloader = ModelDownloader(files); download = downloader
        try {
            downloader.download(token) { done, total -> downloadProgress = done to total; progress(done, total) }
            unload()
            val sha = files.finish(files.spec.expectedBytes, files.spec.sha256)
            recordInstall(context, sha, "huggingface")
        } catch (e: Exception) {
            downloadError = e.message ?: "Download failed."
            if (!downloader.cancelled) db(context).event("system", "warning", "AI model download failed", downloadError!!)
        } finally { download = null }
    }

    fun importModel(context: Context, input: InputStream): JSONObject {
        unload()
        val files = files(context)
        val sha = files.import(input)
        recordInstall(context, sha, "imported")
        val matches = files.spec.sha256?.equals(sha, ignoreCase = true) ?: (files.model.length() == files.spec.expectedBytes)
        return JSONObject().put("sha256", sha).put("bytes", files.model.length()).put("matchesCatalog", matches)
    }

    private fun recordInstall(context: Context, sha: String, source: String) {
        error = null; downloadError = null; if (state == EngineState.ERROR) state = EngineState.UNLOADED
        GpuProbe.reset(db(context))
        db(context).setSetting("aiModel", JSONObject().put("sha256", sha).put("installedAt", System.currentTimeMillis()).put("source", source).toString())
        db(context).event("system", "neutral", "AI model installed", "${spec(context).name} stored in Tessiv's private storage ($source). SHA-256 $sha.")
    }

    fun delete(context: Context): Boolean {
        cancelDownload()
        unload()
        val ok = worker.submit<Boolean> { files(context).delete() }.get(30, TimeUnit.SECONDS)
        db(context).setSetting("aiModel", "{}")
        db(context).event("system", "neutral", "AI model deleted", "The local model was removed from Tessiv's private storage.")
        error = null; state = EngineState.UNLOADED
        return ok
    }
}

/**
 * Remembers whether the GPU backend works on this phone. Until one GPU answer has completed, "testing" is written
 * before each GPU load or generation and cleared when it returns normally (also after errors or cancel). Finding it
 * still set at the next load means the process died inside the GPU driver, so the GPU is not tried again for this model.
 */
object GpuProbe {
    private const val KEY = "aiGpuProbe"
    fun state(db: SecurityDatabase) = db.setting(KEY, "untested")
    fun shouldTry(db: SecurityDatabase): Boolean {
        if (state(db) == "testing") { db.setSetting(KEY, "failed"); db.event("system", "neutral", "AI graphics acceleration turned off", "The model stopped while starting on the graphics chip, so Tessiv uses the processor instead.") }
        return state(db) != "failed"
    }
    fun begin(db: SecurityDatabase) { if (state(db) != "ok") db.setSetting(KEY, "testing") }
    fun loaded(db: SecurityDatabase) { if (state(db) == "testing") db.setSetting(KEY, "loaded") }
    fun generating(db: SecurityDatabase) { if (state(db) == "loaded") db.setSetting(KEY, "testing") }
    fun finished(db: SecurityDatabase, answered: Boolean) { if (state(db) == "testing") db.setSetting(KEY, if (answered) "ok" else "loaded") }
    fun fail(db: SecurityDatabase) = db.setSetting(KEY, "failed")
    fun reset(db: SecurityDatabase) = db.setSetting(KEY, "untested")
}

/** Foreground service so a ~560 MB download survives the app going to the background. The token is never persisted. */
class ModelDownloadService : Service() {
    override fun onBind(intent: Intent?): IBinder? = null
    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        val token = intent?.getStringExtra("token")
        val nm = getSystemService(NotificationManager::class.java)
        nm.createNotificationChannel(NotificationChannel("ai_download", "AI model download", NotificationManager.IMPORTANCE_LOW))
        val open = PendingIntent.getActivity(this, 0, Intent(this, MainActivity::class.java), PendingIntent.FLAG_IMMUTABLE)
        fun note(text: String, done: Long, total: Long): Notification = NotificationCompat.Builder(this, "ai_download").setSmallIcon(R.drawable.ic_notification)
            .setContentTitle("Downloading AI model").setContentText(text).setOngoing(true).setOnlyAlertOnce(true).setContentIntent(open)
            .setProgress(if (total > 0) 100 else 0, if (total > 0) (done * 100 / total).toInt() else 0, total <= 0).build()
        val initial = note("Starting…", 0, 0)
        if (Build.VERSION.SDK_INT >= 29) startForeground(201, initial, ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC) else startForeground(201, initial)
        Thread({
            AiService.runDownload(applicationContext, token) { done, total -> nm.notify(201, note("${done / 1_048_576} of ${total / 1_048_576} MB", done, total)) }
            stopForeground(STOP_FOREGROUND_REMOVE); stopSelf()
        }, "tessiv-model-download").start()
        return START_NOT_STICKY
    }
}
