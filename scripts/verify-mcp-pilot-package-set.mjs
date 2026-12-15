import {readOfficialCoreBytes,readPilotRegistryBytes,verifyInstalledCore} from './mcp-pilot-registry-provenance.mjs';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {readFileSync,realpathSync,statSync} from 'node:fs';
import {dirname,join,relative,sep} from 'node:path';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';

const root=fileURLToPath(new URL('../',import.meta.url));
const read=p=>JSON.parse(readFileSync(join(root,p),'utf8'));
const hash=b=>createHash('sha256').update(b).digest('hex');
const manifest=read('vendor/r0/manifest.json');
const framework=read('vendor/r0/framework-package-receipt.json');
const project=read('package.json'), lock=read('package-lock.json');
const args=process.argv.slice(2);
const installed=args[0]==='--installed';
const historical=args[0]==='--historical-local-diagnostic';
const archive=args[1]==='--official-core-archive' ? args[2] : undefined;
assert.ok(args.length===0 || (args.length===1&&(installed||historical))
  || (args.length===3&&installed&&archive),'Usage: verify-r0-package-set.mjs [--installed [--official-core-archive PATH] | --historical-local-diagnostic]');
assert.equal(manifest.format,historical?2:3,'Legacy R0 is held; use explicit historical diagnostic only');
assert.equal(manifest.packages.length,historical?19:17);
assert.equal(framework.artifacts.length,14);
assert.equal(framework.profile,'tori-alpha');
assert.equal(framework.sourceCommit,manifest.frameworkBuildCommit);
assert.equal(framework.sourceTree,manifest.frameworkBuildTree);
assert.equal(framework.lockSha256,manifest.frameworkLockSha256);
assert.equal(framework.releaseVersion,manifest.frameworkReleaseVersion);
assert.equal(framework.setDigest,manifest.frameworkSetDigest);
assert.match(manifest.frameworkSource,/^[0-9a-f]{40}$/);
for(const entry of manifest.packages){
  assert.ok(entry.archive.startsWith('vendor/r0/'),entry.name+' not an active R0 archive');
  assert.equal(project.dependencies[entry.name],'file:'+entry.archive,entry.name+' app dependency mismatch');
}
for(const a of framework.artifacts){
  const matching=manifest.packages.find(p=>p.name===a.name);
  assert.deepEqual(matching,{name:a.name,version:framework.releaseVersion,archive:'vendor/r0/'+a.filename,integrity:a.integrity});
  assert.equal(hash(readFileSync(join(root,matching.archive))),a.sha256,a.name+' framework archive SHA-256');
}
const pins=JSON.parse(execFileSync(process.execPath,[
  join(root,'scripts/verify-mcp-pilot-launch-pins.mjs'),'vendor/r0/manifest.json','package-lock.json',
  ...(historical?['--historical-local-diagnostic']:[])
],{cwd:root,encoding:'utf8',windowsHide:true}));
assert.equal(pins.packages,20);

function resolveManifest(from,name,entryPoint=name){
  const req=createRequire(from);
  try{return realpathSync(req.resolve(name+'/package.json'));}
  catch{
    let d=dirname(req.resolve(entryPoint));
    for(;;){
      const f=join(d,'package.json');
      try{if(JSON.parse(readFileSync(f,'utf8')).name===name)return realpathSync(f);}
      catch(e){if(e.code!=='ENOENT')throw e;}
      const parent=dirname(d);
      assert.notEqual(parent,d,'cannot resolve manifest '+name);
      d=parent;
    }
  }
}
let physicalRegistryCore;
if(installed){
  for(const name of ['@mastra/mcp','@mastra/schema-compat'])readPilotRegistryBytes(name);
  physicalRegistryCore=verifyInstalledCore(root,lock,readOfficialCoreBytes({archive}));
  const from=join(root,'package.json');
  for(const pin of manifest.packages){
    const f=resolveManifest(from,pin.name);
    assert.equal(f,realpathSync(join(root,'node_modules',pin.name,'package.json')),pin.name+' hidden dependency resolution');
    assert.equal(JSON.parse(readFileSync(f,'utf8')).version,pin.version,pin.name+' wrong installed version');
  }
  for(const a of framework.artifacts){
    const base=realpathSync(join(root,'node_modules',a.name));
    for(const m of a.members){
      assert.match(m.path,/^package\/[^\\]+$/);
      const raw=m.path.slice('package/'.length);
      assert.ok(!raw.split('/').some(s=>!s||s==='..'||s==='.'));
      const actual=realpathSync(join(base,raw)), local=relative(base,actual);
      assert.ok(local&&!local.startsWith('..'+sep)&&local!=='..');
      assert.equal(statSync(actual).size,m.bytes);
      assert.equal(hash(readFileSync(actual)),m.sha256,a.name+' installed '+raw);
    }
  }
  const visual=resolveManifest(from,'@victframework/ui-ai-svelte');
  const shadcn=resolveManifest(visual,'@shadcn-svelte/primitives','@shadcn-svelte/primitives/message-scroller');
  const runed=resolveManifest(shadcn,'runed');
  assert.equal(runed,resolveManifest(from,'runed'),'UI primitives use a bypassed Runed copy');
  assert.equal(JSON.parse(readFileSync(resolveManifest(runed,'zod'),'utf8')).version,'4.6.7');
  for(const n of ['bits-ui','svelte-toolbelt']){
    const owner=resolveManifest(from,n);
    assert.equal(JSON.parse(readFileSync(resolveManifest(owner,'runed'),'utf8')).version,'0.35.1');
  }
}
console.log(JSON.stringify({...pins,installed,physicalRegistryCore,frameworkReleaseVersion:framework.releaseVersion,frameworkBuildCommit:framework.sourceCommit,lockVersion:lock.lockfileVersion}));
