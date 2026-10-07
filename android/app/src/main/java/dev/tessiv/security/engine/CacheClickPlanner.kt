package dev.tessiv.security.engine

/**
 * Decides the single next step of an automated cache clean from the text visible on a Settings screen.
 * Safety rules: only ever click "Clear cache"; open menus only on the target app's own page; confirm a dialog only
 * when it is about cache and contains no wording about deleting app data; otherwise back out and skip the app.
 */
object CacheClickPlanner {
    enum class Action { WAIT, CLEAR_CACHE, OPEN_CLEAR_MENU, OPEN_STORAGE, CONFIRM, BACK_OUT, DONE }

    const val HYPEROS_SETTINGS = "com.miui.securitycenter"
    val clearCache = setOf("clear cache")
    private val hyperOsClearData = setOf("clear data")
    private val storage = setOf("storage & cache", "storage and cache", "storage")
    val confirm = setOf("ok", "clear", "confirm", "yes", "delete")
    private val destructive = listOf("all data", "clear storage", "delete app data", "erase", "reset app")

    /**
     * @param texts visible text of the active window
     * @param cacheClicked whether "Clear cache" (or its confirmation) was already clicked for this app
     * @param sinceClick milliseconds since that click
     * @param extraClearCache localized "Clear cache" labels read from the Settings app's own resources
     */
    fun decide(pkg: String, texts: List<String>, appLabel: String, cacheClicked: Boolean, sinceClick: Long, extraClearCache: Set<String> = emptySet()): Action {
        val seen = texts.map { it.trim().lowercase() }.filter { it.isNotEmpty() }
        val cacheLabels = clearCache + extraClearCache.map { it.lowercase() }
        if (cacheClicked) {
            if (seen.any { it in confirm }) {
                val aboutCache = seen.any { "cache" in it || it in cacheLabels }
                val aboutData = seen.any { text -> destructive.any { it in text } }
                return if (aboutCache && !aboutData) Action.CONFIRM else Action.BACK_OUT
            }
            return if (sinceClick > 1200) Action.DONE else Action.WAIT
        }
        if (seen.any { it in cacheLabels }) return Action.CLEAR_CACHE
        // Never navigate deeper until the page visibly belongs to the app being cleaned.
        if (appLabel.isBlank() || seen.none { it == appLabel.trim().lowercase() }) return Action.WAIT
        // HyperOS's "Clear data" opens a chooser (all data / cache); only its cache option is ever clicked.
        if (pkg == HYPEROS_SETTINGS && seen.any { it in hyperOsClearData }) return Action.OPEN_CLEAR_MENU
        if (seen.any { it in storage }) return Action.OPEN_STORAGE
        return Action.WAIT
    }
}
