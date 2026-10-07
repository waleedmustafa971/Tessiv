import assert from 'node:assert/strict';
import {readFileSync, existsSync} from 'node:fs';
import {resolve} from 'node:path';
import {createHash} from 'node:crypto';
const root=resolve(import.meta.dirname,'dist');
const html=readFileSync(resolve(root,'index.html'),'utf8');
for(const path of ['styles.css','app.js','logo.svg','release.json']) assert(existsSync(resolve(root,path)),path);
for(const id of ['main','features','principles','download']) assert(html.includes(`id="${id}"`));
assert(html.includes('Illustrative interface'));
assert(html.includes('not included in the current release'));
const release=JSON.parse(readFileSync(resolve(root,'release.json'),'utf8'));
if(release.verified){const apk=readFileSync(resolve(root,release.file));assert.equal(apk.length,release.bytes);assert.equal(createHash('sha256').update(apk).digest('hex'),release.sha256);}
console.log('Landing assets, navigation, honest capability copy, and release integrity passed.');
