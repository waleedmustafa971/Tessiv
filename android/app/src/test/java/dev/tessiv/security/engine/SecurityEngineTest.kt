package dev.tessiv.security.engine
import org.junit.Assert.*
import org.junit.Test
class SecurityEngineTest {
 @Test fun requestedCapabilitiesStayInformationalAndGrantsMatter() {
  val requested=setOf("android.permission.READ_SMS","android.permission.INTERNET")
  assertEquals("neutral",RiskRules.evaluate(requested,null,false,false,false).first{it.id=="sms_network"}.severity)
  assertEquals("moderate",RiskRules.evaluate(requested,null,false,false,false,setOf("android.permission.READ_SMS")).first{it.id=="sms_network"}.priority)
  assertTrue(RiskRules.evaluate(emptySet(),null,false,false,false).all{it.priority=="informational"})
  val high=RiskRules.evaluate(requested+"android.permission.SYSTEM_ALERT_WINDOW",null,false,true,false,setOf("android.permission.READ_SMS"))
  assertEquals("high",high.first{it.id=="combined_control"}.priority)
  assertTrue(high.none{it.severity=="danger"})
 }
 @Test fun scanChangesRespectBaselineAndDoNotInventUninstalls() {
  val a=org.json.JSONObject("""{"packageName":"test.app","name":"Fixture","lastUpdate":1,"version":"1","permissions":[],"certificates":[]}""")
  assertTrue(ScanChanges.compare(org.json.JSONArray(),org.json.JSONArray().put(a),false).isEmpty())
  assertEquals("New app noticed",ScanChanges.compare(org.json.JSONArray(),org.json.JSONArray().put(a),true).single().title)
  assertTrue(ScanChanges.compare(org.json.JSONArray().put(a),org.json.JSONArray(),true).isEmpty())
  assertTrue(ScanChanges.compare(org.json.JSONArray().put(a),org.json.JSONArray().put(a),true).isEmpty())
 }
 @Test fun changesExplainPermissionAndRoleObservations() {
  val before=org.json.JSONObject("""{"packageName":"test.app","name":"Fixture","version":"1","lastUpdate":1,"accessibilityEnabled":false,"permissions":[{"name":"android.permission.RECORD_AUDIO","granted":false}]}""")
  val after=org.json.JSONObject(before.toString()).put("accessibilityEnabled",true).put("permissions",org.json.JSONArray("""[{"name":"android.permission.RECORD_AUDIO","granted":true}]"""))
  val events=ScanChanges.compare(org.json.JSONArray().put(before),org.json.JSONArray().put(after),true)
  assertEquals(2,events.size);assertTrue(events.all{it.category=="privacy"})
  assertTrue(events.first().detail.contains("Record audio: asked for, not allowed → allowed"))
  assertTrue(events.all{it.detail.contains("between checks")})
  val legacy=org.json.JSONObject(before.toString());legacy.remove("accessibilityEnabled")
  assertTrue(ScanChanges.compare(org.json.JSONArray().put(legacy),org.json.JSONArray().put(before),true).isEmpty())
 }
 @Test fun riskExplanationsRemainHeuristic() {
  val findings=RiskRules.evaluate(setOf("android.permission.RECORD_AUDIO","android.permission.READ_CONTACTS"),"com.android.vending",false,false,false)
  assertEquals(1,findings.size);assertEquals("audio_contacts",findings[0].id)
  assertTrue(findings[0].explanation.contains("microphone"));assertTrue(findings[0].recommendation.contains("does not mean the app is harmful"))
 }
 @Test fun unknownInstallerIsUnknownInsteadOfAccusingSideloading() {
  val findings=RiskRules.evaluate(emptySet(),null,false,false,false)
  assertTrue(findings.single().explanation.contains("unavailable"))
  assertTrue(RiskRules.evaluate(emptySet(),null,true,false,false).isEmpty())
 }
 @Test fun sensitiveSignalsAreIndependent() {
  val findings=RiskRules.evaluate(setOf("android.permission.READ_SMS","android.permission.INTERNET"),"com.android.vending",false,true,true)
  assertEquals(setOf("sms_network","accessibility","administrator"),findings.map{it.id}.toSet())
 }
 @Test fun malformedPacketsAreRejectedWithoutThrowing() {
  for(size in 0..64) assertNull(PacketParser.parse(ByteArray(size)))
  val bad=ByteArray(20);bad[0]=0x45;bad[2]=0;bad[3]=99;assertNull(PacketParser.parse(bad))
 }
 @Test fun ipv4UdpDestinationParsedAndFragmentsRejected() {
  val packet=ByteArray(28);packet[0]=0x45;packet[3]=28;packet[9]=17;packet[16]=1;packet[17]=2;packet[18]=3;packet[19]=4;packet[23]=53;packet[25]=8
  val metadata=PacketParser.parse(packet)!!;assertEquals("1.2.3.4",metadata.destination);assertEquals(53,metadata.port);assertEquals(17,metadata.protocol)
  packet[6]=0x20;assertNull(PacketParser.parse(packet))
 }
 @Test fun ipv6UdpSupportedAndExtensionHeadersUnavailable() {
  val packet=ByteArray(48);packet[0]=0x60;packet[5]=8;packet[6]=17;packet[39]=1;packet[43]=53;packet[45]=8
  assertEquals(6,PacketParser.parse(packet)!!.version);packet[6]=0;assertNull(PacketParser.parse(packet))
 }
 @Test fun firewallNumericMatchingNeverAcceptsHostnames() {
  assertTrue(FirewallMatcher.matches("1.2.3.4","1.2.3.4"));assertFalse(FirewallMatcher.matches("1.2.3.4","1.2.3.5"));assertNull(FirewallMatcher.canonicalIp("example.com"));assertNull(FirewallMatcher.canonicalIp("999.1.2.3"));assertNull(FirewallMatcher.canonicalIp("::1%wlan0"));assertTrue(FirewallMatcher.matches("::1","0:0:0:0:0:0:0:1"))
 }
 @Test fun uploadThresholdCoalescesAndResetsWindows() {
  val rule=UploadThreshold(100,1000);assertFalse(rule.observe(0,50));assertTrue(rule.observe(100,50));assertFalse(rule.observe(200,100));assertTrue(rule.observe(1000,100));assertFalse(rule.observe(1100,1))
 }
 @Test fun uploadThresholdDoesNotOverflow() { val rule=UploadThreshold(Long.MAX_VALUE,1000);assertFalse(rule.observe(0,Long.MAX_VALUE-1));assertTrue(rule.observe(1,10)) }
 @Test fun signatureParsingAndMatchingUsesOnlyHarmlessTestValues() {
  val hash="a".repeat(64)
  val db=ThreatDatabase.parse("""{"schemaVersion":1,"databaseVersion":1,"signatures":[{"sha256":"$hash","label":"Harmless test fixture","source":"https://example.invalid/test"}]}""")
  assertEquals("Harmless test fixture",db.match(hash)!!.label);assertNull(db.match("b".repeat(64)))
  assertTrue(ThreatDatabase.parse("""{"schemaVersion":1,"databaseVersion":1,"signatures":[]}""").signatures.isEmpty())
 }
 @Test fun malformedThreatDatabaseFailsClosed() {
  for(input in listOf("{}","{","""{"schemaVersion":2,"databaseVersion":1,"signatures":[]}""","""{"schemaVersion":1,"databaseVersion":1,"signatures":[{"sha256":"bad","label":"Test","source":"http://example.invalid"}]}""")) {
   try { ThreatDatabase.parse(input);fail("Accepted invalid database") } catch(_:IllegalArgumentException) {} catch(_:org.json.JSONException) {}
  }
 }
}
