package dev.tessiv.security.watch

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import androidx.core.app.NotificationCompat
import dev.tessiv.security.MainActivity
import dev.tessiv.security.R
import dev.tessiv.security.data.SecurityDatabase
import dev.tessiv.security.engine.ObservedChange

/** Coalesced notifications. Lock-screen content never includes package names. */
object Notifier {
    private fun allowed(context: Context, setting: String): NotificationManager? {
        val db = SecurityDatabase.get(context)
        if (db.setting(setting, "false") != "true") return null
        val hour = java.util.Calendar.getInstance().get(java.util.Calendar.HOUR_OF_DAY)
        if (db.setting("quietHours", "false") == "true" && (hour >= 22 || hour < 7)) return null
        if (Build.VERSION.SDK_INT >= 33 && context.checkSelfPermission("android.permission.POST_NOTIFICATIONS") != PackageManager.PERMISSION_GRANTED) return null
        return context.getSystemService(NotificationManager::class.java).takeIf { it.areNotificationsEnabled() }
    }

    private fun post(context: Context, nm: NotificationManager, channel: String, channelName: String, id: Int, title: String, text: String) {
        nm.createNotificationChannel(NotificationChannel(channel, channelName, NotificationManager.IMPORTANCE_DEFAULT))
        val intent = PendingIntent.getActivity(context, 0, Intent(context, MainActivity::class.java), PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
        val public = NotificationCompat.Builder(context, channel).setSmallIcon(R.drawable.ic_notification).setContentTitle(title).build()
        nm.notify(id, NotificationCompat.Builder(context, channel).setSmallIcon(R.drawable.ic_notification)
            .setContentTitle(title).setContentText(text).setStyle(NotificationCompat.BigTextStyle().bigText(text))
            .setContentIntent(intent).setAutoCancel(true).setVisibility(NotificationCompat.VISIBILITY_PRIVATE).setPublicVersion(public).build())
    }

    /** A protection the user turned on has ended without them stopping it. Not tied to the optional review toggles. */
    fun protectionStopped(context: Context, title: String, text: String) {
        if (Build.VERSION.SDK_INT >= 33 && context.checkSelfPermission("android.permission.POST_NOTIFICATIONS") != PackageManager.PERMISSION_GRANTED) return
        val nm = context.getSystemService(NotificationManager::class.java).takeIf { it.areNotificationsEnabled() } ?: return
        post(context, nm, "protection_status", "Protection status", 103, title, text)
    }

    fun review(context: Context, count: Int) {
        val nm = allowed(context, "notifyApplications") ?: return
        post(context, nm, "application_review", "Application review", 101, "Application review available", "$count applications have explainable review signals.")
    }

    /** Routine updates alone stay silent; installs, removals, access and device changes are worth a look. */
    fun observedChanges(context: Context, changes: List<ObservedChange>, deviceChanges: Int) {
        val notable = changes.filter { it.title != "Application update observed" }
        if (notable.isEmpty() && deviceChanges == 0) return
        val nm = allowed(context, "notifyChanges") ?: return
        val installs = notable.count { it.title == "Application first observed" }
        val removals = notable.count { it.title == "Application removal observed" }
        val access = notable.size - installs - removals
        val parts = listOfNotNull(
            installs.takeIf { it > 0 }?.let { "$it new app${if (it == 1) "" else "s"}" },
            removals.takeIf { it > 0 }?.let { "$it removed" },
            access.takeIf { it > 0 }?.let { "$it permission or access change${if (it == 1) "" else "s"}" },
            deviceChanges.takeIf { it > 0 }?.let { "$it device setting change${if (it == 1) "" else "s"}" },
        )
        post(context, nm, "observed_changes", "Observed changes", 102, "Changes observed on your device", parts.joinToString(", ") + ". Open Activity to review.")
    }
}
