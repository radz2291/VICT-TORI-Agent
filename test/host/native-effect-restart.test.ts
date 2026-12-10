import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdirSync, mkdtempSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import test from 'node:test';
import { defineContract } from '@victframework/contracts';
import { AgentTurnService } from '@victframework/control';
import {
  createDedicatedMastraStore, createDeterministicOfflineModel, createGovernedMemoryDeletionPort,
  MASTRA_ADAPTER_COMPATIBILITY, OFFLINE_MODEL_ID, OFFLINE_MODEL_PROVIDER,
  prepareMastraTurnExecutor, sanitizeCapabilityToolName, type CapabilityBridgeDeps,
} from '@victframework/mastra';
import {
  AgentProfileRegistry, AgentStreamHub, authenticatedActorContext,
  type AgentTurnAdmissionBinding,
} from '@victframework/runtime';
import { AGENT_PROFILE_SCHEMA, defineCapability } from '@victframework/sdk';
import { createSqliteAgentControlStores } from '@victframework/store-sqlite';

test('governed tool receipts survive reopen and Stop preserves uncertainty about an already-started effect', { timeout: 25_000 }, async t => {
  const scratch=join(process.cwd(),'.local-vict');
  mkdirSync(scratch,{recursive:true});
  const directory=mkdtempSync(join(scratch,'tori-stage01-effect-reopen-'));
  const week=7*24*60*60*1000;
  const memory=await createDedicatedMastraStore({
    dataDir:directory,retention:{messagesMaxAgeMs:week,threadsMaxAgeMs:week,spansMaxAgeMs:week},
  });
  const database=join(directory,'control.sqlite');
  const stores=createSqliteAgentControlStores({path:database});
  let storesClosed=false;
  try {
    const actorId='owner.fixture';
    await stores.actors.upsert({actorId,roles:[],scopes:['agent.turn.start','run.read'],status:'active',createdAt:Date.now()});
    const actor=authenticatedActorContext(await stores.actors.get(actorId),actorId);
    assert.ok(actor);
    const primary={id:'fixture.read',revision:'1'};
    const input=defineContract<unknown>({id:'fixture.lookup.input',revision:'1',
      descriptiveJsonSchema:{type:'object',properties:{key:{type:'string'}},required:['key'],additionalProperties:false},
      parse: value=>typeof value==='object'&&value!==null&&Object.keys(value).length===1&&
        'key' in value&&typeof value.key==='string'?{ok:true,value}:
        {ok:false,issues:[{code:'invalid_type',path:'key',message:'Expected a fixture key.'}]},
    });
    let confirmedInvocations=0;
    const stopKey='stop-synthetic-argument-not-for-receipts';
    const started=Promise.withResolvers<AbortSignal>();
    const release=new AbortController();
    const read=defineCapability({
      ...primary,effect:'read',input,
      async invoke(arg,ctx){
        if ((arg as {key:string}).key===stopKey) {
          // The capability itself starts before Stop and exits without
          // confirming the external outcome. Its receipt must not claim success.
          assert.ok(ctx.signal,'VICT must pass the tool cancellation signal');
          started.resolve(ctx.signal);
          await delay(12_000,undefined,{signal:AbortSignal.any([release.signal,ctx.signal])});
        }
        confirmedInvocations++;
        return {found:true};
      },
    });
    const definitions=new Map([[read.id,read]]);
    const registry=new AgentProfileRegistry({resolveCapabilityRevision:(id,revision)=>definitions.get(id)?.revision===revision});
    const instructions={id:'fixture.read.instructions',revision:'1'};
    const memoryPolicy={id:'fixture.read.memory',revision:'1'};
    registry.installArtifacts([
      {kind:'instructions',...instructions,text:'Read the synthetic fixture only.'},
      {kind:'memory-policy',...memoryPolicy,config:{lastMessages:4,workingMemory:{enabled:false},semanticRecall:false}},
    ]);
    registry.registerProfile({schema:AGENT_PROFILE_SCHEMA,id:'tori.tool-fixture',revision:'1',instructions,memoryPolicy,
      modelProfile:{id:'fixture-model',revision:'1',provider:OFFLINE_MODEL_PROVIDER,routerModel:OFFLINE_MODEL_PROVIDER+'/'+OFFLINE_MODEL_ID},
      generation:{},turnPolicy:{maxSteps:3,maxToolCalls:2,onLimit:'fail-closed'},
      adapter:MASTRA_ADAPTER_COMPATIBILITY,capabilities:[primary]});
    const activation=registry.activateAgentProfile({id:'tori.tool-fixture',revision:'1'});
    const grant=[{capabilityId:primary.id,capabilityRevision:primary.revision}];
    const allowPrompt='Read the synthetic fixture.';
    const stopPrompt='Stop after the governed read has started.';
    const canary='synthetic-argument-not-for-receipts';
    const model=createDeterministicOfflineModel({script:{
      [allowPrompt]:{kind:'tool-call',toolName:sanitizeCapabilityToolName(primary.id),args:{key:canary},thenText:'Fixture read completed.'},
      [stopPrompt]:{kind:'tool-call',toolName:sanitizeCapabilityToolName(primary.id),args:{key:stopKey},thenText:'LATE_ANSWER_MUST_NOT_SURVIVE'},
    }});
    const {coordinator:threadCoordinator}=createGovernedMemoryDeletionPort({store:memory.store,actorId});
    const hub=new AgentStreamHub({ledger:stores.streamLedger});
    let service:AgentTurnService;
    const bridge:CapabilityBridgeDeps={
      resolveCapability:(id,revision)=>{
        const cap=definitions.get(id);
        return cap?.revision===revision?cap:undefined;
      },
      async invoke(cap,arg,ctx){
        const records=await stores.invocations.listInvocationsForTurn(ctx.victTurnId);
        assert.equal(records.length,1,'claim exists before real tool invocation');
        assert.equal(records[0]?.status,'running');
        return cap.invoke(arg,ctx as Parameters<typeof cap.invoke>[1]);
      },
      recordInvocationIntent:args=>service.recordToolInvocationIntent(args),
      claimInvocationRun:args=>stores.invocations.claimInvocationRun(args),
      settleInvocationRun:args=>stores.invocations.settleInvocationRun(args),
      settleInvocationPending:args=>stores.invocations.settleInvocationPending(args),
      reconcileAbandonedRun:args=>stores.invocations.reconcileAbandonedRun(args),
      requestApproval:args=>service.requestApproval(args),
      consumeApproval:args=>service.consumeApproval(args),
      updateInvocationStatus:args=>stores.invocations.updateInvocationStatus(args),
    };
    const {executor,capabilityTools,productAgent}=prepareMastraTurnExecutor({stores,hub,activation,allowedTools:grant,
      agentConfig:{store:memory.store,threadCoordinator,modelFactory:()=>model,tracing:{sampling:{type:'never'}}},
      capabilityBridge:bridge,
    });
    assert.deepEqual(Object.keys(capabilityTools),[sanitizeCapabilityToolName(primary.id)]);
    const binding:AgentTurnAdmissionBinding={
      schema:'vict.agent-turn-admission@1',applicationId:'tori.tool-fixture',applicationReleaseVersion:'fixture-release',
      releaseSelectionRevision:1,selectionId:'fixture-selection',settingsRevision:'1',policyRevision:'1',
      agentProfileVersion:activation.agentProfileVersion,activationVersion:activation.activationVersion,
      providerConnectionId:'offline.fixture',providerId:OFFLINE_MODEL_PROVIDER,modelId:OFFLINE_MODEL_ID,
      behaviorMode:'normal',allowedTools:grant,
    };
    service=new AgentTurnService({stores,resolveAdmission:request=>
      request.actor.actorId===actorId?{binding,executor}:undefined,
      ids:{turnId:randomUUID,streamId:randomUUID,invocationId:randomUUID,approvalId:randomUUID,idempotencyKey:randomUUID,cancelId:randomUUID},
    });
    // This is a fixture-owned observation of the public workflow storage
    // boundary; production has no equivalent shutdown barrier in this test.
    const firstDelete=Promise.withResolvers<void>();
    const deleteEntered=Promise.withResolvers<void>();
    const deleteRelease=Promise.withResolvers<void>();
    const deleteCompleted=Promise.withResolvers<void>();
    const probe=process.env.TORI_PROBE_MASTRA_SHUTDOWN==='1';
    let firstRunId:string|undefined;
    let deleteSettled=false;
    if(probe){
      const workflowStore=await memory.store.getStore('workflows');
      assert.ok(workflowStore);
      const originalDelete=workflowStore.deleteWorkflowRunById.bind(workflowStore);
      workflowStore.deleteWorkflowRunById=async args=>{
        if(firstRunId===undefined || firstRunId===args.runId) {
          firstRunId=args.runId;
          await originalDelete(args);
          firstDelete.resolve();
          return;
        }
        deleteEntered.resolve();
        await deleteRelease.promise;
        try {await originalDelete(args);}
        finally {deleteSettled=true;deleteCompleted.resolve();}
      };
    }
    const allowed=await service.startTurn(actor,{threadId:'fixture.allowed',input:allowPrompt,idempotencyKey:'fixture-allowed'});
    assert.equal((await allowed.outcomePromise).status,'completed');
    const receipts=await stores.invocations.listInvocationsForTurn(allowed.turn.turnId);
    assert.equal(receipts.length,1);
    assert.equal(confirmedInvocations,1);
    const receipt=receipts[0]!;
    assert.equal(receipt.turnId,allowed.turn.turnId);
    assert.equal(receipt.actorId,actorId);
    assert.equal(receipt.capabilityId,primary.id);
    assert.equal(receipt.capabilityRevision,primary.revision);
    assert.equal(receipt.effect,'read');
    assert.equal(receipt.approvalRequired,false);
    assert.equal(receipt.status,'completed');
    assert.doesNotMatch(JSON.stringify(receipt),new RegExp(canary));
    const durableEvents=await stores.streamLedger.listEventsFrom(allowed.turn.streamId,0);
    assert.equal(durableEvents.filter(event=>event.kind==='tool.completed').length,1);
    if(probe) await firstDelete.promise;
    const stopped=await service.startTurn(actor,{
      threadId:'fixture.stopped',input:stopPrompt,idempotencyKey:'fixture-stopped',
    });
    let timeout:ReturnType<typeof setTimeout>|undefined;
    try {
      const signal=await Promise.race([
        started.promise,
        new Promise<never>((_,reject)=>{
          timeout=setTimeout(()=>reject(new Error('Tool did not reach the invocation boundary')),5_000);
        }),
      ]);
      const [running]=await stores.invocations.listInvocationsForTurn(stopped.turn.turnId);
      assert.equal(running?.status,'running');
      assert.equal((await service.cancelTurn(actor,{turnId:stopped.turn.turnId})).accepted,true);
      assert.equal((await stopped.outcomePromise).status,'cancelled');
      assert.equal(signal.aborted,true);
      for(let attempt=0;attempt<100;attempt++){
        const [row]=await stores.invocations.listInvocationsForTurn(stopped.turn.turnId);
        if(row?.status!=='running') break;
        await delay(10);
      }
      const abandoned=await stores.invocations.listInvocationsForTurn(stopped.turn.turnId);
      assert.equal(abandoned.length,1);
      assert.equal(abandoned[0]?.status,'outcome_unknown');
      assert.equal(abandoned[0]?.errorCode,'VICT_CAPABILITY_OUTCOME_UNKNOWN');
      assert.equal(confirmedInvocations,1);
      if(probe){
        await deleteEntered.promise;
        try {
          // Diagnostic for this pinned adapter only. Retire after upstream
          // flush is proven to include pending workflow storage cleanup.
          await productAgent.flush();
          assert.equal(deleteSettled,false,'Diagnostic is only meaningful with the storage delete held');
          t.diagnostic('Public productAgent.flush returned before the held workflow delete settled');
        } finally {deleteRelease.resolve();}
        await deleteCompleted.promise;
      }
      stores.close();
      storesClosed=true;

      const reopened=createSqliteAgentControlStores({path:database});
      try {
        assert.deepEqual(await reopened.invocations.listInvocationsForTurn(allowed.turn.turnId),receipts);
        assert.deepEqual(await reopened.invocations.listInvocationsForTurn(stopped.turn.turnId),abandoned);
        assert.equal((await reopened.turns.getTurn(allowed.turn.turnId))?.status,'completed');
        assert.equal((await reopened.turns.getTurn(stopped.turn.turnId))?.status,'cancelled');
        const replay=await reopened.streamLedger.listEventsFrom(stopped.turn.streamId,0);
        assert.doesNotMatch(JSON.stringify(replay),/LATE_ANSWER_MUST_NOT_SURVIVE|stop-synthetic-argument-not-for-receipts/);
        assert.equal(replay.filter(event=>event.kind==='response.cancelled').length,1);
        assert.equal(replay.filter(event=>event.kind==='tool.completed').length,0);
      } finally {reopened.close();}
    } finally {
      clearTimeout(timeout);
      release.abort();
      deleteRelease.resolve();
      await stopped.outcomePromise;
    }
  } finally {
    try {await memory.close();} finally {if (!storesClosed) stores.close();}
  }
});