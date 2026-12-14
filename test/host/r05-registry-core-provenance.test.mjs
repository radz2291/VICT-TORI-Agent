import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdirSync,mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {OFFICIAL_CORE,readOfficialCoreBytes,coreMembers,verifyR0RegistryShape,verifyInstalledCore} from '../../scripts/r0-registry-core-provenance.mjs';

const names=['appdata-sqlite','application','contracts','control','kernel','mastra','runtime','scaffolder','sdk','server','store-sqlite','ui','ui-ai-svelte','ui-svelte'].map(x=>'@victframework/'+x)
  .concat(['@mastra/libsql','@mastra/memory','@mastra/schema-compat','runed']);
const coreId='node_modules/'+OFFICIAL_CORE.name;
function fixture() {
  const packages=names.map((name,i)=>({name,version:'1.0.0',archive:'vendor/r0/'+i+'.tgz',integrity:'fixture'}));
  const dependencies=Object.fromEntries(packages.map(p=>[p.name,'file:'+p.archive]));
  dependencies[OFFICIAL_CORE.name]=OFFICIAL_CORE.version;
  const project={dependencies};
  const lock={packages:{'':{dependencies:{...dependencies}},[coreId]:{version:OFFICIAL_CORE.version,resolved:OFFICIAL_CORE.url,integrity:OFFICIAL_CORE.integrity}}};
  for(const p of packages) lock.packages['node_modules/'+p.name]={version:p.version,resolved:'file:'+p.archive,integrity:p.integrity};
  // A distinct, explicitly registry-sourced Runed is legitimate for legacy UI peers.
  lock.packages['node_modules/bits-ui/node_modules/runed']={version:'0.35.1',resolved:'https://registry.npmjs.org/runed/-/runed-0.35.1.tgz'};
  const manifest={format:3,frameworkSource:'b'.repeat(40),frameworkBuildCommit:'a'.repeat(40),frameworkBuildTree:'c'.repeat(40),frameworkLockSha256:'d'.repeat(64),frameworkSetDigest:'e'.repeat(64),frameworkReleaseVersion:'0.4.0-r0.alpha.1234abcd',packages,registryPackages:[{...OFFICIAL_CORE}]};
  return {manifest,lock,project};
}
test('only exact format, baseline, closure, registry Core and physical root pins',()=>{
  const f=fixture();
  verifyR0RegistryShape(f.manifest,f.lock,f.project);
  for(const mutate of [
    f=>f.manifest.format=2,
    f=>delete f.manifest.frameworkBuildTree,
    f=>f.manifest.registryPackages.push({...OFFICIAL_CORE,name:'other'}),
    f=>f.manifest.registryPackages[0].url='https://example.invalid/core.tgz',
    f=>f.lock.packages[coreId].integrity='sha512-wrong',
    f=>f.lock.packages[coreId].link=true,
    f=>f.lock.packages['node_modules/wrap/'+coreId]={...f.lock.packages[coreId]},
    f=>f.lock.packages['node_modules/alias']={name:OFFICIAL_CORE.name},
    f=>f.lock.packages['node_modules/alias']={resolved:'file:'+f.manifest.packages[0].archive},
    f=>f.lock.packages['node_modules/wrap']={dependencies:{alias:'npm:@mastra/core@1.88.0-alpha.10'}},
  ]) {
    const part=fixture(); mutate(part);
    assert.throws(()=>verifyR0RegistryShape(part.manifest,part.lock,part.project));
  }
});
test('offline reader refuses missing cache and wrong SRI, without fallback',t=>{
  const root=mkdtempSync(join(tmpdir(),'vict-r05-core-'));
  t.after(()=>rmSync(root,{recursive:true,force:true}));
  assert.throws(()=>readOfficialCoreBytes({cache:root}),/No download attempted/);
  const path=join(root,'untrusted.tgz');
  writeFileSync(path,'not registry Core');
  assert.throws(()=>readOfficialCoreBytes({archive:path}),/pinned SRI/);
});
test('real 2555-member official archive matches installed bytes and same physical resolution',t=>{
  const root=mkdtempSync(join(tmpdir(),'vict-r05-core-'));
  t.after(()=>rmSync(root,{recursive:true,force:true}));
  const bytes=readOfficialCoreBytes({archive:process.env.VICT_TEST_OFFICIAL_CORE_ARCHIVE});
  const path=join(root,'official-fixture.tgz'), core=join(root,coreId), consumer=join(root,'node_modules/consumer');
  writeFileSync(path,bytes);
  assert.ok(readOfficialCoreBytes({archive:path}).equals(bytes));
  mkdirSync(core,{recursive:true});mkdirSync(consumer,{recursive:true});
  writeFileSync(join(root,'package.json'),'{}');writeFileSync(join(consumer,'package.json'),'{}');
  execFileSync('tar',['-xzf',path,'--strip-components=1','-C',core]);
  const {lock}=fixture();lock.packages['node_modules/consumer']={peerDependencies:{[OFFICIAL_CORE.name]:OFFICIAL_CORE.version}};
  assert.equal(coreMembers(bytes).size,2555);
  assert.deepEqual(verifyInstalledCore(root,lock,bytes),{verified:2555,owners:2});
  assert.deepEqual(verifyInstalledCore(root,lock),{verified:2555,owners:2});
  const extra=join(core,'surplus.txt');writeFileSync(extra,'not published');
  assert.throws(()=>verifyInstalledCore(root,lock,bytes),/Unexpected installed Core member/);
  rmSync(extra);
  const hidden=join(root,'node_modules/unlisted',coreId);mkdirSync(hidden,{recursive:true});
  assert.throws(()=>verifyInstalledCore(root,lock,bytes),/Hidden physical nested Core/);
  rmSync(hidden,{recursive:true});
  const first=join(core,'package.json');const original=readFileSync(first);
  writeFileSync(first,Buffer.alloc(original.length,0x20));
  assert.throws(()=>verifyInstalledCore(root,lock,bytes),/Core byte digest mismatch/);
  assert.throws(()=>verifyInstalledCore(root,lock),/Installed Core contents do not match/);
});
