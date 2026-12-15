import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import * as stable from '../../scripts/mcp-pilot-registry-provenance.mjs';
import * as historical from '../../scripts/r0-registry-core-provenance.mjs';
const json=file=>JSON.parse(readFileSync(new URL('../../'+file,import.meta.url)));
const m=json('vendor/r0/manifest.json'),p=json('package.json'),lock=json('package-lock.json');
test('stable pilot exact launch remains separate from alpha and binds one physical Core and all owners',()=>{
  const actual=JSON.parse(execFileSync(process.execPath,['scripts/verify-mcp-pilot-launch-pins.mjs','vendor/r0/manifest.json','package-lock.json'],{encoding:'utf8'}));
  assert.equal(actual.localArchives,17);assert.equal(actual.registryPackages,3);
  assert.equal(actual.physicalRegistryCore.verified,2555);assert.equal(actual.physicalRegistryCore.owners,7);
  assert.equal(historical.OFFICIAL_CORE.version,'1.88.0-alpha.10');
  assert.throws(()=>historical.verifyR0RegistryShape(m,lock,p),/Unapproved registry Core tuple/);
});
test('stable pilot provenance rejects wrong peers, aliases, a duplicate Core, and unapproved vendored paths',()=>{
  const edit=f=>{const copy=structuredClone(lock);f(copy.packages);return copy;};
  assert.throws(()=>stable.verifyR0RegistryShape(m,edit(x=>x['node_modules/@mastra/core'].version='1.88.0-alpha.10'),p),/Expected values to be strictly deep-equal/);
  assert.throws(()=>stable.verifyR0RegistryShape(m,edit(x=>x['node_modules/not-an-approved-owner/node_modules/@mastra/core']=x['node_modules/@mastra/core']),p),/duplicate registry package/);
  assert.throws(()=>stable.verifyR0RegistryShape(m,edit(x=>x['node_modules/extra-metadata']={dependencies:{compat:'npm:@mastra/core@1.88.0'}}),p),/Alias of protected package/);
  assert.throws(()=>stable.verifyR0RegistryShape(m,edit(x=>x['node_modules/unexpected']={resolved:'file:vendor/r0/not-approved.tgz'}),p),/Unexpected\/aliased file pin/);
  const wrongBuild=structuredClone(m);wrongBuild.frameworkBuildCommit='f2a234453423c17493d27b4f40ef7a832fcd7167';
  assert.throws(()=>stable.verifyR0RegistryShape(wrongBuild,lock,p),/Expected values to be strictly equal/);
  const wrongReceipt=structuredClone(m);wrongReceipt.frameworkSetDigest='0'.repeat(64);
  assert.throws(()=>stable.verifyR0RegistryShape(wrongReceipt,lock,p),/Expected values to be strictly equal/);
  const changed=structuredClone(m);changed.registryPackages[1].integrity='not-the-artifact';
  assert.throws(()=>stable.verifyR0RegistryShape(changed,lock,p),/Unapproved stable pilot registry tuple/);
});
