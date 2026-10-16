const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const {formatBytes,protectionStatus,eventMatches,parseThreatDatabase,aggregateTraffic}=require('../src/core/security.cjs');
test('priority counts exclude informational signals and only user trust marks trusted',()=>{
 const {appPriority,reviewCount,priorityRank}=require('../src/core/security.cjs');
 const app={packageName:'fixture',findings:[{severity:'neutral',priority:'informational'}]};
 assert.equal(appPriority(app),'informational');assert.equal(reviewCount(app),0);
 assert.equal(appPriority({...app,findings:[]}),'no_findings');
 assert.equal(appPriority(app,['fixture']),'trusted');
 const high={...app,findings:[{severity:'warning',priority:'high'}]};
 assert.equal(appPriority(high),'high');assert.equal(reviewCount(high),1);
 assert.ok(priorityRank(high)>priorityRank(app));
 assert.equal(appPriority({...app,findings:[{severity:'danger'}]}),'critical');
});
test('byte formatting handles unavailable inputs and binary units',()=>{assert.equal(formatBytes(1024),'1.0 KB');assert.equal(formatBytes(0),'0 B');assert.equal(formatBytes(24*1024*1024),'24.0 MB');for(const n of [NaN,Infinity,-1])assert.equal(formatBytes(n),'Unavailable');});
test('dashboard reports DNS monitoring only while it runs and never claims full protection',()=>{for(const dnsMonitor of [false,undefined])assert.equal(protectionStatus({dnsMonitor,findings:0,lastScan:123}).title,'Monitoring Disabled');const active=protectionStatus({dnsMonitor:true,findings:0,lastScan:1});assert.equal(active.title,'DNS Monitoring Active');assert.match(active.detail,/does not certify/);assert.equal(protectionStatus({dnsMonitor:true,findings:1,lastScan:1}).title,'Attention Required');const blocking=protectionStatus({blockedApps:2,findings:0,lastScan:1});assert.equal(blocking.title,'Internet Blocker Active');assert.match(blocking.detail,/2 apps have no internet/);assert.match(blocking.detail,/does not certify/);assert.equal(protectionStatus({blockedApps:2,findings:1,lastScan:1}).title,'Attention Required');const device=protectionStatus({dnsMonitor:false,findings:0,deviceReview:2,lastScan:1});assert.equal(device.title,'Attention Required');assert.match(device.detail,/Device check/);});
test('severity and category filters remain distinct',()=>{const event={category:'applications',severity:'warning'};assert.equal(eventMatches(event,'applications'),true);assert.equal(eventMatches(event,'warning'),true);assert.equal(eventMatches(event,'critical'),false);assert.equal(eventMatches(event,'network'),false);});
test('signature database is empty by default; valid harmless fixture is accepted',()=>{assert.equal(parseThreatDatabase(fs.readFileSync('assets/threat-signatures.json','utf8')).signatures.length,0);const fixture={schemaVersion:1,databaseVersion:1,signatures:[{sha256:'a'.repeat(64),label:'Harmless unit-test fixture',source:'https://example.invalid/test-only'}]};assert.equal(parseThreatDatabase(JSON.stringify(fixture)).signatures.length,1);});
test('signature parser rejects unsupported schemas, duplicates and malformed hashes',()=>{for(const value of ['{','{"schemaVersion":2,"databaseVersion":1,"signatures":[]}',JSON.stringify({schemaVersion:1,databaseVersion:1,signatures:[{sha256:'bad'}]})])assert.throws(()=>parseThreatDatabase(value));const s={sha256:'a'.repeat(64),label:'Fixture',source:'https://example.invalid'};assert.throws(()=>parseThreatDatabase(JSON.stringify({schemaVersion:1,databaseVersion:1,signatures:[s,s]})));});
test('signature attribution rejects invalid URLs and embedded credentials',()=>{for(const source of ['https://','https://bad host','https://user:pass@example.invalid'])assert.throws(()=>parseThreatDatabase(JSON.stringify({schemaVersion:1,databaseVersion:1,signatures:[{sha256:'a'.repeat(64),label:'Harmless fixture',source}]})));});
test('aggregation rejects negative counters, floats and overflow',()=>{assert.deepEqual(aggregateTraffic([{uploaded:2,downloaded:3},{uploaded:5,downloaded:8}]),{uploaded:7,downloaded:11});for(const s of [{uploaded:-1,downloaded:0},{uploaded:1.1,downloaded:0},{uploaded:Number.MAX_SAFE_INTEGER,downloaded:0}]){if(s.uploaded===Number.MAX_SAFE_INTEGER)assert.throws(()=>aggregateTraffic([s,{uploaded:1,downloaded:0}]));else assert.throws(()=>aggregateTraffic([s]));}});

test('access state distinguishes allowed, denied, unknown and not requested',()=>{
 const {accessState,accessCounts,specialAccessScanned,ACCESS_TYPES}=require('../src/core/security.cjs');
 const app={permissions:[{name:'android.permission.CAMERA',granted:true},{name:'android.permission.RECORD_AUDIO',granted:false}],accessibilityDeclared:true,accessibilityEnabled:false,adminDeclared:true,special:[{id:'overlay',state:'allowed'},{id:'notification_listener',state:'unavailable'}]};
 assert.equal(accessState(app,'CAMERA'),'allowed');assert.equal(accessState(app,'RECORD_AUDIO'),'denied');
 assert.equal(accessState(app,'overlay'),'allowed');assert.equal(accessState(app,'notification_listener'),'unavailable');assert.equal(accessState(app,'install_apps'),null);
 assert.equal(accessState(app,'accessibility'),'denied');assert.equal(accessState(app,'admin'),'unavailable');
 assert.equal(accessState({...app,accessibilityEnabled:true},'accessibility'),'allowed');
 assert.equal(accessState({permissions:[],accessibilityDeclared:false},'accessibility'),null);
 assert.equal(accessState({permissions:[]},'overlay'),null);assert.equal(accessState(app,'nonexistent'),null);
 assert.deepEqual(accessCounts([app,{...app,special:[{id:'overlay',state:'denied'}]}],'overlay'),{allowed:1,denied:1,unavailable:0});
 assert.equal(specialAccessScanned([{permissions:[]}]),false);assert.equal(specialAccessScanned([app]),true);
 assert.equal(new Set(ACCESS_TYPES.map(t=>t.id)).size,ACCESS_TYPES.length);
 for(const t of ACCESS_TYPES)assert.ok(t.label&&t.detail&&t.settings);
});
test('integrity summary counts only known statuses',()=>{
 const {integritySummary}=require('../src/core/security.cjs');
 assert.deepEqual(integritySummary(null),{ok:0,review:0,info:0,unavailable:0,total:0});
 assert.deepEqual(integritySummary({checks:[{status:'ok'},{status:'review'},{status:'review'},{status:'unavailable'},{status:'bogus'}]}),{ok:1,review:2,info:0,unavailable:1,total:4});
});
test('traffic rates require valid monotonic counters',()=>{
 const {trafficRate,formatRate}=require('../src/core/security.cjs');
 assert.equal(trafficRate({time:0,rx:1000},{time:2000,rx:5000},'rx'),2000);
 assert.equal(trafficRate(null,{time:1,rx:1},'rx'),null);
 assert.equal(trafficRate({time:0,rx:5000},{time:1000,rx:10},'rx'),null);
 assert.equal(trafficRate({time:0,rx:null},{time:1000,rx:10},'rx'),null);
 assert.equal(trafficRate({time:5,rx:1},{time:5,rx:2},'rx'),null);
 assert.equal(formatRate(null),'—');assert.equal(formatRate(2048),'2.0 KB/s');
});

test('heat combines thermal status and battery temperature, preferring the worse reading',()=>{
 const {heatLevel}=require('../src/core/security.cjs');
 assert.equal(heatLevel({}),'unknown');assert.equal(heatLevel(),'unknown');
 assert.equal(heatLevel({temperature:31.5}),'normal');assert.equal(heatLevel({temperature:40}),'warm');
 assert.equal(heatLevel({temperature:44}),'hot');assert.equal(heatLevel({temperature:47}),'very_hot');
 assert.equal(heatLevel({thermalStatus:0}),'normal');assert.equal(heatLevel({thermalStatus:2}),'hot');assert.equal(heatLevel({thermalStatus:5}),'very_hot');
 assert.equal(heatLevel({temperature:30,thermalStatus:3}),'very_hot');assert.equal(heatLevel({temperature:43,thermalStatus:0}),'hot');
 assert.equal(heatLevel({temperature:NaN,thermalStatus:-1}),'unknown');
});
test('capacity usage rejects missing or inconsistent figures',()=>{
 const {usage}=require('../src/core/security.cjs');
 assert.deepEqual(usage(1000,250),{used:750,percent:75});
 for(const [t,f] of [[0,0],[100,200],[100,-1],[NaN,1],[100,undefined]])assert.equal(usage(t,f),null);
});

test('cache plan uses the all-apps dialog only when nothing is kept',()=>{
 const {cachePlan,parseKeep,serializeKeep}=require('../src/core/security.cjs');
 const apps=[{packageName:'a.one',cache:100},{packageName:'b.two',cache:50},{packageName:'c.three',cache:25}];
 assert.deepEqual(parseKeep(''),[]);assert.deepEqual(parseKeep('b.two, a.one,b.two,'),['b.two','a.one']);
 assert.equal(serializeKeep(['b.two','a.one','b.two']),'a.one,b.two');
 const all=cachePlan(apps,[]);assert.equal(all.mode,'all');assert.equal(all.bytes,175);assert.equal(all.keptCount,0);
 const some=cachePlan(apps,['a.one']);assert.equal(some.mode,'guided');assert.equal(some.bytes,75);assert.deepEqual(some.selected.map(a=>a.packageName),['b.two','c.three']);
 assert.equal(cachePlan(apps,apps.map(a=>a.packageName)).mode,'none');
 assert.equal(cachePlan(apps,['not.listed']).mode,'all');
});

test('spyware summary groups findings by strength of evidence and keeps trusted apps visible but uncounted',()=>{
 const {spywareSummary}=require('../src/core/security.cjs');
 const app=(pkg,ids)=>({packageName:pkg,findings:ids.map(id=>({id,severity:'warning'}))});
 const apps=[app('a.known',['stalkerware_certificate','accessibility']),app('b.fake',['repackaged']),app('c.hidden',['hidden_monitoring']),app('d.watch',['monitoring_app']),app('e.plugin',['no_icon_access']),app('f.clean',['source'])];
 const s=spywareSummary(apps);
 assert.deepEqual(s.groups.map(g=>g.id),['known','fake','hidden','monitoring','review']);
 assert.equal(s.serious,3);
 assert.deepEqual(s.groups[0].apps[0].findings.map(f=>f.id),['stalkerware_certificate']);
 assert.equal(spywareSummary(apps,['b.fake']).serious,2);
 assert.equal(spywareSummary([]).groups.length,0);
});

test('zero-click checklist reports facts, marks what only the user can check, and never claims full protection',()=>{
 const {zeroClickChecklist}=require('../src/core/security.cjs');
 const integrity={checks:[{id:'security_patch',status:'review',value:'2024-03'},{id:'screen_lock',status:'ok',value:'Secure lock set'}]};
 const day=86400000;
 const r=zeroClickChecklist({integrity,hardening:{api:29,uptime:10*day,advancedProtection:'unsupported'},apps:[],settings:{lastScan:'1'},network:{running:false}});
 const by=Object.fromEntries(r.items.map(i=>[i.id,i]));
 assert.equal(by.updates.status,'todo');assert.match(by.updates.detail,/2024-03/);
 assert.equal(by.restart.status,'todo');assert.match(by.restart.detail,/10 days/);
 assert.equal(by.advanced.status,'unavailable');assert.equal(by['2g'].status,'unavailable');
 assert.equal(by.servers.status,'todo');assert.equal(by.lock.status,'done');assert.equal(by.messaging.status,'self');
 assert.equal(r.counted,r.items.length-2);
 const good=zeroClickChecklist({integrity:{checks:[{id:'security_patch',status:'ok',value:'2026-09'},{id:'screen_lock',status:'ok'}]},hardening:{api:36,uptime:2*day,advancedProtection:'on'},apps:[],settings:{lastScan:'1',zcTwoG:'true',zcMessaging:'true'},network:{running:true}});
 assert.equal(good.done,good.items.length);
 for(const i of good.items) assert.doesNotMatch(i.detail,/fully protected|100%|guarantee/i);
 assert.equal(zeroClickChecklist({}).items.find(i=>i.id==='updates').action.route,'DeviceCheck');
});

test('dashboard areas use plain words, count only what needs a look, and never claim safety',()=>{
 const {dashboardAreas}=require('../src/core/security.cjs');
 const fresh=dashboardAreas({});
 assert.equal(fresh.headline,"Let's check your phone");assert.equal(fresh.attention,0);
 const app=(ids,sev='warning',priority='high')=>({packageName:Math.random().toString(),findings:ids.map(id=>({id,severity:sev,priority}))});
 const d=dashboardAreas({apps:[app(['stalkerware_certificate'],'danger'),app(['x'],'warning','moderate')],settings:{lastScan:'1'},integrity:{checks:[{status:'ok'},{status:'review'}]},network:{running:true},zeroClick:{items:[{status:'todo'},{status:'done'}]}});
 const by=Object.fromEntries(d.areas.map(a=>[a.id,a]));
 assert.equal(by.apps.state,'danger');assert.equal(by.spyware.state,'danger');assert.equal(by.phone.state,'warning');
 assert.equal(by.zeroclick.words,'1 step to do');assert.equal(by.internet.state,'good');
 assert.equal(d.headline,'4 things to check');
 const clear=dashboardAreas({apps:[app([])],settings:{lastScan:'1'},integrity:{checks:[{status:'ok'}]},network:{running:true},zeroClick:{items:[{status:'done'}]}});
 assert.equal(clear.headline,'All clear for now');assert.match(clear.detail,/not a guarantee/);
});
