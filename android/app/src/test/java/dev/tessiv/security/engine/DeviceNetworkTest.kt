package dev.tessiv.security.engine
import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test
import java.io.ByteArrayOutputStream
import java.security.cert.CertificateFactory
import java.security.cert.X509Certificate
import java.time.LocalDate

class DeviceNetworkTest {
 // Minimal DER encoder for building attestation fixtures.
 private fun tlv(tag: ByteArray, content: ByteArray): ByteArray {
  val out=ByteArrayOutputStream(); out.write(tag)
  if(content.size<128) out.write(content.size) else if(content.size<256) { out.write(0x81); out.write(content.size) } else { out.write(0x82); out.write(content.size ushr 8); out.write(content.size and 255) }
  out.write(content); return out.toByteArray()
 }
 private fun seq(vararg parts: ByteArray) = tlv(byteArrayOf(0x30), parts.fold(ByteArray(0)) { a, b -> a + b })
 private fun int(v: Long) = tlv(byteArrayOf(0x02), if(v<128) byteArrayOf(v.toByte()) else java.math.BigInteger.valueOf(v).toByteArray())
 private fun enum(v: Int) = tlv(byteArrayOf(0x0a), byteArrayOf(v.toByte()))
 private fun octets(b: ByteArray) = tlv(byteArrayOf(0x04), b)
 private fun bool(v: Boolean) = tlv(byteArrayOf(0x01), byteArrayOf(if(v) -1 else 0))
 // Context-specific constructed tag in high-tag-number form, e.g. [704] -> BF 85 40.
 private fun explicit(tag: Int, inner: ByteArray): ByteArray {
  val t=if(tag<31) byteArrayOf((0xa0 or tag).toByte()) else if(tag<128) byteArrayOf(0xbf.toByte(), tag.toByte()) else byteArrayOf(0xbf.toByte(), (0x80 or (tag ushr 7)).toByte(), (tag and 0x7f).toByte())
  return tlv(t, inner)
 }
 private fun keyDescription(level: Int, locked: Boolean, state: Int, osPatch: Long=202509, challenge: ByteArray="tessiv".toByteArray()) = seq(
  int(300), enum(level), int(300), enum(level), octets(challenge), octets(ByteArray(0)),
  seq(),
  seq(explicit(704, seq(octets(ByteArray(32)), bool(locked), enum(state), octets(ByteArray(32)))), explicit(706, int(osPatch)), explicit(718, int(20250905)), explicit(719, int(20250905))),
 )

 @Test fun attestationRecordParsesRootOfTrustAndPatchLevels() {
  val record=Attestation.parseExtension(octets(keyDescription(Attestation.TRUSTED_ENVIRONMENT,true,Attestation.VERIFIED)))
  assertEquals(300L,record.attestationVersion);assertEquals(Attestation.TRUSTED_ENVIRONMENT,record.securityLevel)
  assertTrue(record.rootOfTrust!!.deviceLocked);assertEquals(Attestation.VERIFIED,record.rootOfTrust!!.verifiedBootState)
  assertEquals(202509L,record.osPatchLevel);assertEquals(20250905L,record.bootPatchLevel)
  assertArrayEquals("tessiv".toByteArray(),record.challenge)
 }
 @Test fun softwareAttestationNeverYieldsRootOfTrust() {
  assertNull(Attestation.parse(keyDescription(Attestation.SOFTWARE,true,Attestation.VERIFIED)).rootOfTrust)
 }
 @Test fun malformedDerIsRejected() {
  val good=keyDescription(Attestation.TRUSTED_ENVIRONMENT,true,Attestation.VERIFIED)
  for(cut in listOf(1,5,good.size/2,good.size-1)) assertThrows(IllegalArgumentException::class.java) { Attestation.parse(good.copyOf(cut)) }
  assertThrows(IllegalArgumentException::class.java) { Der.read(byteArrayOf(0x30,0x80.toByte())) }
  assertThrows(IllegalArgumentException::class.java) { Attestation.parse(seq(int(1))) }
 }
 @Test fun googleRootKeyIsPinnedAndSelfSignedChainVerifies() {
  val root=CertificateFactory.getInstance("X.509").generateCertificate(GOOGLE_RSA_ROOT_2022.byteInputStream()) as X509Certificate
  assertTrue(Attestation.spkiPin(root) in Attestation.ROOT_KEY_PINS)
  assertFalse(Attestation.verifyChain(listOf(root)).signaturesValid)
  val chain=Attestation.verifyChain(listOf(root,root))
  assertTrue(chain.signaturesValid);assertTrue(chain.anchoredToGoogle);assertTrue(chain.reason.contains("Revocation"))
 }

 private val today=LocalDate.of(2026,10,7)
 private fun status(checks: List<IntegrityCheck>, id: String)=checks.single{it.id==id}.status
 @Test fun integrityChecksDistinguishReviewFromUnavailable() {
  val checks=IntegrityRules.evaluate(IntegrityFacts(screenLock=false,usbDebugging=true,securityPatch="2026-09-05",userCertificates=listOf("Corp CA"),proxy=""),today)
  assertEquals("review",status(checks,"screen_lock"));assertEquals("review",status(checks,"usb_debugging"));assertEquals("ok",status(checks,"security_patch"))
  assertEquals("review",status(checks,"user_ca"));assertEquals("ok",status(checks,"proxy"))
  assertEquals("unavailable",status(checks,"encryption"));assertEquals("unavailable",status(checks,"verified_boot"));assertEquals("unavailable",status(checks,"play_protect"))
  assertTrue(checks.none{it.status=="ok" && it.value=="Unavailable"})
  assertEquals("review",status(IntegrityRules.evaluate(IntegrityFacts(securityPatch="2025-11-01"),today),"security_patch"))
  assertEquals("info",status(IntegrityRules.evaluate(IntegrityFacts(securityPatch="2026-05-01"),today),"security_patch"))
  assertEquals("unavailable",status(IntegrityRules.evaluate(IntegrityFacts(securityPatch="not-a-date"),today),"security_patch"))
 }
 @Test fun verifiedBootRequiresAnchoredHardwareAttestation() {
  val record=Attestation.parse(keyDescription(Attestation.TRUSTED_ENVIRONMENT,true,Attestation.VERIFIED))
  val anchored=ChainResult(true,true,"ok.")
  assertEquals("ok",status(IntegrityRules.evaluate(IntegrityFacts(attestation=record,chain=anchored),today),"verified_boot"))
  assertEquals("unavailable",status(IntegrityRules.evaluate(IntegrityFacts(attestation=record,chain=ChainResult(true,false,"unknown root.")),today),"verified_boot"))
  assertEquals("review",status(IntegrityRules.evaluate(IntegrityFacts(attestation=record,chain=ChainResult(false,false,"broken.")),today),"verified_boot"))
  val unlocked=Attestation.parse(keyDescription(Attestation.TRUSTED_ENVIRONMENT,false,Attestation.UNVERIFIED))
  assertEquals("review",status(IntegrityRules.evaluate(IntegrityFacts(attestation=unlocked,chain=anchored),today),"verified_boot"))
  val custom=Attestation.parse(keyDescription(Attestation.STRONGBOX,true,Attestation.SELF_SIGNED))
  assertEquals("info",status(IntegrityRules.evaluate(IntegrityFacts(attestation=custom,chain=anchored),today),"verified_boot"))
  val consistent=IntegrityRules.evaluate(IntegrityFacts(securityPatch="2025-09-05",attestation=record,chain=anchored),today)
  assertEquals("ok",status(consistent,"patch_consistency"))
 }
 @Test fun integrityComparisonReportsTransitionsButNotNetworkNoise() {
  val before=IntegrityRules.evaluate(IntegrityFacts(usbDebugging=false,vpn="none",userCertificates=emptyList()),today)
  val after=IntegrityRules.evaluate(IntegrityFacts(usbDebugging=true,vpn="other",userCertificates=listOf("Unknown CA")),today)
  val old=JSONArray().apply{before.forEach{put(it.json())}}
  val changes=IntegrityRules.compare(old,after)
  assertEquals(setOf("Phone setting changed: Computer control over USB","Phone setting changed: Extra security certificates"),changes.map{it.title}.toSet())
  assertTrue(changes.all{it.severity=="warning" && it.category=="system"})
  assertTrue(IntegrityRules.compare(null,after).isEmpty())
  assertTrue(IntegrityRules.compare(JSONArray().apply{after.forEach{put(it.json())}},after).isEmpty())
 }

 @Test fun specialAccessModesFollowAndroidSemantics() {
  assertEquals("allowed",SpecialAccess.resolve(SpecialAccess.MODE_ALLOWED,false))
  assertEquals("allowed",SpecialAccess.resolve(SpecialAccess.MODE_FOREGROUND,false))
  assertEquals("denied",SpecialAccess.resolve(SpecialAccess.MODE_IGNORED,true))
  assertEquals("allowed",SpecialAccess.resolve(SpecialAccess.MODE_DEFAULT,true));assertEquals("denied",SpecialAccess.resolve(SpecialAccess.MODE_DEFAULT,false))
  assertEquals("unavailable",SpecialAccess.resolve(null,true))
  assertEquals(setOf("com.a","com.b"),SpecialAccess.enabledPackages("com.a/.Listener:com.b/com.b.L"))
  assertTrue(SpecialAccess.enabledPackages(null).isEmpty())
 }
 @Test fun specialAccessRaisesPriorityOnlyWhenAllowed() {
  val perms=setOf("android.permission.REQUEST_INSTALL_PACKAGES")
  assertEquals("informational",RiskRules.evaluate(perms,PLAY,false,false,false).single{it.id=="installer"}.priority)
  assertEquals("moderate",RiskRules.evaluate(perms,PLAY,false,false,false,special=mapOf("install_apps" to "allowed")).single{it.id=="installer"}.priority)
  assertEquals("informational",RiskRules.evaluate(perms,null,true,false,false,special=mapOf("install_apps" to "allowed")).single{it.id=="installer"}.priority)
  assertEquals("moderate",RiskRules.evaluate(emptySet(),PLAY,false,false,false,special=mapOf("notification_listener" to "allowed")).single().priority)
  val sideloaded=RiskRules.evaluate(emptySet(),"com.example.store",false,true,false,special=mapOf("overlay" to "allowed"))
  assertEquals("high",sideloaded.single{it.id=="sideload_control"}.priority)
  assertTrue(RiskRules.evaluate(emptySet(),PLAY,false,true,false,special=mapOf("overlay" to "allowed")).none{it.id=="sideload_control"})
  assertTrue(RiskRules.evaluate(emptySet(),null,true,true,false,special=mapOf("overlay" to "allowed")).none{it.id=="sideload_control"})
 }
 @Test fun scanChangesReportSpecialAccessAndConfirmedRemovals() {
  val before=JSONObject("""{"packageName":"test.app","name":"Fixture","version":"1","lastUpdate":1,"permissions":[],"special":[{"id":"overlay","state":"denied"},{"id":"notification_listener","state":"unavailable"}]}""")
  val after=JSONObject(before.toString()).put("special",JSONArray("""[{"id":"overlay","state":"allowed"},{"id":"notification_listener","state":"allowed"}]"""))
  val events=ScanChanges.compare(JSONArray().put(before),JSONArray().put(after),true)
  assertEquals(1,events.size);assertEquals("warning",events.single().severity);assertTrue(events.single().detail.contains("Draw over other apps: not allowed → allowed"))
  val legacy=JSONObject(before.toString());legacy.remove("special")
  assertTrue(ScanChanges.compare(JSONArray().put(legacy),JSONArray().put(after),true).isEmpty())
  assertTrue(ScanChanges.compare(JSONArray().put(before),JSONArray(),true).isEmpty())
  assertEquals("App removed",ScanChanges.compare(JSONArray().put(before),JSONArray(),true,setOf("test.app")).single().title)
 }

 private fun query(name: String, type: Int=1, id: Int=0x1234): ByteArray {
  val out=ByteArrayOutputStream()
  out.write(byteArrayOf((id ushr 8).toByte(),id.toByte(),0x01,0x00,0,1,0,0,0,0,0,1))
  name.split('.').forEach{ out.write(it.length); out.write(it.toByteArray()) }
  out.write(byteArrayOf(0,(type ushr 8).toByte(),type.toByte(),0,1))
  out.write(byteArrayOf(0,0,41,16,0,0,0,0,0,0,0)) // EDNS OPT record
  return out.toByteArray()
 }
 @Test fun dnsQuestionsParseAndRefusalsKeepOnlyTheQuestion() {
  val q=query("Mail.Example.COM",28)
  val question=Dns.question(q)!!
  assertEquals("mail.example.com",question.name);assertEquals(28,question.type);assertEquals(0x1234,question.id)
  val refusal=Dns.refusal(q,question,Dns.NXDOMAIN)
  assertEquals(question.end,refusal.size);assertEquals(0x81,refusal[2].toInt() and 255);assertEquals(0x83,refusal[3].toInt() and 255)
  assertEquals(0,refusal[11].toInt());assertEquals(1,refusal[5].toInt())
  val response=Dns.answer(refusal,0x1234)!!;assertEquals(Dns.NXDOMAIN,response.rcode);assertTrue(response.addresses.isEmpty())
  assertNull(Dns.answer(refusal,0x9999))
  val notQuery=q.copyOf();notQuery[2]=0x81.toByte();assertNull(Dns.question(notQuery))
  for(size in 0 until q.size-11) assertNull(Dns.question(q.copyOf(size)))
 }
 @Test fun dnsAnswersFollowCompressionWithinBounds() {
  val q=query("example.com")
  val question=Dns.question(q)!!
  val out=ByteArrayOutputStream()
  out.write(q,0,question.end);val r=out.toByteArray();r[2]=0x81.toByte();r[3]=0x80.toByte();r[7]=2
  val answers=ByteArrayOutputStream()
  answers.write(byteArrayOf(0xc0.toByte(),12,0,1,0,1,0,0,0,60,0,4,93.toByte(),(184).toByte(),(216).toByte(),34))
  answers.write(byteArrayOf(0xc0.toByte(),12,0,28,0,1,0,0,0,60,0,16)+ByteArray(15)+byteArrayOf(1))
  val parsed=Dns.answer(r+answers.toByteArray(),0x1234)!!
  assertEquals(listOf("93.184.216.34","0:0:0:0:0:0:0:1"),parsed.addresses);assertEquals(2,parsed.answers)
  val loop=r+byteArrayOf(0xc0.toByte(),12,0,1,0,1,0,0,0,60,0,40)
  assertTrue(Dns.answer(loop,0x1234)!!.addresses.isEmpty())
 }
 @Test fun domainRulesNormalizeAndMatchSubdomainsOnly() {
  assertEquals("tracker.example",Dns.normalizeDomain(" *.Tracker.Example. "))
  for(bad in listOf("","1.2.3.4","bad..example","-x.example","a".repeat(64)+".com","exa mple.com")) assertNull(bad,Dns.normalizeDomain(bad))
  assertTrue(Dns.matches("ads.tracker.example","tracker.example"));assertTrue(Dns.matches("tracker.example","tracker.example"))
  assertFalse(Dns.matches("eviltracker.example","tracker.example"))
 }
 @Test fun udpRepliesRoundTripWithValidChecksums() {
  val payload=query("example.com")
  for((version,src,dst) in listOf(Triple(4,byteArrayOf(10,111,222.toByte(),2),byteArrayOf(10,111,222.toByte(),1)),Triple(6,ByteArray(16){it.toByte()},ByteArray(16){(15-it).toByte()}))) {
   val packet=IpPackets.buildUdp(version,src,dst,53,40000,payload)
   val parsed=IpPackets.udp(packet)!!
   assertEquals(version,parsed.version);assertArrayEquals(src,parsed.source);assertArrayEquals(dst,parsed.destination)
   assertEquals(53,parsed.sourcePort);assertEquals(40000,parsed.destinationPort);assertArrayEquals(payload,parsed.payload)
   if(version==4) assertEquals(0,IpPackets.checksum(packet.copyOfRange(0,20)))
   val udp=packet.copyOfRange(if(version==4) 20 else 40,packet.size)
   val pseudo=if(version==4) src+dst+byteArrayOf(0,17,(udp.size ushr 8).toByte(),udp.size.toByte()) else src+dst+byteArrayOf(0,0,(udp.size ushr 8).toByte(),udp.size.toByte(),0,0,0,17)
   assertEquals(0,IpPackets.checksum(pseudo+udp))
  }
  assertNull(IpPackets.udp(ByteArray(10)))
 }
 @Test fun tcpToMonitorAddressIsResetAndResetsAreNeverAnswered() {
  val syn=ByteArray(40);syn[0]=0x45;syn[3]=40;syn[9]=6
  byteArrayOf(10,111,222.toByte(),1).copyInto(syn,12);byteArrayOf(10,111,222.toByte(),2).copyInto(syn,16)
  syn[20]=0x9c.toByte();syn[21]=0x40;syn[23]=53;syn[24]=0;syn[25]=0;syn[26]=0;syn[27]=100;syn[32]=0x50;syn[33]=IpPackets.SYN.toByte()
  val segment=IpPackets.tcp(syn)!!
  val reset=IpPackets.tcp(IpPackets.buildReset(segment)!!)!!
  assertEquals(IpPackets.RST or IpPackets.ACK,reset.flags);assertEquals(101L,reset.acknowledgement);assertEquals(40000,reset.destinationPort);assertEquals(53,reset.sourcePort)
  assertNull(IpPackets.buildReset(segment.copy(flags=IpPackets.RST)))
  val withAck=IpPackets.tcp(IpPackets.buildReset(segment.copy(flags=IpPackets.ACK,acknowledgement=777))!!)!!
  assertEquals(IpPackets.RST,withAck.flags);assertEquals(777L,withAck.sequence)
 }

 companion object {
  private const val PLAY="com.android.vending"
  // Google hardware attestation root (RSA, 2022-2042) from developer.android.com/privacy-and-security/security-key-attestation.
  private val GOOGLE_RSA_ROOT_2022="""-----BEGIN CERTIFICATE-----
MIIFHDCCAwSgAwIBAgIJAPHBcqaZ6vUdMA0GCSqGSIb3DQEBCwUAMBsxGTAXBgNV
BAUTEGY5MjAwOWU4NTNiNmIwNDUwHhcNMjIwMzIwMTgwNzQ4WhcNNDIwMzE1MTgw
NzQ4WjAbMRkwFwYDVQQFExBmOTIwMDllODUzYjZiMDQ1MIICIjANBgkqhkiG9w0B
AQEFAAOCAg8AMIICCgKCAgEAr7bHgiuxpwHsK7Qui8xUFmOr75gvMsd/dTEDDJdS
Sxtf6An7xyqpRR90PL2abxM1dEqlXnf2tqw1Ne4Xwl5jlRfdnJLmN0pTy/4lj4/7
tv0Sk3iiKkypnEUtR6WfMgH0QZfKHM1+di+y9TFRtv6y//0rb+T+W8a9nsNL/ggj
nar86461qO0rOs2cXjp3kOG1FEJ5MVmFmBGtnrKpa73XpXyTqRxB/M0n1n/W9nGq
C4FSYa04T6N5RIZGBN2z2MT5IKGbFlbC8UrW0DxW7AYImQQcHtGl/m00QLVWutHQ
oVJYnFPlXTcHYvASLu+RhhsbDmxMgJJ0mcDpvsC4PjvB+TxywElgS70vE0XmLD+O
JtvsBslHZvPBKCOdT0MS+tgSOIfga+z1Z1g7+DVagf7quvmag8jfPioyKvxnK/Eg
sTUVi2ghzq8wm27ud/mIM7AY2qEORR8Go3TVB4HzWQgpZrt3i5MIlCaY504LzSRi
igHCzAPlHws+W0rB5N+er5/2pJKnfBSDiCiFAVtCLOZ7gLiMm0jhO2B6tUXHI/+M
RPjy02i59lINMRRev56GKtcd9qO/0kUJWdZTdA2XoS82ixPvZtXQpUpuL12ab+9E
aDK8Z4RHJYYfCT3Q5vNAXaiWQ+8PTWm2QgBR/bkwSWc+NpUFgNPN9PvQi8WEg5Um
AGMCAwEAAaNjMGEwHQYDVR0OBBYEFDZh4QB8iAUJUYtEbEf/GkzJ6k8SMB8GA1Ud
IwQYMBaAFDZh4QB8iAUJUYtEbEf/GkzJ6k8SMA8GA1UdEwEB/wQFMAMBAf8wDgYD
VR0PAQH/BAQDAgIEMA0GCSqGSIb3DQEBCwUAA4ICAQB8cMqTllHc8U+qCrOlg3H7
174lmaCsbo/bJ0C17JEgMLb4kvrqsXZs01U3mB/qABg/1t5Pd5AORHARs1hhqGIC
W/nKMav574f9rZN4PC2ZlufGXb7sIdJpGiO9ctRhiLuYuly10JccUZGEHpHSYM2G
tkgYbZba6lsCPYAAP83cyDV+1aOkTf1RCp/lM0PKvmxYN10RYsK631jrleGdcdkx
oSK//mSQbgcWnmAEZrzHoF1/0gso1HZgIn0YLzVhLSA/iXCX4QT2h3J5z3znluKG
1nv8NQdxei2DIIhASWfu804CA96cQKTTlaae2fweqXjdN1/v2nqOhngNyz1361mF
mr4XmaKH/ItTwOe72NI9ZcwS1lVaCvsIkTDCEXdm9rCNPAY10iTunIHFXRh+7KPz
lHGewCq/8TOohBRn0/NNfh7uRslOSZ/xKbN9tMBtw37Z8d2vvnXq/YWdsm1+JLVw
n6yYD/yacNJBlwpddla8eaVMjsF6nBnIgQOf9zKSe06nSTqvgwUHosgOECZJZ1Eu
zbH4yswbt02tKtKEFhx+v+OTge/06V+jGsqTWLsfrOCNLuA8H++z+pUENmpqnnHo
vaI47gC+TNpkgYGkkBT6B/m/U01BuOBBTzhIlMEZq9qkDWuM2cA5kW5V3FJUcfHn
w1IdYIg2Wxg7yHcQZemFQg==
-----END CERTIFICATE-----"""
 }
}
