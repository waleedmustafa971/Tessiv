package dev.tessiv.security.network

import android.content.Context
import android.content.pm.PackageManager
import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities
import android.os.Build
import android.os.SystemClock
import dev.tessiv.security.data.SecurityDatabase
import dev.tessiv.security.engine.Dns
import dev.tessiv.security.engine.DnsQuestion
import org.json.JSONArray
import org.json.JSONObject
import java.net.InetAddress
import java.util.concurrent.ConcurrentHashMap

/** Process-wide DNS monitor state shared by the VPN service and the React module. Holds metadata only, never payloads. */
object NetworkMonitor {
    @Volatile var running = false; private set
    @Volatile private var startedAt = 0L
    @Volatile private var lastError: String? = null
    @Volatile private var upstream: String? = null
    private var queries = 0L; private var blocked = 0L; private var failed = 0L
    private val recent = ArrayDeque<JSONObject>()
    private val pending = HashMap<String, JSONObject>()
    @Volatile private var domainRules: Set<String> = emptySet()
    @Volatile private var appRules: Map<Int, String> = emptyMap()
    @Volatile private var threats: dev.tessiv.security.engine.IndicatorPack? = null
    @Volatile private var blockThreats = true
    private val reportedThreats = HashSet<String>()
    private val identities = ConcurrentHashMap<Int, Pair<String?, String>>()
    @Volatile private var resolverCache: Triple<Long, Network?, List<InetAddress>>? = null

    fun loadRules(context: Context) {
        val rows = SecurityDatabase.get(context).rules()
        val domains = mutableSetOf<String>(); val apps = mutableMapOf<Int, String>()
        for (i in 0 until rows.length()) {
            val rule = rows.getJSONObject(i); val value = rule.optString("value")
            when (rule.optString("type")) {
                "domain" -> domains.add(value)
                // Rules are stored by package; the UID can change on reinstall, so it is resolved at load time.
                "app" -> try { apps[context.packageManager.getApplicationInfo(value, 0).uid] = value } catch (_: PackageManager.NameNotFoundException) {}
            }
        }
        domainRules = domains; appRules = apps
        threats = dev.tessiv.security.threat.Indicators.pack(context)
        blockThreats = SecurityDatabase.get(context).setting("blockKnownThreats", "true") == "true"
    }

    /** The stalkerware family whose infrastructure this domain belongs to, from the signed indicator pack. */
    fun threat(domain: String) = threats?.byDomain(domain)

    fun blockReason(domain: String, uid: Int): String? {
        appRules[uid]?.let { return "app:$it" }
        if (blockThreats) threat(domain)?.let { return "threat:${it.name}" }
        return domainRules.firstOrNull { Dns.matches(domain, it) }?.let { "domain:$it" }
    }

    @Synchronized fun started(context: Context) {
        running = true; startedAt = System.currentTimeMillis(); lastError = null; queries = 0; blocked = 0; failed = 0; recent.clear(); reportedThreats.clear()
        SecurityDatabase.get(context).event("network", "neutral", "Website watch started", "Tessiv now sees which websites your apps ask for and blocks the ones you chose and known spyware servers. Apps that look up websites in their own private way are not covered.")
    }

    @Synchronized fun stopped(context: Context, reason: String?, severity: String) {
        if (!running) return
        running = false
        flush(context)
        if (reason != null) SecurityDatabase.get(context).event("network", severity, "Website watch stopped", reason)
    }

    @Synchronized fun failed(context: Context, reason: String) {
        lastError = reason
        SecurityDatabase.get(context).event("network", "warning", "Website watch could not start", reason)
    }

    fun identity(context: Context, uid: Int): Pair<String?, String> {
        if (uid < 0) return null to "Unknown app"
        return identities.getOrPut(uid) {
            val pm = context.packageManager
            val packages = try { pm.getPackagesForUid(uid)?.sorted().orEmpty() } catch (_: Exception) { emptyList() }
            if (packages.isEmpty()) null to when (uid) { 0 -> "Root"; 1000 -> "Android system"; 1051 -> "System DNS resolver (app not identifiable)"; 1073 -> "Network stack"; else -> "UID $uid" }
            else {
                val label = try { pm.getApplicationLabel(pm.getApplicationInfo(packages[0], 0)).toString() } catch (_: Exception) { packages[0] }
                packages[0] to if (packages.size > 1) "$label (+${packages.size - 1} sharing UID)" else label
            }
        }
    }

    @Synchronized fun record(context: Context, question: DnsQuestion?, uid: Int, action: String, rcode: Int?, addresses: List<String>, latency: Long, rule: String?) {
        val now = System.currentTimeMillis()
        val (pkg, app) = identity(context, uid)
        val domain = question?.name ?: "(unparsed query)"
        queries++; if (action == "blocked") blocked++; if (action == "failed") failed++
        question?.let { q -> threat(q.name)?.let { family ->
            // One timeline entry per domain per monitoring session, so a retrying app cannot flood the history.
            if (reportedThreats.size < 200 && reportedThreats.add(q.name)) SecurityDatabase.get(context).event("network", if (family.advanced) "danger" else "warning",
                if (family.advanced) "Contact with a known advanced-spyware server" else "Contact with a known stalkerware server",
                "$app tried to reach ${q.name}, a server used by ${family.name} (${family.kind}, listed by ${family.credit}). ${if (action == "blocked") "Tessiv blocked it." else "It was allowed because blocking known spyware servers is off."} If you opened that website yourself this can be expected; otherwise an app on this phone may be reporting to it.")
        } }
        recent.addFirst(JSONObject().put("time", now).put("domain", domain).put("type", question?.let { Dns.typeName(it.type) } ?: "?")
            .put("uid", uid).put("app", app).put("packageName", pkg ?: JSONObject.NULL).put("action", action).put("rcode", rcode ?: JSONObject.NULL)
            .put("addresses", JSONArray(addresses)).put("latency", latency).put("rule", rule ?: JSONObject.NULL))
        while (recent.size > 200) recent.removeLast()
        val key = "dns|$uid|$domain"
        val row = pending.getOrPut(key) {
            JSONObject().put("id", key).put("kind", "dns").put("domain", domain).put("uid", uid).put("app", app).put("packageName", pkg ?: JSONObject.NULL)
                .put("queries", 0L).put("blocked", 0L).put("failed", 0L).put("firstSeen", now)
        }
        row.put("queries", row.getLong("queries") + 1).put("lastSeen", now).put("lastAction", action)
        if (action == "blocked") row.put("blocked", row.getLong("blocked") + 1)
        if (action == "failed") row.put("failed", row.getLong("failed") + 1)
        if (addresses.isNotEmpty()) row.put("addresses", JSONArray(addresses))
        if (pending.size >= 2000) flush(context)
    }

    @Synchronized fun flush(context: Context) {
        if (pending.isEmpty()) return
        val rows = pending.values.toList(); pending.clear()
        try { SecurityDatabase.get(context).mergeConnections(rows) } catch (_: Exception) { /* Aggregates are best-effort history; live counters stay accurate. */ }
    }

    /** The network Tessiv's own sockets use. Tessiv excludes itself from its VPN, so this is the physical network. */
    fun underlyingNetwork(context: Context): Network? {
        val cm = context.getSystemService(ConnectivityManager::class.java)
        val active = cm.activeNetwork
        if (active != null && cm.getNetworkCapabilities(active)?.hasTransport(NetworkCapabilities.TRANSPORT_VPN) != true) return active
        @Suppress("DEPRECATION")
        return cm.allNetworks.firstOrNull { n -> cm.getNetworkCapabilities(n)?.let { it.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET) && it.hasCapability(NetworkCapabilities.NET_CAPABILITY_NOT_VPN) } == true }
    }

    /** Lookups are forwarded only to the current network's own resolvers; Tessiv never substitutes a third-party DNS provider. */
    fun resolvers(context: Context): Pair<Network?, List<InetAddress>> {
        resolverCache?.let { (time, network, servers) -> if (SystemClock.elapsedRealtime() - time < 5000) return network to servers }
        val network = underlyingNetwork(context)
        val servers = network?.let { context.getSystemService(ConnectivityManager::class.java).getLinkProperties(it)?.dnsServers }.orEmpty()
        upstream = if (servers.isEmpty()) null else servers.joinToString { it.hostAddress ?: "?" }
        resolverCache = Triple(SystemClock.elapsedRealtime(), network, servers)
        return network to servers
    }

    @Synchronized fun status(context: Context): JSONObject {
        val cm = context.getSystemService(ConnectivityManager::class.java)
        val underlying = try { underlyingNetwork(context) } catch (_: Exception) { null }
        val strict = if (Build.VERSION.SDK_INT >= 28) try { underlying?.let { cm.getLinkProperties(it)?.privateDnsServerName } } catch (_: Exception) { null } else null
        @Suppress("DEPRECATION")
        val otherVpn = !running && try { cm.allNetworks.any { cm.getNetworkCapabilities(it)?.hasTransport(NetworkCapabilities.TRANSPORT_VPN) == true } } catch (_: Exception) { false }
        if (running && upstream == null) try { resolvers(context) } catch (_: Exception) {}
        return JSONObject().put("running", running).put("startedAt", startedAt).put("queries", queries).put("blocked", blocked).put("failed", failed)
            .put("upstream", upstream ?: JSONObject.NULL).put("lastError", lastError ?: JSONObject.NULL).put("recent", JSONArray(recent.take(100)))
            .put("rules", SecurityDatabase.get(context).rules()).put("privateDnsStrict", strict ?: JSONObject.NULL).put("otherVpn", otherVpn)
            .put("attribution", Build.VERSION.SDK_INT >= 29).put("traffic", Traffic.snapshot()).put("usageAccess", Traffic.usageAccess(context))
    }
}
