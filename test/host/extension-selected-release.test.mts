import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import test from 'node:test';
import {createSqliteAgentControlStores} from '@victframework/store-sqlite';
import {readExtensionSelection} from '../../src/host/extension-selected-release.ts';

// Generated adapter fixture. Uses native durable store; does not authorize a real release.
const base={applicationId:'tori.release-proof',applicationVersion:'app-proof',releaseVersion:'release-a',
  compositionVersion:'composition-a',selectionRevision:1,generation:'generation-a'};
test('native durable selection and mounted extension package must name the same exact occurrence',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'tori-extension-release-'));
  const path=join(dir,'control.sqlite');
  let stores=createSqliteAgentControlStores({path});
  t.after(()=>{stores.close();rmSync(dir,{recursive:true,force:true});});
  const publish=async(releaseVersion:string,activationBinding:string)=>stores.control.publishRelease({
    applicationId:base.applicationId,applicationVersion:base.applicationVersion,releaseVersion,activationBinding,
    rendererIdentity:'renderer@1',dataAdapterIdentity:'sqlite@1',componentRegistryIdentity:'registry@1',
    publishedByActorId:'fixture-installer',publishedAt:0,contentHash:'hash-'+releaseVersion,
  });
  const select=async(releaseVersion:string,at:number)=>stores.control.selectRelease({
    applicationId:base.applicationId,releaseVersion,actorId:'fixture-owner',at,reason:at===3?'rollback':'select',
  });
  let mount={...base};
  const check=(expected=base)=>readExtensionSelection({expected,durable:stores.control,readMounted:()=>mount});
  await publish('release-a','composition-a');
  assert.deepEqual(await check(),{state:'unavailable'},'publish is not selection');
  assert.equal((await select('release-a',1)).selectionRevision,1);
  assert.equal((await check()).state,'available');
  stores.close();
  stores=createSqliteAgentControlStores({path});
  assert.equal((await check()).state,'available');
  await publish('release-b','composition-b');
  assert.equal((await select('release-b',2)).selectionRevision,2);
  assert.equal((await check()).state,'unavailable','stale A cannot serve during B');
  assert.equal((await select('release-a',3)).selectionRevision,3);
  assert.equal((await check()).state,'unavailable','selection A → B → A does not remount an old occurrence');
  mount={...base,generation:'generation-c'};
  assert.equal((await check({...mount,selectionRevision:3,compositionVersion:'wrong'})).state,'unavailable');
  assert.equal((await check({...mount,selectionRevision:3})).state,'available');
});
