import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {lstatSync,readFileSync,readdirSync,realpathSync} from 'node:fs';
import {homedir} from 'node:os';
import {join,resolve,dirname} from 'node:path';
import {createRequire} from 'node:module';
import {gunzipSync} from 'node:zlib';

export const EXACT_PILOT=JSON.parse(readFileSync(new URL('./mcp-pilot-exact-lock.json',import.meta.url),'utf8'));
export const PILOT_REGISTRY=Object.entries(EXACT_PILOT.registry).sort(([a],[b])=>a.localeCompare(b)).map(([name,x])=>
  Object.freeze({name,version:x.version,url:x.resolved,integrity:x.integrity}));
export const OFFICIAL_CORE=PILOT_REGISTRY.find(x=>x.name==='@mastra/core');
const CORE_MEMBER_COUNT=2555;
const CORE_INSTALLED_DIGEST='2a5e02dc0cf70b02eb480d036b78704c9f2b5bba0ebf53b92b86e7c40ad37f9f';
const registryNames=new Set(Object.keys(EXACT_PILOT.registry));
const memberDigest=rows=>digest('sha256',JSON.stringify(rows.sort(([a],[b])=>a<b?-1:a>b?1:0)));
const digest=(alg,b,encoding='hex')=>createHash(alg).update(b).digest(encoding);
const namePattern=/^(?:@[a-z0-9-]+\/)?[a-z0-9-]+$/;
const references=['dependencies','optionalDependencies','peerDependencies','devDependencies'];
const coreId='node_modules/'+OFFICIAL_CORE.name;
const r0Names=new Set(['appdata-sqlite','application','contracts','control','kernel','mastra','runtime','scaffolder','sdk','server','store-sqlite','ui','ui-ai-svelte','ui-svelte'].map(x=>'@victframework/'+x)
  .concat(['@mastra/memory','@mastra/libsql','runed']));

export function verifyR0RegistryShape(manifest, lock, project) {
  assert.equal(manifest.format,3,'Active R0 requires format 3; historical-only format is not selectable');
  for(const key of ['frameworkSource','frameworkBuildCommit','frameworkBuildTree'])
    assert.match(manifest[key],/^[a-f0-9]{40}$/,'Missing immutable framework baseline: '+key);
  for(const key of ['frameworkLockSha256','frameworkSetDigest'])
    assert.match(manifest[key],/^[a-f0-9]{64}$/,'Missing framework digest: '+key);
  assert.match(manifest.frameworkReleaseVersion,/^0\.4\.0-r0\.alpha\.[a-f0-9]{8}$/);
  assert.equal(manifest.experimentalProfile,'tori-private-manifest-consumer@1');
  const profile=EXACT_PILOT.framework;
  assert.equal(manifest.frameworkSource,profile.source);
  assert.equal(manifest.frameworkBuildCommit,profile.commit);
  assert.equal(manifest.frameworkBuildTree,profile.tree);
  assert.equal(manifest.frameworkLockSha256,profile.lockSha256);
  assert.equal(manifest.frameworkSetDigest,profile.setDigest);
  assert.equal(manifest.frameworkReleaseVersion,profile.release);
  assert.deepEqual(manifest.registryPackages,PILOT_REGISTRY,'Unapproved stable pilot registry tuple');
  assert.equal(manifest.packages?.length,17);
  for(const approved of PILOT_REGISTRY) {
    const pin=lock.packages[EXACT_PILOT.registry[approved.name].path];
    assert.ok(pin&&!pin.link,'Registry package must be physical: '+approved.name);
    assert.deepEqual([pin.version,pin.resolved,pin.integrity],[approved.version,approved.url,approved.integrity]);
  }
  const locals=new Map();
  for(const p of manifest.packages) {
    assert.ok(r0Names.has(p.name)&&!locals.has(p.name),'Unexpected or duplicate local package: '+p.name);
    assert.match(p.archive,/^vendor\/r0\/[a-zA-Z0-9._-]+\.tgz$/);
    assert.equal(project.dependencies?.[p.name],'file:'+p.archive,'Exact app pin missing: '+p.name);
    assert.equal(lock.packages?.['']?.dependencies?.[p.name],'file:'+p.archive,'Exact root lock pin missing: '+p.name);
    assert.ok(!lock.packages?.['node_modules/'+p.name]?.link,'Linked local package is not a verified archive');
    locals.set(p.name,p);
  }
  assert.equal(new Set([...locals.values()].map(p=>p.archive)).size,17);
  assert.equal(project.dependencies?.[OFFICIAL_CORE.name],OFFICIAL_CORE.version);
  assert.equal(lock.packages?.['']?.dependencies?.[OFFICIAL_CORE.name],OFFICIAL_CORE.version);
  const pin=lock.packages[coreId];
  assert.ok(pin&&!pin.link,'Missing physical registry Core lock entry');
  assert.deepEqual([pin.version,pin.resolved,pin.integrity],[OFFICIAL_CORE.version,OFFICIAL_CORE.url,OFFICIAL_CORE.integrity]);
  const localArchives=new Map([...locals.values()].map(p=>['file:'+p.archive,'node_modules/'+p.name]));
  for(const [id,p] of Object.entries(lock.packages)) {
    if(!id) continue;
    const name=id.split(/(?:^|\/)node_modules\//).at(-1);
    for(const approved of PILOT_REGISTRY)
      if(name===approved.name||p.name===approved.name||p.resolved===approved.url)
        assert.equal(id,EXACT_PILOT.registry[approved.name].path,'Unexpected, aliased, or duplicate registry package: '+id);
    if(name!=='runed' && (locals.has(name)||locals.has(p.name))) assert.equal(id,'node_modules/'+(locals.has(name)?name:p.name),'Aliased or nested local package: '+id);
    if(p.resolved?.startsWith('file:')) assert.equal(localArchives.get(p.resolved),id,'Unexpected/aliased file pin: '+id);
    for(const field of references) for(const [key,spec] of Object.entries(p[field]??{}))
      if(typeof spec==='string' && spec.startsWith('npm:')) assert.ok(!registryNames.has(key)&&!locals.has(key)&&![...registryNames].some(n=>spec==='npm:'+n||spec.startsWith('npm:'+n+'@'))&&![...locals.keys()].some(n=>spec==='npm:'+n||spec.startsWith('npm:'+n+'@')),'Alias of protected package: '+id+' '+key);
  }
}

export function readOfficialCoreBytes(options={}) {
  return readPilotRegistryBytes('@mastra/core',options);
}
export function readPilotRegistryBytes(name,{archive,cache}={}) {
  const pin=EXACT_PILOT.registry[name];
  assert.ok(pin,'Not an approved pilot registry archive');
  const hex=Buffer.from(pin.integrity.slice(7),'base64').toString('hex');
  const config=cache??process.env.npm_config_cache??process.env.NPM_CONFIG_CACHE
    ??(process.platform==='win32'&&process.env.LOCALAPPDATA?join(process.env.LOCALAPPDATA,'npm-cache'):join(homedir(),'.npm'));
  const path=archive??join(config,'_cacache','content-v2','sha512',hex.slice(0,2),hex.slice(2,4),hex.slice(4));
  let bytes;
  try { bytes=readFileSync(path); }
  catch(err) {
    if(err.code==='ENOENT') throw Error('Official Core archive unavailable offline. Run verification with the npm ci cache in the same build stage, or supply --official-core-archive PATH. No download attempted.',{cause:err});
    throw err;
  }
  assert.equal('sha512-'+digest('sha512',bytes,'base64'),pin.integrity,'Official registry archive fails pinned SRI: '+name);
  assert.equal(digest('sha256',bytes),pin.archiveSha256,'Official registry archive fails pinned SHA-256: '+name);
  return bytes;
}

export function coreMembers(bytes) {
  const tar=gunzipSync(bytes), members=new Map();
  const string=(o,n)=>tar.subarray(o,o+n).toString('utf8').split('\0')[0];
  let i=0;
  for(;i+512<=tar.length;i+=512) {
    if(tar.subarray(i,i+512).every(x=>x===0)) break;
    const filename=string(i,100), prefix=string(i+345,155);
    const full=prefix?prefix+'/'+filename:filename;
    assert.equal(string(i+257,6),'ustar');
    assert.match(full,/^package\/[^\\:]+$/);
    const path=full.slice(8);
    assert.ok(path.split('/').every(x=>x&&x!=='.'&&x!=='..')&&!members.has(path));
    assert.ok(tar[i+156]===48||tar[i+156]===0,'Unsupported member type in pinned Core archive');
    const rawSize=string(i+124,12).trim();
    assert.match(rawSize,/^[0-7]+$/);
    const size=parseInt(rawSize,8);
    assert.ok(Number.isSafeInteger(size)&&i+512+size<=tar.length);
    members.set(path,{bytes:size,sha256:digest('sha256',tar.subarray(i+512,i+512+size))});
    i+=Math.ceil(size/512)*512;
  }
  assert.ok(tar.length-i>=1024&&tar.subarray(i).every(x=>x===0),'Invalid Core archive termination');
  assert.equal(members.size,CORE_MEMBER_COUNT,'Unexpected official Core member count');
  return members;
}

export function verifyInstalledCore(root,lock,bytes) {
  const matches=bytes ? coreMembers(bytes) : undefined, canonical=join(root,coreId);
  if(matches) assert.equal(memberDigest([...matches].map(([path,m])=>[path,m.bytes,m.sha256])),CORE_INSTALLED_DIGEST,'Pinned Core archive/member digest cross-check failed');
  assert.ok(lstatSync(canonical).isDirectory()&&!lstatSync(canonical).isSymbolicLink(),'Core must be a physical directory');
  assert.equal(realpathSync(canonical),join(realpathSync(root),coreId),'Core path escaped installed root');
  const rows=[];
  function visit(dir,rel='') {
    for(const entry of readdirSync(dir,{withFileTypes:true})) {
      const path=rel+entry.name, absolute=join(dir,entry.name);
      if(entry.isDirectory()) { visit(absolute,path+'/'); continue; }
      const m=matches?.get(path);
      assert.ok(entry.isFile()&&!entry.isSymbolicLink()&&(!matches||m),'Unexpected installed Core member: '+path);
      const b=readFileSync(absolute), sha=digest('sha256',b);
      if(m) {
        assert.equal(b.length,m.bytes,'Core byte length mismatch: '+path);
        assert.equal(sha,m.sha256,'Core byte digest mismatch: '+path);
      }
      rows.push([path,b.length,sha]);
    }
  }
  visit(canonical);
  assert.equal(rows.length,CORE_MEMBER_COUNT,'Missing or unknown installed Core members');
  assert.equal(memberDigest(rows),CORE_INSTALLED_DIGEST,'Installed Core contents do not match the pinned official registry archive');
  const expected=join(realpathSync(canonical),'package.json');
  const owners=['',...Object.entries(lock.packages).filter(([id,p])=>id!==coreId&&id&&references.some(k=>Object.hasOwn(p[k]??{},OFFICIAL_CORE.name))).map(([id])=>id)];
  for(const id of owners) {
    assert.ok(!id||id.split('/').every(x=>x&&x!=='.'&&x!=='..')&&id.startsWith('node_modules/'),'Unsafe Core owner path');
    const from=join(root,id,'package.json');
    assert.ok(lstatSync(from).isFile(),'Missing installed Core owner: '+id);
    const path=createRequire(from).resolve(OFFICIAL_CORE.name+'/package.json');
    assert.equal(realpathSync(path),expected,'Different physical Core resolved by: '+id);
  }
  function walkModules(folder) {
    for(const entry of readdirSync(folder,{withFileTypes:true})) {
      if(!entry.isDirectory()||entry.name.startsWith('.')) continue;
      assert.ok(namePattern.test(entry.name)||/^@[a-z0-9._-]+$/.test(entry.name)||/^[a-zA-Z0-9._-]+$/.test(entry.name),'Unexpected module directory');
      const path=join(folder,entry.name);
      if(entry.name.startsWith('@')) { walkModules(path); continue; }
      if(folder.endsWith(join('node_modules','@mastra'))&&entry.name==='core') assert.equal(resolve(path),resolve(canonical),'Hidden physical nested Core');
      const nested=join(path,'node_modules');
      try { assert.ok(lstatSync(nested).isDirectory(),'Linked nested node_modules is not supported'); }
      catch(err) { if(err.code==='ENOENT') continue; throw err; }
      walkModules(nested);
    }
  }
  walkModules(join(root,'node_modules'));
  const req=createRequire(join(root,'node_modules','@victframework','mastra','package.json'));
  for(const name of ['@mastra/mcp','@mastra/schema-compat']) {
    const pin=EXACT_PILOT.registry[name], base=join(root,pin.path);
    assert.ok(lstatSync(base).isDirectory()&&!lstatSync(base).isSymbolicLink());
    assert.equal(realpathSync(base),join(realpathSync(root),pin.path));
    let resolved=dirname(req.resolve(name));
    while(resolved!==base&&!tryManifest(resolved,name)){
      const parent=dirname(resolved);assert.notEqual(parent,resolved);resolved=parent;
    }
    assert.equal(realpathSync(resolved),realpathSync(base));
    const files=[];
    function walk(folder,rel=''){
      for(const entry of readdirSync(folder,{withFileTypes:true})){
        if(entry.name==='node_modules'&&rel==='') continue;
        const path=rel+entry.name, full=join(folder,entry.name);
        if(entry.isDirectory())walk(full,path+'/');
        else{assert.ok(entry.isFile()&&!entry.isSymbolicLink());const b=readFileSync(full);files.push([path,b.length,digest('sha256',b)]);}
      }
    }
    walk(base);
    assert.equal(files.length,pin.memberCount);
    assert.equal(memberDigest(files),pin.memberDigest);
  }
  for(const [name,version] of [['@victframework/contracts','3.25.76'],['@victframework/mastra','4.6.7'],['@mastra/mcp','4.6.7']]) {
    const p=join(root,EXACT_PILOT.registry[name]?.path??('node_modules/'+name),'package.json');
    const zod=JSON.parse(readFileSync(createRequire(p).resolve('zod/package.json'),'utf8'));
    assert.equal(zod.version,version,name+' Zod compatibility drift');
  }
  return {verified:rows.length,owners:owners.length,ownerPaths:owners};
}
function tryManifest(p,name){
  try{return JSON.parse(readFileSync(join(p,'package.json'),'utf8')).name===name;}
  catch(e){if(e.code!=='ENOENT')throw e;return false;}
}
