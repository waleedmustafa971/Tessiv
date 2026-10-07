const fs=require('node:fs'),path=require('node:path');
const semver=require('C:/Program Files/nodejs/node_modules/npm/node_modules/semver');
const roots=[
 'C:/Users/Waleed/AppData/Local/npm-cache/_npx/7930a8670f922cdb/node_modules',
 'C:/Users/Waleed/AppData/Local/npm-cache/_npx/2788f5fbd47acb89/node_modules',
 'D:/React Projects/new project/mobile/node_modules','D:/React Projects/PrimeTech2-android/node_modules','D:/tagline/node_modules',
];
const visited=new Set(); let repaired=0; const missing=new Set();
const read=p=>{try{return JSON.parse(fs.readFileSync(path.join(p,'package.json'),'utf8'));}catch{return null;}};
function resolve(name,start,range){
 let dir=start;
 while(true){const p=path.join(dir,'node_modules',name);const pkg=read(p);if(pkg&&semver.satisfies(pkg.version,range,{includePrerelease:true}))return p;const parent=path.dirname(dir);if(parent===dir)break;dir=parent;}
 for(const root of roots){const p=path.join(root,name);const pkg=read(p);if(pkg&&semver.satisfies(pkg.version,range,{includePrerelease:true}))return p;}
}
function walk(src,dest,ancestors=[]){
 if(visited.has(dest))return;visited.add(dest);const pkg=read(src);if(!pkg)return;
 for(const [name,range] of Object.entries({...pkg.dependencies,...pkg.peerDependencies})){if(!semver.validRange(range))continue;
  const source=resolve(name,src,range);if(!source){missing.add(name+'@'+range);continue;}
  const local=resolve(name,dest,range); // Resolve checks source fallbacks; only accept paths in this workspace.
  let target=local&&local.startsWith(path.resolve('node_modules'))?local:null;
  const nextPkg=read(source);
  if(!target){target=path.join(dest,'node_modules',name);fs.cpSync(source,target,{recursive:true,dereference:true});repaired++;}
  if(!ancestors.includes(name+'@'+nextPkg.version))walk(source,target,[...ancestors,name+'@'+nextPkg.version]);
 }
}
const pkg=JSON.parse(fs.readFileSync('package.json','utf8'));
for(const [name,version]of Object.entries({...pkg.dependencies,...pkg.devDependencies})){const src=resolve(name,process.cwd(),version);if(src)walk(src,path.resolve('node_modules',name),[name+'@'+version]);}
console.log(`Repaired ${repaired} nested package dependencies. Missing: ${[...missing].join(', ')}`);
