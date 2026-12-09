import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { createSqliteAgentControlStores } from '@victframework/store-sqlite';
import { openNativeGovernedToolQualification, openNativeProviderConfigurationQualification } from '../../src/host/native-fixture.ts';

test('owner grants a strict declared read subset only in the synthetic-governed release', async () => {
  const base=await mkdtemp(join(tmpdir(),'tori-governed-settings-'));
  const vaultKey=randomBytes(32);
  try {
    const {mkdir}=await import('node:fs/promises');
    const synthetic=join(base,'synthetic'), stock=join(base,'stock');
    await mkdir(synthetic,{mode:0o700}); await mkdir(stock,{mode:0o700});
    const runtime=await openNativeGovernedToolQualification({directory:synthetic,vaultKey});
    let saved:unknown, sessionId:string|undefined, withheldTurnId:string|undefined;
    try {
      const port=runtime.providerConnections!;
      const initial=await port.view();
      assert.equal(initial.defaultSelection,undefined);
      assert.equal(initial.modes.length,2);
      const [chat,governed]=initial.modes;
      assert.deepEqual(chat.capabilities,[]);
      assert.equal(governed.capabilities.length,2);
      const [granted,withheld]=governed.capabilities;
      assert.notEqual(granted.capabilityId,withheld.capabilityId);
      const [{id:routeId,models:[{id:modelId}]}]=initial.routes;
      const {view:added}=await port.mutate({action:'add',revision:initial.revision,routeId,
        label:'Synthetic qualification connection',modelIds:[modelId],secret:'synthetic-fixture-credential'});
      const connectionId=added.connections[0]!.id;
      const {view:enabled}=await port.mutate({action:'set-enabled',revision:added.revision,connectionId,enabled:true});
      const select=(revision:number,modeId:string,tools:unknown[])=>port.mutate({action:'set-default',revision,
        selection:{connectionId,modelId,modeId,tools}});
      await assert.rejects(select(enabled.revision,chat.id,[granted]),/TORI_SELECTION_UNAVAILABLE/);
      const session=runtime.sessions().find(row=>row.profileId==='tori')!;
      const {view:chatSaved}=await select(enabled.revision,chat.id,[]);
      const before=await runtime.start(session.id,'No tools for the normal synthetic chat.',{idempotencyKey:'chat',expectedSettingsRevision:String(chatSaved.revision)});
      assert.equal((await before.outcomePromise).status,'completed');
      assert.deepEqual(before.turn.admission?.allowedTools,[]);
      assert.equal(before.turn.admission?.behaviorMode,chat.id);
      const {view:readSaved}=await select(chatSaved.revision,governed.id,[granted]);
      const governedTurn=await runtime.start(session.id,'Look up the synthetic record.',{idempotencyKey:'read',expectedSettingsRevision:String(readSaved.revision)});
      assert.equal((await governedTurn.outcomePromise).status,'completed');
      assert.equal(governedTurn.turn.admission?.applicationId,'tori.stage01-governed-tool');
      assert.equal(governedTurn.turn.admission?.applicationReleaseVersion,before.turn.admission?.applicationReleaseVersion);
      assert.equal(governedTurn.turn.admission?.behaviorMode,governed.id);
      assert.equal(governedTurn.turn.admission?.settingsRevision,String(readSaved.revision));
      assert.deepEqual(governedTurn.turn.admission?.allowedTools,[granted]);
      assert.equal((await runtime.history(session.id)).at(-1)?.text,'The synthetic record was found.');
      saved=readSaved.defaultSelection; sessionId=session.id;
      const withheldTurn=await runtime.start(session.id,'Try the withheld synthetic lookup.',{idempotencyKey:'withheld',expectedSettingsRevision:String(readSaved.revision)});
      await withheldTurn.outcomePromise;
      withheldTurnId=withheldTurn.turn.turnId;
      assert.deepEqual(withheldTurn.turn.admission?.allowedTools,[granted]);
      const receipt=await runtime.modelSwitch!.receipt(session.id,governedTurn.turn.turnId);
      assert.deepEqual(receipt.admission,governedTurn.turn.admission);
      const audit=createSqliteAgentControlStores({path:join(synthetic,'switch-control.sqlite')});
      try {
        const invocations=await audit.invocations.listInvocationsForTurn(receipt.id);
        assert.deepEqual(invocations.map(({capabilityId,effect,status})=>({capabilityId,effect,status})),
          [{capabilityId:granted.capabilityId,effect:'read',status:'completed'}]);
        assert.deepEqual(await audit.invocations.listInvocationsForTurn(before.turn.turnId),[]);
        assert.deepEqual(await audit.invocations.listInvocationsForTurn(withheldTurnId),[]);
      } finally {audit.close();}
    } finally { await runtime.close(); }
    const reopened=await openNativeGovernedToolQualification({directory:synthetic,vaultKey});
    try {
      const restored=await reopened.providerConnections!.view();
      assert.deepEqual(restored.defaultSelection,saved);
      assert.ok(reopened.sessions().some(row=>row.id===sessionId));
      const after=await reopened.start(sessionId!,'Look up the synthetic record.',{idempotencyKey:'after-restart',expectedSettingsRevision:String(restored.revision)});
      assert.equal((await after.outcomePromise).status,'completed');
      assert.equal(after.turn.admission?.behaviorMode,'synthetic-governed-read');
      assert.equal(after.turn.admission?.settingsRevision,String(restored.revision));
      assert.deepEqual(after.turn.admission?.allowedTools,restored.defaultSelection?.tools);
    } finally {await reopened.close();}
    const normal=await openNativeProviderConfigurationQualification({directory:stock,vaultKey});
    try {
      const view=await normal.providerConnections!.view();
      assert.equal(view.modes.length,1);
      assert.deepEqual(view.modes[0]!.capabilities,[]);
    } finally { await normal.close(); }
  } finally {
    vaultKey.fill(0);
    if(!base.startsWith(join(tmpdir(),'tori-governed-settings-'))) throw new Error('unexpected fixture path');
    try { await rm(base,{recursive:true,force:true,maxRetries:3,retryDelay:100}); } catch(error) {
      if(process.platform!=='win32' || error?.code!=='EBUSY') throw error;
    }
  }
});
