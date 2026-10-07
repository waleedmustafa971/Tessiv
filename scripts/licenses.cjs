const fs = require('node:fs');
const path = require('node:path');
const pkg = JSON.parse(fs.readFileSync('package.json','utf8'));
let text = '';
for (const name of Object.keys(pkg.dependencies)) {
  const root = path.join('node_modules',name);
  const file = ['LICENSE','LICENSE.md','LICENSE.txt'].find(f=>fs.existsSync(path.join(root,f)));
  if(file) text += `\n\n${name}\n${fs.readFileSync(path.join(root,file),'utf8')}`;
}
text += '\n\nAndroidX / Kotlin — Apache License 2.0\n';
text += fs.readFileSync('node_modules/typescript/LICENSE.txt','utf8');
text += '\n\nHermes — MIT; Meta Platforms and contributors. Hermes binary notices must be verified from the resolved AAR before distribution.\n';
fs.writeFileSync('assets/licenses.json',JSON.stringify({text}));
fs.writeFileSync('THIRD_PARTY_NOTICES.md','# Third party license texts\n'+text);
console.log('Bundled direct library licenses and Apache 2.0 terms. Final artifact license audit remains pending.');
