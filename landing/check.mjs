import assert from 'node:assert/strict';
import {readFileSync, existsSync} from 'node:fs';
import {resolve} from 'node:path';
import {createHash} from 'node:crypto';
import {runInNewContext} from 'node:vm';
// Default: the repository copy, whose download stays disabled. --site: the assembled deploy folder, which must carry a verified APK.
const site=process.argv.includes('--site');
const root=resolve(import.meta.dirname,site?'.site':'dist');
const html=readFileSync(resolve(root,'index.html'),'utf8');
for(const path of ['styles.css','app.js','logo.svg','release.json']) assert(existsSync(resolve(root,path)),path);
for(const id of ['main','features','principles','download','film','app-audit','device-check','special-access','background-watch','dns-monitor','network-insight','cache-cleaner','live-status','ai-analyst','local-record','ai','guide','whats-new','scam-check','internet-blocker','image-check','spyware-check','zero-click']) assert(html.includes(`id="${id}"`));
assert(html.includes('Illustrative interface'));
for (const phrase of ['connection-level firewall', 'Play Protect', 'app-private storage', 'Gemma 4 E2B', 'Gemma 3 1B', 'App data is never cleared', '12 access types', 'Pilot version 0.5.0', 'No app can stop every zero-click attack', 'not a guarantee', 'never opens links', 'Check for scams', 'not yet a full connection firewall', 'No registration', 'Google Play', 'There is no Tessiv server', 'Download model']) assert(html.includes(phrase), phrase);
assert(!/(?:src|href)="https?:\/\//.test(html), 'No external website assets');
// Public pages describe devices generically (Android version, RAM), never the test phones' make or model.
for (const text of [html, readFileSync(resolve(root,'media/tessiv-film.vtt'),'utf8')]) assert(!/xiaomi|redmi|poco|hyperos|miui|24117|m2004/i.test(text), 'No phone brand or model on the website');
assert(html.includes('aria-disabled="true" tabindex="-1"'));
assert.match(html, /<section class="film"[^>]* hidden>/);
assert.match(html, /<video[^>]*poster="media\/tessiv-film-poster.jpg"[^>]*controls playsinline/);
assert.match(html, /<track[^>]*src="media\/tessiv-film.vtt"[^>]*kind="captions" srclang="en"[^>]*>/);
assert(!/<track[^>]*default/.test(html), "film captions are burned in; the VTT track must not also show by default");
assert(html.includes('src="media/tessiv-film.mp4"'));
const script=readFileSync(resolve(root,'app.js'),'utf8');
// Missing media stays hidden; loaded media appears; either error hides it again.
for (const readyState of [0, 2]) {
  const listeners={}; const sourceListeners={}; const film={hidden:true};
  const video={readyState,error:null,addEventListener:(event,handler)=>listeners[event]=handler,querySelector:()=>({addEventListener:(event,handler)=>sourceListeners[event]=handler})};
  runInNewContext(script, {window:{matchMedia:()=>({matches:true})},document:{getElementById:id=>id==='film'?film:video},fetch:()=>Promise.resolve({ok:true,json:()=>Promise.resolve({verified:false})})});
  assert.equal(film.hidden, readyState < 2);
  listeners.loadeddata(); assert.equal(film.hidden,false);
  listeners.error(); assert.equal(film.hidden,true);
  listeners.loadeddata(); sourceListeners.error(); assert.equal(film.hidden,true);
}
const release=JSON.parse(readFileSync(resolve(root,'release.json'),'utf8'));
if(!site) assert.deepEqual(release,{version:'0.5.0',verified:false}, 'The repository copy keeps the download disabled; build-site.ps1 enables it in .site');
else {
  assert.equal(release.verified,true,'The deployed site must carry a verified APK');
  assert(html.includes(`Pilot version ${release.version}`) && html.includes(`Version ${release.version} `), 'The page must name the version of the APK it offers');
}
if(release.verified){const apk=readFileSync(resolve(root,release.file));assert.equal(apk.length,release.bytes);assert.equal(createHash('sha256').update(apk).digest('hex'),release.sha256);}
console.log('Landing assets, navigation, honest capability copy, and release integrity passed.');
