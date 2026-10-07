package dev.tessiv.security.engine
import dev.tessiv.security.engine.CacheClickPlanner.Action
import org.junit.Assert.*
import org.junit.Test

class CacheClickPlannerTest {
 private val miui=CacheClickPlanner.HYPEROS_SETTINGS
 private val aosp="com.android.settings"
 private fun decide(pkg: String, texts: List<String>, clicked: Boolean=false, since: Long=0)=CacheClickPlanner.decide(pkg,texts,"Chrome",clicked,since)

 @Test fun hyperOsFlowOpensMenuThenOnlyClearsCache() {
  val appInfo=listOf("App info","Chrome","Storage","3.2 GB","Force stop","Uninstall updates","Disable","Clear data")
  assertEquals(Action.OPEN_CLEAR_MENU,decide(miui,appInfo))
  assertEquals(Action.CLEAR_CACHE,decide(miui,listOf("Clear all data","Clear cache","Cancel")))
  assertEquals(Action.CONFIRM,decide(miui,listOf("Clear cache?","Cached files for this app will be deleted.","Cancel","OK"),clicked=true,since=300))
  assertEquals(Action.DONE,decide(miui,appInfo,clicked=true,since=1500))
  assertEquals(Action.WAIT,decide(miui,appInfo,clicked=true,since=500))
 }
 @Test fun aospFlowUsesStoragePageButton() {
  assertEquals(Action.OPEN_STORAGE,decide(aosp,listOf("App info","Chrome","Storage & cache","Notifications")))
  assertEquals(Action.CLEAR_CACHE,decide(aosp,listOf("Chrome","Clear storage","Clear cache","Cache","120 MB")))
  // The storage page still shows "Clear storage" afterwards, but with no confirm button it is simply done.
  assertEquals(Action.DONE,decide(aosp,listOf("Chrome","Clear storage","Clear cache"),clicked=true,since=1300))
 }
 @Test fun dataDeletionDialogsAreNeverConfirmed() {
  assertEquals(Action.BACK_OUT,decide(miui,listOf("Clear all data?","All app data will be deleted permanently.","Cancel","OK"),clicked=true,since=300))
  assertEquals(Action.BACK_OUT,decide(aosp,listOf("Delete app data?","Cancel","Delete"),clicked=true,since=300))
  assertEquals(Action.BACK_OUT,decide(aosp,listOf("Clear storage and cache?","Cancel","OK"),clicked=true,since=300))
  for(texts in listOf(listOf("Clear all data"),listOf("Clear storage"),listOf("Delete app data")))
   assertNotEquals(Action.CLEAR_CACHE,decide(miui,texts+"Chrome"))
 }
 @Test fun miuiPageAfterClearingIsNeverActedOnAsAStep() {
  // Once the cache is empty MIUI relabels its button "Clear all data"; the planner must not treat it as a cache step.
  val after=listOf("App info","Gboard","Storage","294MB","Force stop","Uninstall updates","Clear all data")
  assertNotEquals(Action.CLEAR_CACHE,CacheClickPlanner.decide(miui,after,"Gboard",false,0))
  assertNotEquals(Action.OPEN_CLEAR_MENU,CacheClickPlanner.decide(miui,after,"Gboard",false,0))
  assertEquals(Action.BACK_OUT,CacheClickPlanner.decide(miui,after+"OK","Gboard",true,300))
 }
 @Test fun neverNavigatesOnAnotherAppsPage() {
  assertEquals(Action.WAIT,decide(miui,listOf("App info","Instagram","Clear data")))
  assertEquals(Action.WAIT,decide(aosp,listOf("App info","Chromecast","Storage & cache")))
  assertEquals(Action.WAIT,CacheClickPlanner.decide(miui,listOf("Clear data"),"  ",false,0))
 }
 @Test fun localizedLabelsFromSettingsAreAccepted() {
  assertEquals(Action.CLEAR_CACHE,CacheClickPlanner.decide(aosp,listOf("Borrar caché"),"Chrome",false,0,setOf("Borrar caché")))
  assertEquals(Action.CONFIRM,CacheClickPlanner.decide(aosp,listOf("Borrar caché","OK"),"Chrome",true,100,setOf("Borrar caché")))
 }
}
