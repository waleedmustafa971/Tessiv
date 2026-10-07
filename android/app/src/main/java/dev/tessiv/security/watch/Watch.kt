package dev.tessiv.security.watch

import android.app.job.JobInfo
import android.app.job.JobParameters
import android.app.job.JobScheduler
import android.app.job.JobService
import android.content.BroadcastReceiver
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import androidx.core.content.ContextCompat
import dev.tessiv.security.data.SecurityDatabase
import java.util.concurrent.Executors

/** Background watch scheduling. Uses the framework JobScheduler; Android and HyperOS decide exact timing. */
object Watch {
    private const val PERIODIC = 4101
    private const val SOON = 4102
    val intervals = setOf("off", "1", "6", "24")

    private fun scheduler(context: Context) = context.getSystemService(JobScheduler::class.java)
    private fun component(context: Context) = ComponentName(context, WatchJobService::class.java)
    fun hours(context: Context) = SecurityDatabase.get(context).setting("backgroundWatch", "off").toIntOrNull()

    /** Called when the setting changes: replaces the periodic job, which restarts its timer. */
    fun reschedule(context: Context) {
        val js = scheduler(context)
        js.cancel(PERIODIC); js.cancel(SOON)
        val hours = hours(context) ?: return
        js.schedule(JobInfo.Builder(PERIODIC, component(context)).setPeriodic(hours * 3_600_000L, 30 * 60_000L)
            .setPersisted(true).setRequiresBatteryNotLow(true).build())
    }

    /** Called at app start: restores the job after force-stop without resetting an existing timer. */
    fun ensure(context: Context) {
        try {
            if (hours(context) == null) return
            if (scheduler(context).getPendingJob(PERIODIC) == null) reschedule(context)
        } catch (_: Exception) { /* Scheduling failures leave the watch off; the setting row reports last check time honestly. */ }
    }

    /** A package changed while the process was alive: check within minutes. Re-scheduling the same id coalesces bursts. */
    fun soon(context: Context) {
        if (hours(context) == null) return
        scheduler(context).schedule(JobInfo.Builder(SOON, component(context)).setMinimumLatency(60_000L).setOverrideDeadline(15 * 60_000L).build())
    }

    /** Package broadcasts are not delivered to manifest receivers on Android 8+, so this only works while Tessiv's process runs. */
    fun registerPackageReceiver(context: Context) {
        val filter = IntentFilter().apply {
            addAction(Intent.ACTION_PACKAGE_ADDED); addAction(Intent.ACTION_PACKAGE_REPLACED); addAction(Intent.ACTION_PACKAGE_REMOVED); addDataScheme("package")
        }
        ContextCompat.registerReceiver(context, object : BroadcastReceiver() {
            override fun onReceive(c: Context, intent: Intent) { try { soon(c) } catch (_: Exception) {} }
        }, filter, ContextCompat.RECEIVER_NOT_EXPORTED)
    }
}

class WatchJobService : JobService() {
    private val executor = Executors.newSingleThreadExecutor()
    override fun onStartJob(params: JobParameters): Boolean {
        executor.execute {
            // A failed audit waits for the next scheduled run instead of retrying in a tight backoff loop.
            try { AuditRunner.run(applicationContext, background = true) } catch (_: Exception) {}
            jobFinished(params, false)
        }
        return true
    }
    override fun onStopJob(params: JobParameters) = true
    override fun onDestroy() { executor.shutdown(); super.onDestroy() }
}
