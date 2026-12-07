import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { mkdirSync,mkdtempSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { openNativeModelSwitchQualification } from '../../src/host/native-fixture.ts';

test('native VICT and Mastra admit the next model after restart in the same private conversation',async()=>{
  const root=join(process.cwd(),'.local-vict');
  mkdirSync(root,{recursive:true});
  const directory=mkdtempSync(join(root,'native-switch-proof-'));
  const vaultKey=randomBytes(32);
  const dispatches:string[]=[];
  const options={directory,vaultKey,observeDispatch:(id:string)=>{dispatches.push(id);}};
  const initial=await openNativeModelSwitchQualification(options);
  const [primary,reviewer]=initial.sessions();
  assert.ok(primary && reviewer);
  let originalReceipt:Awaited<ReturnType<typeof initial.modelSwitch.receipt>>|undefined;
  let newRevision=0;
  const firstPrompt='First synthetic user message';
  const firstKey='native.switch.first';
  try{
    const oldRevision=(await initial.instructions.view()).revision;
    const first=await initial.start(primary.id,firstPrompt,{idempotencyKey:firstKey,expectedSettingsRevision:String(oldRevision)});
    const a=await first.outcomePromise;
    assert.equal(a.status,'completed');
    originalReceipt=await initial.modelSwitch.receipt(primary.id,first.turn.turnId);
    assert.equal(originalReceipt.admission?.modelId,'switch-a');
    assert.equal(originalReceipt.admission?.settingsRevision,String(oldRevision));
    await assert.rejects(initial.modelSwitch.receipt(reviewer.id,first.turn.turnId),/TORI_FIXTURE_SCOPE_DENIED/);
    newRevision=(await initial.modelSwitch.select(oldRevision,'switch-b')).revision;
    await assert.rejects(initial.start(primary.id,'Do not dispatch stale choice',{
      idempotencyKey:'native.switch.stale', expectedSettingsRevision:String(oldRevision),
    }),{code:'VICT_TURN_ADMISSION_DENIED'});
    assert.deepEqual(dispatches,['switch-a']);
  }finally{await initial.close();}

  const reopened=await openNativeModelSwitchQualification(options);
  try{
    assert.deepEqual(reopened.sessions()[0],primary);
    assert.ok(originalReceipt?.admission);
    assert.deepEqual(await reopened.modelSwitch.receipt(primary.id,originalReceipt.id),originalReceipt);
    assert.deepEqual((await reopened.history(primary.id)).map(m=>m.text),[firstPrompt,'Synthetic reply from switch-a']);
    assert.deepEqual(dispatches,['switch-a']);
    const second=await reopened.start(primary.id,'Second synthetic user message',{
      idempotencyKey:'native.switch.second',expectedSettingsRevision:String(newRevision),
    });
    const b=await second.outcomePromise;
    assert.equal(b.status,'completed');
    const switchedReceipt=await reopened.modelSwitch.receipt(primary.id,second.turn.turnId);
    assert.equal(switchedReceipt.threadId,originalReceipt.threadId);
    assert.equal(switchedReceipt.admission?.modelId,'switch-b');
    assert.equal(switchedReceipt.admission?.settingsRevision,String(newRevision));
    assert.equal(switchedReceipt.admission?.applicationReleaseVersion,originalReceipt.admission.applicationReleaseVersion);
    assert.equal(switchedReceipt.admission?.releaseSelectionRevision,originalReceipt.admission.releaseSelectionRevision);
    assert.notEqual(switchedReceipt.admission?.activationVersion,originalReceipt.admission.activationVersion);
    assert.notEqual(switchedReceipt.admission?.agentProfileVersion,originalReceipt.admission.agentProfileVersion);
    assert.deepEqual(await reopened.modelSwitch.receipt(primary.id,originalReceipt.id),originalReceipt);
    assert.deepEqual((await reopened.history(primary.id)).map(m=>m.text),[
      firstPrompt,'Synthetic reply from switch-a','Second synthetic user message','Synthetic reply from switch-b',
    ]);
    assert.deepEqual(dispatches,['switch-a','switch-b']);
  }finally{await reopened.close();vaultKey.fill(0);}
});
