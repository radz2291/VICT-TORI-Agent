import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {AgentTurnService} from '@victframework/control';
import {defineCapability,defineContract} from '@victframework/sdk';
import {createSqliteAgentControlStores} from '@victframework/store-sqlite';
import {DatabaseSync} from 'node:sqlite';
import test from 'node:test';
import {MASTRA_ADAPTER_COMPATIBILITY,buildCapabilityTools,canonicalArgDigest,runWithBridgeTurnScope,sanitizeCapabilityToolName} from '@victframework/mastra';
import {AgentProfileRegistry,authenticatedActorContext,VICT_EFFECT_POLICY_IDENTITY,type AgentToolInvocationRecord} from '@victframework/runtime';
import {openProposalQualificationPermit,stage04QualificationRoute,type ProposalPermitScope} from '../../src/stage04/live/proposal-permit.ts';

const scope:ProposalPermitScope={
  ...stage04QualificationRoute,actorId:'local-owner-fixture',workspaceId:'disposable-fiction',sessionId:'fixture-session',
  threadId:'fixture-thread',providerConnectionId:'fixture-no-connection',settingsRevision:'17',policyRevision:'21',
  agentActivation:'agent-activation-1',releaseVersion:'isolate-v1',selectionRevision:1,extensionEpoch:'epoch1',
  workflowActivation:'workflow-activation-1',capabilityId:'tori.preview-proof.propose',capabilityRevision:'1',
  packageDigest:'sha256:'+'a'.repeat(64),programDigest:'sha256:'+'b'.repeat(64),
  proposalResource:'preview-only',brokerInputDigest:'sha256:'+'d'.repeat(64),
};
const input={recipe:'fictional-film-practice-log'};
const consent={scope,expectedInput:input,consentReference:'synthetic-consent-fixture',
  expiresAt:200,operation:'candidate.prepare',environment:'disposable-stage04-qualification'} as const;
const record:AgentToolInvocationRecord={
  invocationId:'invocation-1',turnId:'turn-1',toolCallId:'tool-call-1',toolName:scope.capabilityId,
  capabilityId:scope.capabilityId,capabilityRevision:'1',effect:'write',idempotencyKey:'native-key-1',
  actorId:scope.actorId,argDigest:canonicalArgDigest(input),argumentSummary:'object(1 fields)',status:'running',
  createdAt:100,updatedAt:101,completedAt:undefined,resultSummary:undefined,errorCode:undefined,
  approvalRequired:false,approvalDisposition:'host-policy-write-without-separate-approval',
  effectPolicyIdentity:VICT_EFFECT_POLICY_IDENTITY,runFenceToken:'real-bridge-fence-integration-pending',
};
const binding={
  actorId:scope.actorId,workspaceId:scope.workspaceId,originSessionId:scope.sessionId,nativeRunId:'real-native-run',
  operationId:record.idempotencyKey,effect:'candidate.prepare',resource:scope.proposalResource,
  programDigest:scope.programDigest,inputDigest:scope.brokerInputDigest,
  selection:{release:scope.releaseVersion,occurrence:String(scope.selectionRevision)},
};
test('qualification permit cannot leave its exact proposal scope or be rearmed/claimed twice',()=>{
  const db=new DatabaseSync(':memory:');
  try{
    let now=102,current=true;
    const open=()=>openProposalQualificationPermit(db,consent,{now:()=>now,isCurrent:()=>current});
    const permit=open(), sig=new AbortController(), attempt={scope,record,input,signal:sig.signal};
    const ref={capabilityId:scope.capabilityId,capabilityRevision:'1'};
    assert.throws(open,/QUALIFICATION_DENIED/);
    assert.throws(()=>openProposalQualificationPermit(db,{...consent,expiresAt:250},{now:()=>now,isCurrent:()=>true}),
      /QUALIFICATION_DENIED/);
    assert.equal(permit.policyFor(scope,[]) ,undefined);
    assert.equal(permit.policyFor(scope,[ref,ref]),undefined);
    assert.equal(permit.policyFor(scope,[{...ref,capabilityRevision:'2'}]),undefined);
    for(const change of [{selectionRevision:2},{settingsRevision:'next'},{workspaceId:'another'},
      {sessionId:'another'},{extensionEpoch:'epoch2'},{providerConnectionId:'another'},{programDigest:'sha256:'+'c'.repeat(64)}]){
      const stale={...scope,...change};
      assert.equal(permit.policyFor(stale,[ref]),undefined);
      assert.throws(()=>permit.claim({...attempt,scope:stale}),/QUALIFICATION_DENIED/);
    }
    assert.throws(()=>permit.claim({...attempt,input:{recipe:'install-extension'}}),/QUALIFICATION_DENIED/);
    assert.throws(()=>permit.claim({...attempt,record:{...record,approvalRequired:true}}),/QUALIFICATION_DENIED/);
    assert.throws(()=>permit.claim({...attempt,record:{...record,status:'intent'}}),/QUALIFICATION_DENIED/);
    assert.deepEqual(permit.policyFor(scope,[ref])?.entries,[ref]);
    assert.throws(()=>permit.claim(attempt),/QUALIFICATION_DENIED/);
    assert.equal(permit.beginTurn(scope,record.turnId,sig.signal),true);
    assert.equal(permit.beginTurn(scope,'another-turn',sig.signal),false);
    const owned=permit.claim(attempt);
    assert.equal(permit.policyFor(scope,[ref]),undefined);
    assert.equal(owned.nativeInvocationId,record.invocationId);
    assert.equal(owned.idempotencyKey,record.idempotencyKey);
    for(const key of [record.idempotencyKey,'next-key']){
      assert.throws(()=>permit.claim({...attempt,record:{...record,idempotencyKey:key}}),/QUALIFICATION_DENIED/);
    }
    const authorize=owned.bindBrokerRun(scope,binding.nativeRunId);
    assert.throws(()=>owned.bindBrokerRun(scope,'another-run'),/QUALIFICATION_DENIED/);
    assert.equal(authorize(binding,'commit'),'allow');
    for(const bad of [{operationId:'other-key'},{nativeRunId:'other-run'},{originSessionId:'other-session'},
      {resource:'other-resource'},{inputDigest:scope.programDigest},{effect:'artifact.append'}]){
      assert.equal(authorize({...binding,...bad},'commit'),'denied');
    }
    current=false;
    assert.equal(authorize(binding,'commit'),'denied');
    current=true;now=200;
    assert.equal(authorize(binding,'commit'),'denied');
    now=201;
    owned.close();
    assert.equal(authorize(binding,'commit'),'denied');
  }finally{db.close();}
});

test('in-flight broker check observes Stop and revocation and never authorizes another operation',()=>{
  const db=new DatabaseSync(':memory:');
  try{
    const first=openProposalQualificationPermit(db,consent,{now:()=>102,isCurrent:()=>true});
    const sig=new AbortController();
    assert.equal(first.beginTurn(scope,record.turnId,sig.signal),true);
    const owned=first.claim({scope,signal:sig.signal,input,record});
    const authorize=owned.bindBrokerRun(scope,binding.nativeRunId);
    assert.equal(authorize(binding,'read'),'denied');
    assert.equal(authorize(binding,'commit'),'allow');
    sig.abort();
    assert.equal(authorize(binding,'commit'),'denied');
    const next=openProposalQualificationPermit(db,{...consent,consentReference:'another-synthetic-test'},
      {now:()=>102,isCurrent:()=>true});
    const spare=new AbortController();
    assert.equal(next.beginTurn(scope,record.turnId,spare.signal),true);
    const begun=next.claim({scope,signal:spare.signal,input,record});
    const mounted=begun.bindBrokerRun(scope,binding.nativeRunId);
    next.revoke();
    assert.equal(mounted(binding,'commit'),'denied');
    assert.equal(next.policyFor(scope,[record]),undefined);
  }finally{db.close();}
});

// Real installed native bridge and turn store, deliberately no model or provider.
// This verifies decision semantics; it is not installed-builder or live evidence.
test('selected native bridge stamps true quiet-write disposition and withholds a second proposal',async()=>{
  const db=new DatabaseSync(':memory:');
  const stores=createSqliteAgentControlStores({database:db});
  try{
    const cap=defineCapability({id:scope.capabilityId,revision:scope.capabilityRevision,effect:'write',idempotency:'keyed',
      input:defineContract({id:'tori.preview-proof.input',revision:'1',expected:'Exact fictional recipe',
        descriptiveJsonSchema:{type:'object',required:['recipe'],properties:{recipe:{type:'string'}}},
        parse(value){return typeof value==='object'&&value!==null&&'recipe' in value&&value.recipe===input.recipe
          ?{ok:true,value:input}:{ok:false,issues:[{path:'recipe',code:'invalid_type',message:'Unknown recipe.'}]};},
      }),
      invoke(){throw Error('Native bridge must use the registered launcher authority');},
    });
    const registry=new AgentProfileRegistry({resolveCapabilityRevision:(id,revision)=>id===cap.id&&revision===cap.revision});
    const instructions={id:'fixture.instructions',revision:'1'},memoryPolicy={id:'fixture.memory',revision:'1'};
    registry.installArtifacts([
      {kind:'instructions',...instructions,text:'Isolated test only'},
      {kind:'memory-policy',...memoryPolicy,config:{lastMessages:2,workingMemory:{enabled:false},semanticRecall:false}},
    ]);
    registry.registerProfile({schema:'vict.agent-profile@1',id:'fixture.builder',revision:'1',instructions,memoryPolicy,
      modelProfile:{id:'fixture.model',revision:'1',provider:'fixture',routerModel:'fixture/test'},generation:{},
      adapter:MASTRA_ADAPTER_COMPATIBILITY,turnPolicy:{schema:'vict.agent-turn-policy@2',mode:'until-completion-or-cancel'},capabilities:[{id:cap.id,revision:cap.revision}]});
    const activation=registry.activateAgentProfile({id:'fixture.builder',revision:'1'});
    const scoped={...scope,agentActivation:activation.activationVersion};
    const permit=openProposalQualificationPermit(db,{...consent,scope:scoped},{now:()=>102,isCurrent:()=>true});
    const ref={capabilityId:cap.id,capabilityRevision:cap.revision};
    const quiet=permit.policyFor(scoped,[ref]);
    assert.ok(quiet);
    await stores.actors.upsert({actorId:scoped.actorId,roles:[],scopes:['agent.turn.start','run.read'],status:'active',createdAt:Date.now()});
    const actor=authenticatedActorContext(await stores.actors.get(scoped.actorId),scoped.actorId);
    let writes=0,approvalRequests=0;
    const outputs:unknown[]=[];
    const tool=buildCapabilityTools(activation,{
      quietWriteApprovals:quiet,resolveCapability:()=>cap,
      async invoke(_cap,args,ctx){
        const bridge=ctx as typeof ctx & {victInvocationId?:string};
        const invocation=await stores.invocations.getInvocation(bridge.victInvocationId!);
        assert.ok(invocation);
        const begun=permit.claim({scope:scoped,input:args,record:invocation,signal:ctx.signal!});
        const canCommit=begun.bindBrokerRun(scoped,binding.nativeRunId);
        assert.equal(canCommit({...binding,operationId:invocation.idempotencyKey},'commit'),'allow');
        writes++;
        begun.close();
        return {prepared:true};
      },
      recordInvocationIntent:args=>service.recordToolInvocationIntent(args),
      claimInvocationRun:args=>stores.invocations.claimInvocationRun(args),
      settleInvocationRun:args=>stores.invocations.settleInvocationRun(args),
      settleInvocationPending:args=>stores.invocations.settleInvocationPending(args),
      reconcileAbandonedRun:args=>stores.invocations.reconcileAbandonedRun(args),
      async requestApproval(){approvalRequests++;throw Error('No per-invocation approval for this scoped native policy');},
      consumeApproval:args=>service.consumeApproval(args),
      updateInvocationStatus:args=>stores.invocations.updateInvocationStatus(args),
    })[sanitizeCapabilityToolName(cap.id)] as {execute(input:unknown,context:{toolCallId:string}):Promise<unknown>};
    const service=new AgentTurnService({stores,resolveAdmission:request=>request.actor.actorId===actor.actorId&&request.threadId===scoped.threadId?{
      binding:{schema:'vict.agent-turn-admission@1',applicationId:'fixture.builder',applicationReleaseVersion:scoped.releaseVersion,
        releaseSelectionRevision:scoped.selectionRevision,selectionId:'exact-fixture-policy',settingsRevision:scoped.settingsRevision,
        policyRevision:scoped.policyRevision,agentProfileVersion:activation.agentProfileVersion,activationVersion:activation.activationVersion,
        providerConnectionId:scoped.providerConnectionId,providerId:scoped.providerId,modelId:scoped.modelId,behaviorMode:'fixture',
        allowedTools:[ref]},
      executor:{agentProfileVersion:activation.agentProfileVersion,activationVersion:activation.activationVersion,
        async executeTurn(command,handle){
          return runWithBridgeTurnScope({...command,agentProfileVersion:activation.agentProfileVersion,abortSignal:handle.abortSignal},async()=>{
            if(command.input==='Fictional fixture'&&writes===0)
              assert.equal(permit.beginTurn(scoped,command.turnId,handle.abortSignal),true);
            outputs.push(await tool.execute(input,{toolCallId:'framework-synthetic-call-id'}));
            return {status:'completed',text:'Synthetic bridge run settled'};
          });
        }},
    }:undefined,ids:{turnId:randomUUID,streamId:randomUUID,invocationId:randomUUID,approvalId:randomUUID,
      idempotencyKey:randomUUID,cancelId:randomUUID}});
    const run=async(key:string)=>{
      const {turn,outcomePromise}=await service.startTurn(actor,{threadId:scoped.threadId,input:'Fictional fixture',idempotencyKey:key});
      await outcomePromise;
      return (await stores.invocations.listInvocationsForTurn(turn.turnId))[0];
    };
    const accepted=await run('qualification-first');
    const refused=await run('qualification-second');
    assert.deepEqual(outputs[0],{prepared:true});
    assert.match(JSON.stringify(outputs[1]),/VICT_CAPABILITY_OUTCOME_UNKNOWN/);
    assert.equal(writes,1);
    assert.equal(approvalRequests,0);
    assert.equal(accepted?.status,'completed');
    assert.equal(accepted.approvalRequired,false);
    assert.equal(accepted.approvalDisposition,'host-policy-write-without-separate-approval');
    assert.equal(accepted.effectPolicyIdentity,VICT_EFFECT_POLICY_IDENTITY);
    assert.equal(refused?.status,'outcome_unknown');
  }finally{stores.close();db.close();}
});

test('trusted launcher accepts only the exact builder host facts and first approved ordinary prompt',async()=>{
  const {armStage04ProposalQualification,createStage04QualificationHandoff,isStage04LiveQualification,stage04ProposalBinding}=await import('../../src/stage04/live/host-qualification.ts');
  const {startStage02Preview}=await import('../../src/host/stage02-preview.ts');
  const db=new DatabaseSync(':memory:');
  try{
    const exactScope={...scope,capabilityId:stage04ProposalBinding.action,proposalResource:stage04ProposalBinding.resource};
    const launcher=armStage04ProposalQualification(db,{...consent,scope:exactScope},'Fictional prompt only',()=>102);
    const admitted=[{capabilityId:exactScope.capabilityId,capabilityRevision:exactScope.capabilityRevision}];
    assert.equal(isStage04LiveQualification({...launcher}),false,'plain copied config is not a trusted isolated launcher');
    assert.deepEqual(launcher.prepare({...exactScope,selectionRevision:2},admitted,()=>true),undefined);
    assert.deepEqual(launcher.prepare({...exactScope,capabilityId:'tori.release.select'},admitted,()=>true),undefined);
    await assert.rejects(startStage02Preview({
      directory:'not-opened',assetsDir:'not-opened',vaultKey:new Uint8Array(32),
      stage04LiveQualification:launcher,
    }),/TORI_STAGE04_QUALIFICATION_DENIED/);
    const lease=launcher.prepare(exactScope,admitted,()=>true);
    assert.ok(lease);
    const turn={turnId:'sealed-turn',actorId:exactScope.actorId,threadId:exactScope.threadId,input:'Fictional prompt only'};
    const signal=new AbortController().signal;
    assert.equal(lease.beginTurn({...turn,input:'Another prompt'},signal),false);
    assert.equal(lease.beginTurn({...turn,actorId:'another'},signal),false);
    assert.equal(lease.beginTurn(turn,signal),true);
    assert.equal(lease.beginTurn({...turn,turnId:'second-turn'},signal),false);
    assert.equal(launcher.prepare(exactScope,admitted,()=>true),undefined);
    const handoff=createStage04QualificationHandoff(db);
    assert.equal(handoff.qualification.isReviewOnly?.(),false);
    handoff.qualification.revoke();
    assert.equal(handoff.qualification.isReviewOnly?.(),true);
  }finally{db.close();}
});
