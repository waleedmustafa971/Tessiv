package dev.tessiv.security.engine
import org.junit.Assert.*
import org.junit.Test
class SecurityEngineTest {
 @Test fun riskExplanationsRemainHeuristic() {
  val findings=RiskRules.evaluate(setOf("android.permission.RECORD_AUDIO","android.permission.READ_CONTACTS"),"com.android.vending",false,false,false)
  assertEquals(1,findings.size);assertEquals("audio_contacts",findings[0].id)
  assertTrue(findings[0].explanation.contains("microphone"));assertTrue(findings[0].recommendation.contains("does not establish malware"))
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
