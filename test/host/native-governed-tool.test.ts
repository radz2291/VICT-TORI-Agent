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
  AgentProfileRegistry, AgentStreamHub, authenticatedActorContext, createInMemoryAgentControlStores,
  type AgentTurnAdmissionBinding,
} from '@victframework/runtime';
import { AGENT_PROFILE_SCHEMA, defineCapability } from '@victframework/sdk';

test('governed native reads leave exact receipts, refuse ungranted reads, and complete, stop or exhaust a bounded policy', async (t) => {
  const scratch=join(process.cwd(),'.local-vict');
  mkdirSync(scratch,{recursive:true});
  const directory=mkdtempSync(join(scratch,'tori-stage01-tool-'));
  const week=7*24*60*60*1000;
  const memory=await createDedicatedMastraStore({
    dataDir:directory,retention:{messagesMaxAgeMs:week,threadsMaxAgeMs:week,spansMaxAgeMs:week},
  });
  try {
    const actorId='owner.fixture';
    const stores=createInMemoryAgentControlStores();
    await stores.actors.upsert({actorId,roles:[],scopes:['agent.turn.start','agent.turn.cancel','run.read'],status:'active',createdAt:Date.now()});
    const actor=authenticatedActorContext(await stores.actors.get(actorId),actorId);
    assert.ok(actor);
    const primary={id:'fixture.read',revision:'1'};
    const withheld={id:'fixture.withheld',revision:'1'};
    const input=defineContract<unknown>({id:'fixture.lookup.input',revision:'1',
      descriptiveJsonSchema:{type:'object',properties:{key:{type:'string'}},required:['key'],additionalProperties:false},
      parse: value=>typeof value==='object'&&value!==null&&Object.keys(value).length===1&&
        'key' in value&&typeof value.key==='string'?{ok:true,value}:
        {ok:false,issues:[{code:'invalid_type',path:'key',message:'Expected a fixture key.'}]},
    });
    let confirmedInvocations=0;
    let withheldInvocations=0;
    const read=defineCapability({ ...primary, effect:'read', input, invoke(){confirmedInvocations++;return {found:true};} });
    const forbidden=defineCapability({ ...withheld, effect:'read', input, invoke(){withheldInvocations++;return {found:true};} });
    const definitions=new Map([[read.id,read],[forbidden.id,forbidden]]);
    const registry=new AgentProfileRegistry({resolveCapabilityRevision:(id,revision)=>definitions.get(id)?.revision===revision});
    const instructions={id:'fixture.read.instructions',revision:'1'};
    const memoryPolicy={id:'fixture.read.memory',revision:'1'};
    registry.installArtifacts([
      {kind:'instructions',...instructions,text:'Read the synthetic fixture only.'},
      {kind:'memory-policy',...memoryPolicy,config:{lastMessages:4,workingMemory:{enabled:false},semanticRecall:false}},
    ]);
    const profile={schema:AGENT_PROFILE_SCHEMA,id:'tori.tool-fixture',revision:'1',instructions,memoryPolicy,
      modelProfile:{id:'fixture-model',revision:'1',provider:OFFLINE_MODEL_PROVIDER,routerModel:OFFLINE_MODEL_PROVIDER+'/'+OFFLINE_MODEL_ID},
      generation:{},
      adapter:MASTRA_ADAPTER_COMPATIBILITY,capabilities:[primary,withheld]} as const;
    registry.registerProfile({...profile,turnPolicy:{schema:'vict.agent-turn-policy@2',mode:'until-completion-or-cancel'}});
    registry.registerProfile({...profile,revision:'bounded',turnPolicy:{maxSteps:8,maxToolCalls:2,onLimit:'fail-closed'}});
    registry.registerProfile({...profile,revision:'steps',turnPolicy:{maxSteps:2,maxToolCalls:8,onLimit:'fail-closed'}});
    const activation=registry.activateAgentProfile({id:'tori.tool-fixture',revision:'1'});
    const grant=[{capabilityId:primary.id,capabilityRevision:primary.revision}];
    const allowPrompt='Read the synthetic fixture.';
    const denyPrompt='Ask for the withheld fixture.';
    const longPrompt='Read 66 synthetic records consecutively.';
    const stopPrompt='Start 66 synthetic reads and wait at the sixth request.';
    const longResult='All 66 governed reads completed.';
    const canary='synthetic-argument-not-for-receipts';
    const offline=createDeterministicOfflineModel({script:{
      [allowPrompt]:{kind:'tool-call',toolName:sanitizeCapabilityToolName(primary.id),args:{key:canary},thenText:'Fixture read completed.'},
      [denyPrompt]:{kind:'tool-call',toolName:sanitizeCapabilityToolName(withheld.id),args:{key:canary},thenText:'Fixture rejected.'},
      [stopPrompt]:{kind:'tool-chain',calls:Array.from({length:66},(_,i)=>({toolName:sanitizeCapabilityToolName(primary.id),args:{key:'stopped-fixture-'+i}})),thenText:'The stopped response must not complete.'},
      [longPrompt]:{kind:'tool-chain',calls:Array.from({length:66},(_,i)=>({
        toolName:sanitizeCapabilityToolName(primary.id), args:{key:'fixture-'+i},
      })),thenText:longResult},
    }});
    let stopSequence = false;
    let requestAtStop: AbortSignal | undefined;
    const model={...offline,async doStream(request:Parameters<typeof offline.doStream>[0]){
      if(stopSequence && confirmedInvocations===72){
        requestAtStop=request.abortSignal;
        if(!requestAtStop)throw new Error('Expected an abort signal on the native provider request.');
        await delay(5000,undefined,{signal:requestAtStop});
        throw new Error('Expected the cancellation to abort the delayed model request.');
      }
      return offline.doStream(request);
    }};
    const {coordinator:threadCoordinator}=createGovernedMemoryDeletionPort({store:memory.store,actorId});
    const hub=new AgentStreamHub({ledger:stores.streamLedger});
    let service:AgentTurnService;
    const invocationAttempts:string[]=[];
    const bridge:CapabilityBridgeDeps={
      resolveCapability:(id,revision)=>{
        const cap=definitions.get(id);
        return cap?.revision===revision?cap:undefined;
      },
      async invoke(cap,arg,ctx){
        invocationAttempts.push(cap.id);
        const records=await stores.invocations.listInvocationsForTurn(allowTurnId!);
        assert.equal(records.filter(record=>record.status==='running').length,1,'exactly one claim is running before the invocation');
        assert.ok(records.every(record=>record.status==='running'||record.status==='completed'));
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
    let allowTurnId:string|undefined;
    const prepare=(selected:typeof activation)=>prepareMastraTurnExecutor({stores,hub,activation:selected,allowedTools:grant,
      agentConfig:{store:memory.store,threadCoordinator,modelFactory:()=>model,tracing:{sampling:{type:'never'}}},
      capabilityBridge:{
        ...bridge,
        recordInvocationIntent: args=>{
          if(args.capabilityId===read.id)allowTurnId=args.turnId;
          return bridge.recordInvocationIntent(args);
        },
      },
    });
    const {executor,capabilityTools}=prepare(activation);
    const boundedActivation=registry.activateAgentProfile({id:profile.id,revision:'bounded'});
    const boundedExecutor=prepare(boundedActivation).executor;
    const stepActivation=registry.activateAgentProfile({id:profile.id,revision:'steps'});
    const stepExecutor=prepare(stepActivation).executor;
    assert.deepEqual(Object.keys(capabilityTools),[sanitizeCapabilityToolName(primary.id)]);
    const binding:AgentTurnAdmissionBinding={
      schema:'vict.agent-turn-admission@1',applicationId:'tori.tool-fixture',applicationReleaseVersion:'fixture-release',
      releaseSelectionRevision:1,selectionId:'fixture-selection',settingsRevision:'1',policyRevision:'1',
      agentProfileVersion:activation.agentProfileVersion,activationVersion:activation.activationVersion,
      providerConnectionId:'offline.fixture',providerId:OFFLINE_MODEL_PROVIDER,modelId:OFFLINE_MODEL_ID,
      behaviorMode:'normal',allowedTools:grant,
    };
    service=new AgentTurnService({stores,resolveAdmission:request=>
      request.actor.actorId!==actorId?undefined:request.threadId.startsWith('fixture.bounded')?
        {binding:{...binding,agentProfileVersion:boundedActivation.agentProfileVersion,
          activationVersion:boundedActivation.activationVersion},executor:boundedExecutor}:
        request.threadId.startsWith('fixture.step.')?
        {binding:{...binding,agentProfileVersion:stepActivation.agentProfileVersion,
          activationVersion:stepActivation.activationVersion},executor:stepExecutor}:
        {binding,executor},
      ids:{turnId:randomUUID,streamId:randomUUID,invocationId:randomUUID,approvalId:randomUUID,idempotencyKey:randomUUID,cancelId:randomUUID},
    });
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
    const denied=await service.startTurn(actor,{threadId:'fixture.denied',input:denyPrompt,idempotencyKey:'fixture-denied'});
    await denied.outcomePromise;
    assert.equal(withheldInvocations,0);
    assert.deepEqual(invocationAttempts,[primary.id]);
    assert.deepEqual(await stores.invocations.listInvocationsForTurn(denied.turn.turnId),[]);

    const long=await service.startTurn(actor,{threadId:'fixture.long',input:longPrompt,idempotencyKey:'fixture-long'});
    assert.equal((await long.outcomePromise).status,'completed');
    const chain=await stores.invocations.listInvocationsForTurn(long.turn.turnId);
    assert.equal(chain.length,66);
    assert.equal(new Set(chain.map(occurrence=>occurrence.invocationId)).size,66);
    assert.ok(chain.every(occurrence=>occurrence.status==='completed' && occurrence.capabilityId===primary.id && occurrence.actorId===actorId));
    assert.equal(confirmedInvocations,67);
    assert.equal(withheldInvocations,0);
    const chainEvents=await stores.streamLedger.listEventsFrom(long.turn.streamId,0);
    assert.equal(chainEvents.filter(event=>event.kind==='tool.completed').length,66);
    assert.equal(chainEvents.filter(event=>event.kind==='tool.failed').length,0);
    assert.ok(chainEvents.some(event=>event.kind==='response.completed'));

    stopSequence=true;
    const interrupted=await service.startTurn(actor,{threadId:'fixture.stop',input:stopPrompt,idempotencyKey:'fixture-stop'});
    for(let i=0;i<100&&!requestAtStop;i++)await delay(20);
    assert.ok(requestAtStop,'the next Mastra request should be held after five real governed calls');
    assert.equal(confirmedInvocations,72);
    const cancel=await service.cancelTurn(actor,{turnId:interrupted.turn.turnId});
    assert.equal(cancel.accepted,true);
    const stopped=await interrupted.outcomePromise;
    assert.equal(stopped.status,'cancelled');
    assert.equal(requestAtStop.aborted,true,'the in-flight Mastra model request was aborted');
    const partial=await stores.invocations.listInvocationsForTurn(interrupted.turn.turnId);
    assert.equal(partial.length,5);
    assert.ok(partial.every(occurrence=>occurrence.status==='completed' && occurrence.capabilityId===primary.id));
    assert.equal(confirmedInvocations,72,'no remaining reads may occur after Stop');
    const stopEvents=await stores.streamLedger.listEventsFrom(interrupted.turn.streamId,0);
    assert.equal(stopEvents.filter(event=>event.kind==='tool.completed').length,5);
    assert.ok(!stopEvents.some(event=>event.kind==='response.completed'));

    await t.test('finite tool budget prevents further effects and fails closed', async ()=> {
      stopSequence=false;
      for (const suffix of ['one','two']) {
        const limited=await service.startTurn(actor,{threadId:'fixture.bounded.'+suffix,input:longPrompt,idempotencyKey:'fixture-bounded-'+suffix});
        const outcome=await limited.outcomePromise;
        assert.equal(outcome.status,'failed', 'Observed completed effects: '+(confirmedInvocations-72));
        const events=await stores.streamLedger.listEventsFrom(limited.turn.streamId,0);
        assert.match(JSON.stringify(events),/VICT_AGENT_TOOL_LIMIT_EXCEEDED/);
        assert.ok(!events.some(event=>event.kind==='response.completed'));
        const limitedReceipts=await stores.invocations.listInvocationsForTurn(limited.turn.turnId);
        assert.equal(limitedReceipts.filter(entry=>entry.status==='completed').length,2);
      }
      assert.equal(confirmedInvocations,76,'each bounded turn allows two protected effects, no more');
    });
    await t.test('step limit allows a natural final answer and rejects an unfinished tool sequence',async ()=> {
      const within=await service.startTurn(actor,{threadId:'fixture.step.within',input:allowPrompt,idempotencyKey:'fixture-step-within'});
      assert.equal((await within.outcomePromise).status,'completed');
      const limited=await service.startTurn(actor,{threadId:'fixture.step.limited',input:longPrompt,idempotencyKey:'fixture-step-limited'});
      const outcome=await limited.outcomePromise;
      assert.equal(outcome.status,'failed');
      const events=await stores.streamLedger.listEventsFrom(limited.turn.streamId,0);
      assert.equal(outcome.errorCode,'VICT_AGENT_STEP_LIMIT_EXCEEDED');
      assert.ok(!events.some(event=>event.kind==='response.completed'));
      const limitedReceipts=await stores.invocations.listInvocationsForTurn(limited.turn.turnId);
      assert.equal(limitedReceipts.filter(entry=>entry.status==='completed').length,2);
    });
  } finally {
    await memory.close();
  }
});
