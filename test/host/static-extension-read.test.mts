import assert from 'node:assert/strict';
import {test} from 'node:test';
import {cpSync,mkdtempSync,rmSync,readFileSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {loadExtensionPackage} from '../../src/extensions/index.ts';
import {bindStaticExtensionRead} from '../../src/host/static-extension-read.ts';
import {openWorkspaceExtensions} from '../../src/host/workspace-extensions.ts';
import {outsideRushesChecklist as fixture} from '../fixtures/outside-callable/registration.ts';

test('outside read metadata is exact, callback-free, immutable, and single-version only',async()=>{
  const bind=(value=fixture.staticRead,path=fixture.directory)=>bindStaticExtensionRead(value,loadExtensionPackage(path),fixture.implementationDigest);
  const binding=bind();
  assert(Object.isFrozen(binding)&&Object.isFrozen(binding.checklist)&&Object.isFrozen(binding.profiles));
  assert.notEqual(binding.digest,bind({...fixture.staticRead,checklist:['Different read']}).digest);
  for(const value of [{...fixture.staticRead,acceptResult(){}},{...fixture.staticRead,profiles:['unknown']},
    {...fixture.staticRead,profiles:['tori','tori']},{...fixture.staticRead,checklist:[()=>42]},
    {...fixture.staticRead,get checklist(){throw Error('getter accessed');}}, {...fixture.staticRead,actionId:'outside.rushes.write'}])
    assert.throws(()=>bind(value),/TORI_STATIC_EXTENSION_READ_INVALID/);
  const mocked=definitions=>openWorkspaceExtensions({definitions});
  await assert.rejects(mocked([{...fixture,open(){throw Error('callback should not run');}}]),/TORI_STATIC_EXTENSION_READ_INVALID/);
  const dir=mkdtempSync(join(tmpdir(),'static-read-negatives-'));
  try{
    cpSync(fixture.directory,dir,{recursive:true});
    const manifest=join(dir,'extension.yaml'),original=readFileSync(manifest,'utf8');
    for(const modified of [original.replace('effect: read','effect: write'),original.replace('grants: []','grants: [scope.read]')]){
      writeFileSync(manifest,modified);
      assert.throws(()=>bind(fixture.staticRead,dir),/TORI_STATIC_EXTENSION_READ_INVALID/);
    }
    writeFileSync(manifest,original.replace('version: 1.0.0','version: 1.1.0'));
    await assert.rejects(mocked([fixture,{...fixture,directory:dir}]),/TORI_WORKSPACE_EXTENSION_VERSIONS_REQUIRE_PASSIVE_UI/);
    const declaration=join(dir,'declarations/read-checklist.yaml');
    writeFileSync(declaration,readFileSync(declaration,'utf8')+'\ntriggers: []\n');
    assert.throws(()=>bind(fixture.staticRead,dir),/TORI_STATIC_EXTENSION_READ_INVALID/);
  }finally{rmSync(dir,{recursive:true,force:true});}
});
