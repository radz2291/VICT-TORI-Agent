import fs from 'node:fs';import path from 'node:path';import crypto from 'node:crypto';import {promisify} from 'node:util';import {execFile} from 'node:child_process';import {createRequire} from 'node:module';
const exec=promisify(execFile),q=process.cwd(),{parse}=createRequire(import.meta.url)('./node_modules/yaml');const lock=parse(fs.readFileSync('pnpm-lock.yaml','utf8'));
const base=path.join(q,'locked-runtime'),pkgDir=x=>path.join(base,crypto.createHash('sha1').update(x).digest('hex'));
const aliases=['4','5','6','7'].map(v=>[v,lock.importers['packages/_vendored/ai_v'+v].devDependencies.ai.version]);
const core=Object.fromEntries(Object.entries(lock.importers['packages/core'].dependencies).filter(([name,v])=>!v.version.startsWith('link:') && name.startsWith('@ai-sdk/')).map(([name,v])=>[name,v.version.startsWith('@')?v.version:name+'@'+v.version]));
const deps=new Map(), depKey=(name,version)=>version.startsWith('@')?version:name+'@'+version, walk=k=>{if(deps.has(k))return;const snapshot=lock.snapshots[k]; if(!snapshot)throw Error('Missing lock snapshot '+k);const d={...snapshot.dependencies,...snapshot.optionalDependencies};deps.set(k,d);for(const [name,version] of Object.entries(d))walk(depKey(name,version));};
for(const [,v] of aliases)walk('ai@'+v);
walk('tokenx@1.6.0'); for(const k of ['hono@4.13.18','dotenv@17.4.2','@ai-sdk/openai@2.0.139(zod@4.6.7)','eventsource-parser@3.1.1','@standard-schema/spec@1.1.0','@types/json-schema@7.0.15','@opentelemetry/api@1.10.0'])walk(k); walk('chai@6.3.0'); walk('@types/chai@5.2.3'); for(const [v] of aliases){const w=lock.importers['packages/_vendored/ai_v'+v].devDependencies; if(w['resolve.exports'])walk('resolve.exports@'+w['resolve.exports'].version);}
for(const key of Object.values(core))walk(key);
for(const [name,dep] of Object.entries(lock.importers['packages/memory'].dependencies))if(!dep.version.startsWith('link:'))walk(depKey(name,dep.version));
console.log('Locked wrappers; runtime closure:',aliases,deps.size);fs.mkdirSync(base,{recursive:true});
const entries=[...deps.keys()];
for(let i=0;i<entries.length;i+=6){await Promise.all(entries.slice(i,i+6).map(async key=>{
 const match=key.match(/^((?:@[^/]+\/)?[^@]+)@([^()]+)(?:\(.*)?$/);if(!match)throw Error(key);
 const [,name,v]=match, integrity=lock.packages[name+'@'+v]?.resolution?.integrity;if(!integrity?.startsWith('sha512-'))throw Error('Missing integrity '+key);
 const folder=pkgDir(key);fs.mkdirSync(folder,{recursive:true});const tgz=path.join(folder,'archive.tgz');
 if(!fs.existsSync(tgz)){const url='https://registry.npmjs.org/'+name+'/-/'+name.split('/').at(-1)+'-'+v+'.tgz'; await exec('curl',['-fLsS','--max-time','22',url,'-o',tgz]);}
 const got='sha512-'+crypto.createHash('sha512').update(fs.readFileSync(tgz)).digest('base64');if(got!==integrity)throw Error('Integrity mismatch '+key);
 if(!fs.existsSync(path.join(folder,'package','package.json'))){await exec('tar',['-xf',tgz,'-C',folder]); if(name.startsWith('@types/') && !fs.existsSync(path.join(folder,'package','package.json')))fs.cpSync(path.join(folder,name.split('/').at(-1)),path.join(folder,'package'),{recursive:true});}
}));}
function link(target,dir,name){const to=path.join(dir,'node_modules',name);if(fs.existsSync(to))return;fs.mkdirSync(path.dirname(to),{recursive:true});fs.symlinkSync(target,to,'junction');}
for(const [k,d] of deps)for(const [dep,v] of Object.entries(d))link(path.join(pkgDir(depKey(dep,v)),'package'), path.join(pkgDir(k),'package'),dep);
for(const [v,version] of aliases)link(path.join(pkgDir('ai@'+version),'package'), path.resolve('packages/_vendored/ai_v'+v),'ai');
fs.writeFileSync('qualified-runtime-lock.json',JSON.stringify({entries,aliases,core,paths:Object.fromEntries(entries.map(k=>[k,path.join(pkgDir(k),'package')]))},null,2));console.log('verified lock integrity and wired runtime',deps.size);

