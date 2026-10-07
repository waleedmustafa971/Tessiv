package dev.tessiv.security.device

import android.app.ActivityManager
import android.app.usage.StorageStatsManager
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.os.BatteryManager
import android.os.Build
import android.os.PowerManager
import android.os.SystemClock
import android.os.storage.StorageManager
import dev.tessiv.security.network.Traffic
import org.json.JSONObject

/** Live device readings from public APIs. Anything Android does not report is null, never a placeholder number. */
object Vitals {
    fun read(context: Context): JSONObject {
        val result = JSONObject().put("time", SystemClock.elapsedRealtime()).put("uptime", SystemClock.elapsedRealtime())
        try {
            val info = ActivityManager.MemoryInfo()
            context.getSystemService(ActivityManager::class.java).getMemoryInfo(info)
            result.put("memory", JSONObject().put("total", info.totalMem).put("available", info.availMem).put("low", info.lowMemory))
        } catch (_: Exception) { result.put("memory", JSONObject.NULL) }
        try {
            // StorageStatsManager reports the marketed capacity, matching what Android Settings shows.
            val stats = context.getSystemService(StorageStatsManager::class.java)
            result.put("storage", JSONObject().put("total", stats.getTotalBytes(StorageManager.UUID_DEFAULT)).put("free", stats.getFreeBytes(StorageManager.UUID_DEFAULT)))
        } catch (_: Exception) { result.put("storage", JSONObject.NULL) }
        val battery = try { context.registerReceiver(null, IntentFilter(Intent.ACTION_BATTERY_CHANGED)) } catch (_: Exception) { null }
        if (battery != null) {
            val level = battery.getIntExtra(BatteryManager.EXTRA_LEVEL, -1); val scale = battery.getIntExtra(BatteryManager.EXTRA_SCALE, -1)
            val temperature = battery.getIntExtra(BatteryManager.EXTRA_TEMPERATURE, Int.MIN_VALUE)
            val status = battery.getIntExtra(BatteryManager.EXTRA_STATUS, -1)
            result.put("battery", JSONObject()
                .put("level", if (level >= 0 && scale > 0) level * 100.0 / scale else JSONObject.NULL)
                // Reported in tenths of a degree Celsius.
                .put("temperature", if (temperature != Int.MIN_VALUE && temperature in -400..1500) temperature / 10.0 else JSONObject.NULL)
                .put("charging", status == BatteryManager.BATTERY_STATUS_CHARGING || status == BatteryManager.BATTERY_STATUS_FULL)
                .put("plugged", battery.getIntExtra(BatteryManager.EXTRA_PLUGGED, 0) != 0))
        } else result.put("battery", JSONObject.NULL)
        val power = context.getSystemService(PowerManager::class.java)
        result.put("thermalStatus", if (Build.VERSION.SDK_INT >= 29) try { power.currentThermalStatus } catch (_: Exception) { JSONObject.NULL } else JSONObject.NULL)
        // Headroom: 1.0 means the device is at its throttling threshold. NaN means unsupported on this device.
        result.put("thermalHeadroom", if (Build.VERSION.SDK_INT >= 30) try { power.getThermalHeadroom(10).takeIf { !it.isNaN() }?.toDouble() ?: JSONObject.NULL } catch (_: Exception) { JSONObject.NULL } else JSONObject.NULL)
        result.put("powerSave", try { power.isPowerSaveMode } catch (_: Exception) { false })
        result.put("traffic", Traffic.snapshot())
        return result
    }
}
