package dev.tessiv.security.data
import android.content.ContentValues
import android.content.Context
import android.database.sqlite.SQLiteDatabase
import android.database.sqlite.SQLiteOpenHelper
import org.json.JSONArray
import org.json.JSONObject
import java.util.UUID
import dev.tessiv.security.engine.ObservedChange

class SecurityDatabase private constructor(context: Context) : SQLiteOpenHelper(context, "tessiv.db", null, 1) {
    companion object {
        @Volatile private var instance: SecurityDatabase? = null
        /** One helper per process: the React module, background job and VPN service share a connection instead of contending for locks. */
        fun get(context: Context): SecurityDatabase = instance ?: synchronized(this) { instance ?: SecurityDatabase(context.applicationContext).also { instance = it } }
    }
    override fun onConfigure(db: SQLiteDatabase) { db.setForeignKeyConstraintsEnabled(true) }
    override fun onCreate(db: SQLiteDatabase) {
        db.execSQL("CREATE TABLE installed_application (package TEXT PRIMARY KEY, name TEXT NOT NULL, updated INTEGER NOT NULL, data TEXT NOT NULL)")
        db.execSQL("CREATE INDEX app_name ON installed_application(name)")
        db.execSQL("CREATE TABLE application_permission (package TEXT NOT NULL REFERENCES installed_application(package) ON DELETE CASCADE, permission TEXT NOT NULL, granted INTEGER NOT NULL, PRIMARY KEY(package,permission))")
        db.execSQL("CREATE TABLE security_finding (id TEXT PRIMARY KEY, package TEXT REFERENCES installed_application(package) ON DELETE CASCADE, severity TEXT NOT NULL, data TEXT NOT NULL)")
        db.execSQL("CREATE INDEX findings_package ON security_finding(package)")
        db.execSQL("CREATE TABLE security_event (id TEXT PRIMARY KEY, time INTEGER NOT NULL, category TEXT NOT NULL, severity TEXT NOT NULL, data TEXT NOT NULL)")
        db.execSQL("CREATE INDEX event_time ON security_event(time)")
        db.execSQL("CREATE INDEX event_category_time ON security_event(category,time)")
        db.execSQL("CREATE TABLE trusted_application (package TEXT PRIMARY KEY)")
        db.execSQL("CREATE TABLE application_settings (key TEXT PRIMARY KEY, value TEXT NOT NULL)")
        db.execSQL("CREATE TABLE threat_signature (sha256 TEXT PRIMARY KEY, version INTEGER NOT NULL, data TEXT NOT NULL)")
        db.execSQL("CREATE TABLE firewall_rule (id TEXT PRIMARY KEY, target TEXT UNIQUE NOT NULL, enabled INTEGER NOT NULL, data TEXT NOT NULL)")
        db.execSQL("CREATE TABLE network_connection (id TEXT PRIMARY KEY, first_seen INTEGER NOT NULL, last_seen INTEGER NOT NULL, destination TEXT NOT NULL, data TEXT NOT NULL)")
        db.execSQL("CREATE INDEX connection_time ON network_connection(last_seen)")
        db.execSQL("CREATE TABLE traffic_sample (time INTEGER PRIMARY KEY, uploaded INTEGER NOT NULL, downloaded INTEGER NOT NULL)")
    }
    override fun onUpgrade(db: SQLiteDatabase, old: Int, new: Int) { throw IllegalStateException("An explicit migration is required for $old -> $new") }
    fun setting(key: String, fallback: String): String = readableDatabase.rawQuery("SELECT value FROM application_settings WHERE key=?", arrayOf(key)).use { if(it.moveToFirst()) it.getString(0) else fallback }
    fun setSetting(key: String, value: String) { writableDatabase.insertWithOnConflict("application_settings", null, ContentValues().apply { put("key", key); put("value",value) }, SQLiteDatabase.CONFLICT_REPLACE) }
    fun trusted(): Set<String> = readableDatabase.rawQuery("SELECT package FROM trusted_application", null).use { c -> buildSet { while(c.moveToNext()) add(c.getString(0)) } }
    fun trust(pkg: String, value: Boolean) { if(value) writableDatabase.insertWithOnConflict("trusted_application",null,ContentValues().apply { put("package",pkg) },SQLiteDatabase.CONFLICT_IGNORE) else writableDatabase.delete("trusted_application","package=?", arrayOf(pkg)) }
    fun event(category: String, severity: String, title: String, detail: String) {
        val id = UUID.randomUUID().toString(); val now=System.currentTimeMillis()
        val json=JSONObject().put("id",id).put("time",now).put("category",category).put("severity",severity).put("title",title).put("detail",detail)
        writableDatabase.insertOrThrow("security_event",null,ContentValues().apply { put("id",id);put("time",now);put("category",category);put("severity",severity);put("data",json.toString()) })
        prune()
    }
    fun prune() {
        val days=setting("retention","30").toIntOrNull()?.coerceIn(1,90) ?: 30
        val cutoff=System.currentTimeMillis()-days*86400000L
        writableDatabase.delete("security_event","time<?", arrayOf(cutoff.toString()))
        writableDatabase.execSQL("DELETE FROM security_event WHERE id NOT IN (SELECT id FROM security_event ORDER BY time DESC LIMIT 5000)")
        writableDatabase.delete("network_connection","last_seen<?",arrayOf(cutoff.toString()))
        writableDatabase.delete("traffic_sample","time<?",arrayOf(cutoff.toString()))
        writableDatabase.execSQL("DELETE FROM network_connection WHERE id NOT IN (SELECT id FROM network_connection ORDER BY last_seen DESC LIMIT 10000)")
        writableDatabase.execSQL("DELETE FROM traffic_sample WHERE time NOT IN (SELECT time FROM traffic_sample ORDER BY time DESC LIMIT 20000)")
    }
    fun array(table: String, suffix: String = ""): JSONArray {
        require(table in setOf("installed_application","security_event","security_finding"))
        val rows=JSONArray()
        readableDatabase.rawQuery("SELECT data FROM $table $suffix",null).use { c -> while(c.moveToNext()) { try { rows.put(JSONObject(c.getString(0))) } catch(_: Exception) { /* Skip corrupted rows, never report them as safe findings. */ } } }
        return rows
    }
    fun saveScan(apps: JSONArray, changes: List<ObservedChange> = emptyList()) {
        val db=writableDatabase
        db.beginTransaction()
        try {
            db.delete("installed_application",null,null)
            for(i in 0 until apps.length()) {
                val a=apps.getJSONObject(i); val pkg=a.getString("packageName")
                db.insertOrThrow("installed_application",null,ContentValues().apply { put("package",pkg);put("name",a.getString("name"));put("updated",a.getLong("lastUpdate"));put("data",a.toString()) })
                val perms=a.getJSONArray("permissions")
                for(j in 0 until perms.length()) { val p=perms.getJSONObject(j); db.insertOrThrow("application_permission",null,ContentValues().apply { put("package",pkg);put("permission",p.getString("name"));put("granted",if(p.getBoolean("granted")) 1 else 0) }) }
                val findings=a.getJSONArray("findings")
                for(j in 0 until findings.length()) { val f=findings.getJSONObject(j); db.insertOrThrow("security_finding",null,ContentValues().apply { put("id","$pkg:${f.getString("id")}");put("package",pkg);put("severity",f.getString("severity"));put("data",f.toString()) }) }
            }
            changes.forEach { event(it.category,it.severity,it.title,it.detail) }
            setSetting("lastScan",System.currentTimeMillis().toString())
            db.setTransactionSuccessful()
        } finally { db.endTransaction() }
    }
    fun snapshot(): JSONObject {
        prune()
        val settings=JSONObject()
        // Large internal records are exposed separately rather than through the string settings map.
        readableDatabase.rawQuery("SELECT key,value FROM application_settings WHERE key NOT IN ('integrity','attestationCache')",null).use { c -> while(c.moveToNext()) settings.put(c.getString(0),c.getString(1)) }
        return JSONObject().put("apps",array("installed_application","ORDER BY name COLLATE NOCASE"))
            .put("events",array("security_event","ORDER BY time DESC LIMIT 500"))
            .put("settings",settings).put("trusted",JSONArray(trusted().toList()))
            .put("integrity",setting("integrity","").takeIf { it.isNotEmpty() }?.let { try { JSONObject(it) } catch(_: Exception) { null } } ?: JSONObject.NULL)
    }
    fun rules(): JSONArray {
        val rows=JSONArray()
        readableDatabase.rawQuery("SELECT data FROM firewall_rule WHERE enabled=1 ORDER BY target",null).use { c -> while(c.moveToNext()) { try { rows.put(JSONObject(c.getString(0))) } catch(_: Exception) {} } }
        return rows
    }
    fun setRule(target: String, enabled: Boolean, data: JSONObject) {
        if(enabled) writableDatabase.insertWithOnConflict("firewall_rule",null,ContentValues().apply { put("id",target);put("target",target);put("enabled",1);put("data",data.toString()) },SQLiteDatabase.CONFLICT_REPLACE)
        else writableDatabase.delete("firewall_rule","target=?",arrayOf(target))
    }
    /** Merges in-memory DNS aggregates into network_connection rows in one transaction. */
    fun mergeConnections(rows: List<JSONObject>) {
        if(rows.isEmpty()) return
        val db=writableDatabase
        db.beginTransaction()
        try {
            for(row in rows) {
                val id=row.getString("id")
                val existing=db.rawQuery("SELECT data FROM network_connection WHERE id=?",arrayOf(id)).use { c -> if(c.moveToFirst()) try { JSONObject(c.getString(0)) } catch(_: Exception) { null } else null }
                if(existing!=null) for(key in listOf("queries","blocked","failed")) row.put(key,existing.optLong(key)+row.optLong(key))
                if(existing!=null) row.put("firstSeen",minOf(existing.optLong("firstSeen",row.getLong("firstSeen")),row.getLong("firstSeen")))
                db.insertWithOnConflict("network_connection",null,ContentValues().apply { put("id",id);put("first_seen",row.getLong("firstSeen"));put("last_seen",row.getLong("lastSeen"));put("destination",row.getString("domain"));put("data",row.toString()) },SQLiteDatabase.CONFLICT_REPLACE)
            }
            db.setTransactionSuccessful()
        } finally { db.endTransaction() }
    }
    fun connections(limit: Int): JSONArray {
        val rows=JSONArray()
        readableDatabase.rawQuery("SELECT data FROM network_connection ORDER BY last_seen DESC LIMIT ?",arrayOf(limit.coerceIn(1,5000).toString())).use { c -> while(c.moveToNext()) { try { rows.put(JSONObject(c.getString(0))) } catch(_: Exception) {} } }
        return rows
    }
    fun clearHistory() { writableDatabase.beginTransaction(); try { for(t in listOf("security_event","network_connection","traffic_sample")) writableDatabase.delete(t,null,null); writableDatabase.setTransactionSuccessful() } finally { writableDatabase.endTransaction() } }
}
