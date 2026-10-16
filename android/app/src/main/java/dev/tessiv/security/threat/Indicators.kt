package dev.tessiv.security.threat

import android.content.Context
import dev.tessiv.security.engine.IndicatorPack
import org.json.JSONObject

/** Loads the bundled indicator pack once. A pack that fails its signature check is never used, and the app says so. */
object Indicators {
    @Volatile private var loaded = false
    @Volatile private var pack: IndicatorPack? = null
    @Volatile private var error: String? = null

    fun pack(context: Context): IndicatorPack? {
        if (loaded) return pack
        synchronized(this) {
            if (!loaded) {
                pack = try {
                    val assets = context.applicationContext.assets
                    IndicatorPack.load(assets.open("indicators/pack.json").use { it.readBytes() }, assets.open("indicators/pack.sig").bufferedReader().use { it.readText() })
                } catch (e: Exception) { error = "The bundled indicator pack failed verification, so it is not used."; null }
                loaded = true
            }
        }
        return pack
    }

    fun status(context: Context): JSONObject = pack(context)?.summary() ?: JSONObject().put("verified", false).put("error", error ?: "Indicator pack unavailable.")
}
