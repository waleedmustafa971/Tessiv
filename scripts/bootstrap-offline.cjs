// Recovery for this machine's blocked package downloads. Copies packages, never app source or secrets.
// The generated lock records the actual installed package versions; normal machines should use npm ci.
const fs = require('node:fs');
const path = require('node:path');
const workspace = path.resolve(__dirname, '..');
const sources = [
 'C:/Users/Waleed/AppData/Local/npm-cache/_npx/7930a8670f922cdb/node_modules',
 'C:/Users/Waleed/AppData/Local/npm-cache/_npx/2788f5fbd47acb89/node_modules',
 'D:/React Projects/new project/mobile/node_modules',
 'D:/React Projects/PrimeTech2-android/node_modules',
 'D:/tagline/node_modules',
];
const runtime = ['react','react-native','@react-navigation/native','@react-navigation/bottom-tabs','@react-navigation/native-stack','react-native-gesture-handler','react-native-reanimated','react-native-worklets','react-native-svg','react-native-safe-area-context','react-native-screens'];
const dev = ['@react-native-community/cli','@react-native-community/cli-platform-android','@react-native-community/cli-platform-ios','@react-native/babel-preset','@react-native/metro-config','@react-native/typescript-config','@react-native/codegen','@react-native/gradle-plugin','@babel/core','@babel/runtime','typescript','@types/react','jest','react-test-renderer'];
const copied = new Map(); const missing = new Set();
function install(name, parent) {
 if(copied.has(name)) return copied.get(name);
 const probes = [...(parent ? [path.join(parent,'node_modules')] : []), ...sources];
 let dir = probes.map(p=>path.join(p,name)).find(p=>fs.existsSync(path.join(p,'package.json')));
 if(!dir) {missing.add(name);return;}
 const pkg=JSON.parse(fs.readFileSync(path.join(dir,'package.json'),'utf8'));
 copied.set(name,pkg);
 fs.cpSync(dir,path.join(workspace,'node_modules',name),{recursive:true, dereference:true, filter:p=>!p.split(path.sep).includes('.git')});
 for(const dep of Object.keys({...pkg.dependencies,...pkg.peerDependencies})) install(dep,dir);
 return pkg;
}
for(const name of [...runtime,...dev]) install(name);
const pkg=JSON.parse(fs.readFileSync(path.join(workspace,'package.json')));
// Preserve declared version pins: recovery must never silently downgrade the manifest.
for(const [list,key] of [[runtime,'dependencies'],[dev,'devDependencies']]) for(const n of list) if(copied.has(n) && !pkg[key][n]) pkg[key][n]=copied.get(n).version;
fs.writeFileSync(path.join(workspace,'package.json'),JSON.stringify(pkg,null,2)+'\n');
fs.mkdirSync(path.join(workspace,'artifacts'),{recursive:true});
fs.writeFileSync(path.join(workspace,'artifacts','offline-dependencies.json'),JSON.stringify({copied:[...copied].map(([name,p])=>({name,version:p.version})),missing:[...missing]},null,2));
console.log(`Copied ${copied.size} packages; missing ${missing.size}. Offline tree requires validation.`);
console.log([...missing].join(', '));
