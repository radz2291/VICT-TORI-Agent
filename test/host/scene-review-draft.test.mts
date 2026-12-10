import assert from 'node:assert/strict';
import {createHash,randomUUID} from 'node:crypto';
import {copyFileSync,mkdtempSync,readFileSync,writeFileSync} from 'node:fs';
import {rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import test from 'node:test';
import {stringify} from 'yaml';
import {createInMemoryApplicationData,createNativeApplicationHost,prepareNativeComposedApplicationAssembly,
  type ApplicationRenderer,type NativeActionRequest,type NativeApplicationMount} from '@victframework/application';
import {AgentTurnService,type AgentTurnStartResult} from '@victframework/control';
import {conversationIdForThreadId,mastraThreadIdForConversation,createDedicatedMastraStore,createDeterministicOfflineModel,
  createGovernedMemoryDeletionPort,MastraConversationExportPort,MASTRA_ADAPTER_COMPATIBILITY,OFFLINE_MODEL_ID,
  OFFLINE_MODEL_PROVIDER,prepareMastraTurnExecutor,type CapabilityBridgeDeps} from '@victframework/mastra';
import {AgentProfileRegistry,AgentStreamHub,authenticatedActorContext,createInMemoryAgentControlStores,
  type AgentTurnAdmissionBinding} from '@victframework/runtime';
import {checked} from '@victframework/scaffolder/composite';
import {AGENT_PROFILE_SCHEMA,APPLICATION_RELEASE_SCHEMA} from '@victframework/sdk';
import {createSceneReviewDraft,sceneDraftAuthoringCatalog,SCENE_DRAFT_ACTIONS} from '../../extensions/scene-review/server/scene-review-draft.ts';
import type {SceneReviewMount} from '../../extensions/scene-review/server/scene-review-runtime.ts';
import {openSceneReviewDraftStore} from '../../extensions/scene-review/server/scene-review-draft-store.ts';
import {openSceneReviewStore,type SceneReviewScope} from '../../extensions/scene-review/server/scene-review-store.ts';

test('native scene draft completes once; Stop reaches a started Mastra provider stream after text and writes no artifact', {timeout:60_000},async()=>{
  const directory=mkdtempSync(join(tmpdir(),'tori-scene-draft-native-'));
  const week=7*24*60*60*1000;
  const actorId='scene-owner',workspaceId='scene-workspace',sessionId='scene-session';
  const threadId=mastraThreadIdForConversation(sessionId);
  const appId='tori.scene-draft-proof',deploymentRef='scene-draft-proof';
  const receiptText='Retain the harbor framing. Hold for the lamp reflection.';
  const lateText='This stopped draft must never become an artifact.';
  let mount:SceneReviewMount|undefined;
  let activationEpoch=1;
  let withholdCompletedReply=false;
  const timeline=Promise.withResolvers<void>(),abortSeen=Promise.withResolvers<void>();
  const turnRuns=new Map<string,AgentTurnStartResult>();
  const writes=new Map<string,{artifactId:string;revision:number;text:string}>();
  let modelCalls=0,lateDraft=false;
  let startFault:string|undefined;
  let nativeOutcome:unknown;
  let draftStore=openSceneReviewDraftStore(join(directory,'drafts.sqlite'));
  const questions=openSceneReviewStore(join(directory,'questions.sqlite'),{questionLifetimeMs:60_000});
  const memory=await createDedicatedMastraStore({dataDir:directory,retention:{messagesMaxAgeMs:week,threadsMaxAgeMs:week,spansMaxAgeMs:week}});
  const {coordinator:threadCoordinator}=createGovernedMemoryDeletionPort({store:memory.store,actorId});
  const history=new MastraConversationExportPort({store:memory.store,actorId,threadCoordinator,
    includeSharedConversationIdentity:true,includeCompletionState:true});
  const stores=createInMemoryAgentControlStores();
  await stores.actors.upsert({actorId,roles:[],scopes:['agent.turn.start','agent.turn.cancel','run.read'],status:'active',createdAt:Date.now()});
  const actor=authenticatedActorContext(await stores.actors.get(actorId),actorId);
  assert.ok(actor);
  const hub=new AgentStreamHub({ledger:stores.streamLedger});
  const registry=new AgentProfileRegistry();
  const instructions={id:'scene.instructions',revision:'1'},memoryPolicy={id:'scene.memory',revision:'1'};
  registry.installArtifacts([{kind:'instructions',...instructions,text:'Draft only this fictional scene.'},
    {kind:'memory-policy',...memoryPolicy,config:{lastMessages:false,workingMemory:{enabled:false},semanticRecall:false}}]);
  const profile={schema:AGENT_PROFILE_SCHEMA,id:'scene.drafter',revision:'1',instructions,memoryPolicy,
    modelProfile:{id:'fixture-model',revision:'1',provider:OFFLINE_MODEL_PROVIDER,routerModel:OFFLINE_MODEL_PROVIDER+'/'+OFFLINE_MODEL_ID},
    generation:{},adapter:MASTRA_ADAPTER_COMPATIBILITY,
    turnPolicy:{schema:'vict.agent-turn-policy@2',mode:'until-completion-or-cancel'}} as const;
  registry.registerProfile(profile);
  const activation=registry.activateAgentProfile({id:profile.id,revision:profile.revision});
  const offline=createDeterministicOfflineModel();
  let service:AgentTurnService;
  const capBridge:CapabilityBridgeDeps={
    resolveCapability:()=>undefined,async invoke(){throw Error('tools disabled');},
    recordInvocationIntent:args=>service.recordToolInvocationIntent(args),
    claimInvocationRun:args=>stores.invocations.claimInvocationRun(args),
    settleInvocationRun:args=>stores.invocations.settleInvocationRun(args),
    settleInvocationPending:args=>stores.invocations.settleInvocationPending(args),
    reconcileAbandonedRun:args=>stores.invocations.reconcileAbandonedRun(args),
    requestApproval:args=>service.requestApproval(args),consumeApproval:args=>service.consumeApproval(args),
    updateInvocationStatus:args=>stores.invocations.updateInvocationStatus(args),
  };
  const model={...offline,async doStream(request:Parameters<typeof offline.doStream>[0]){
    modelCalls++;
    const last=request.prompt.findLast(p=>p.role==='user');
    const input=last?.role==='user'?last.content.map(piece=>piece.type==='text'?piece.text:'').join(''):'';
    assert.match(input,/Create a concise scene revision brief/);
    const hold=lateDraft;
    const result=await createDeterministicOfflineModel({script:{[input]:{kind:'text',text:hold?lateText:receiptText}}}).doStream(request);
    if(!hold)return result;
    const signal=request.abortSignal;
    assert.ok(signal,'installed provider received AbortSignal');
    return {...result,stream:result.stream.pipeThrough(new TransformStream({
      async transform(part,controller){
        if(part.type!=='finish'){controller.enqueue(part);return;}
        // All text parts were emitted, but model completion has not happened.
        signal.addEventListener('abort',()=>abortSeen.resolve(),{once:true});
        timeline.resolve();
        await delay(20_000,undefined,{signal});
        throw Error('Native Stop did not abort the held provider stream.');
      },
    }))};
  }};
  const {executor}=prepareMastraTurnExecutor({stores,hub,activation,allowedTools:[],
    agentConfig:{store:memory.store,threadCoordinator,modelFactory:()=>model,tracing:{sampling:{type:'never'}},
      sharedConversation:{participantId:profile.id,async readPublicMessages(){return [];}}},
    capabilityBridge:capBridge});
  service=new AgentTurnService({stores,
    ids:{turnId:randomUUID,streamId:randomUUID,invocationId:randomUUID,approvalId:randomUUID,idempotencyKey:randomUUID,cancelId:randomUUID},
    resolveAdmission(request){
    if(!mount||request.actor.actorId!==actorId||request.threadId!==threadId)return;
    const binding:AgentTurnAdmissionBinding={
      schema:'vict.agent-turn-admission@1',applicationId:appId,applicationReleaseVersion:mount.selection.releaseVersion,
      releaseSelectionRevision:mount.selection.occurrence,selectionId:'draft-fixture',settingsRevision:'1',policyRevision:'1',
      providerConnectionId:'offline.fixture',providerId:OFFLINE_MODEL_PROVIDER,modelId:OFFLINE_MODEL_ID,behaviorMode:'normal',
      agentProfileVersion:activation.agentProfileVersion,activationVersion:activation.activationVersion,allowedTools:[],
    };
    return {binding,executor};
  }});
  const source=new URL('../../extensions/scene-review/declaration/scene-review-draft.yaml',import.meta.url);
  writeFileSync(join(directory,'app.yaml'),stringify({format:'vict-composite@1',app:{id:appId,name:'Scene draft proof',revision:'1',composition:{}},
    modules:['home.yaml','scene-review-draft.yaml']}));
  writeFileSync(join(directory,'home.yaml'),stringify({id:'home',routes:[{id:'home',path:'/',screenId:'test'}],
    screens:[{id:'test',title:'Draft authority test',layout:[]}],agents:[profile]}));
  copyFileSync(source,join(directory,'scene-review-draft.yaml'));
  const {candidate,plan}=checked(directory,sceneDraftAuthoringCatalog);

  async function mountBridge(){
    const bridge=createSceneReviewDraft({store:draftStore,question:questions,current:()=>mount,activationEpoch:()=>activationEpoch,
      authorizeSession(a,w,s){return a===actorId&&w===workspaceId&&s===sessionId?{id:s,workspaceId:w,threadId}:undefined;},
      async start(s,text,pin){
        assert.equal(s,sessionId);assert.equal(pin.requireNoTools,true);
        try {
          const started=await service.startTurn(actor!,{threadId,input:text,idempotencyKey:pin.idempotencyKey,
            applicationReleaseVersion:pin.applicationReleaseVersion,expectedReleaseSelectionRevision:pin.expectedReleaseSelectionRevision});
          turnRuns.set(started.turn.turnId,started);
          return started;
        }catch(error){
          startFault=error&&typeof error==='object'&&'code' in error?String(error.code):error instanceof Error?error.name:'unknown';
          throw error;
        }
      },
      async stop(s,turnId){
        assert.equal(s,sessionId);
        const result=await service.cancelTurn(actor!,{turnId});
        if(result.accepted){
          // Force actual async cancellation settlement before returning its
          // native command acknowledgment to the Scene Review bridge.
          assert.equal((await turnRuns.get(turnId)!.outcomePromise).status,'cancelled');
          await bridge.reconcile();
          assert.equal(draftStore.linked().some(job=>job.turnId===turnId),false);
        }
        return result;
      },
      async getTurn(s,turnId){assert.equal(s,sessionId);return service.getTurn(actor!,turnId);},
      async resultText(s,turnId){
        assert.equal(s,sessionId);
        if(withholdCompletedReply)return;
        const exported=await history.exportConversationThread(conversationIdForThreadId(threadId)!);
        return exported?.messages.find(m=>m.role==='assistant'&&m.sharedConversation?.turnId===turnId&&!m.completion)?.text;
      },
      async commitDraft(input){
        assert.equal(input.actorId,actorId);assert.equal(input.workspaceId,workspaceId);assert.equal(input.sessionId,sessionId);
        assert.equal(input.receiptId,input.agentTurnId);
        assert.equal((await service.getTurn(actor!,input.agentTurnId)).status,'completed');
        const prior=writes.get(input.agentTurnId);
        if(prior){assert.equal(prior.text,input.text);return prior;}
        assert.equal(input.text,receiptText);
        const artifact={artifactId:'draft-artifact',revision:1,text:input.text};
        writes.set(input.agentTurnId,artifact);return artifact;
      },
    });
    const renderer:ApplicationRenderer={id:'test.headless',revision:'1',supportedSurfaceRoles:[],render(){throw Error('headless');}};
    const dataAdapter=createInMemoryApplicationData([]);
    const base:NativeApplicationMount={deploymentRef,plan,renderer,dataAdapter,contracts:bridge.contracts,
      workflows:[],agentActions:bridge.registrations,
      runtime:{async readSelection(){return {state:'unknown'};},async readActivationIdentity(){return undefined;}},
      releaseManifest:{schema:APPLICATION_RELEASE_SCHEMA,applicationId:appId,applicationRevision:'1',applicationVersion:plan.applicationVersion,
        renderer:{id:renderer.id,revision:renderer.revision},dataAdapter:{id:dataAdapter.id,revision:dataAdapter.revision},
        victCompatibility:'^0.1.0',activation:{kind:'policy',selection:'latest'}}};
    const {assembly}=candidate;
    const compiled=prepareNativeComposedApplicationAssembly({mount:base,
      contributionSetDigest:'sha256:'+createHash('sha256').update(readFileSync(source)).digest('hex'),
      declaredAgentProfiles:[{id:profile.id,revision:profile.revision}],agentActivations:[activation],
      schedules:[],contractRefs:assembly.contractRefs,capabilityRefs:assembly.capabilityRefs});
    const host=createNativeApplicationHost<{request:NativeActionRequest;context:unknown}>({
      appId,alias:deploymentRef,graphIds:[],authorize:({request,context})=>bridge.authorizeDispatch({
        request,context,releaseVersion:mount!.selection.releaseVersion,selectionRevision:mount!.selection.occurrence,
      }),
    });
    const selected=await host.publish(compiled,null);
    mount={appId,workspaceId,generation:selected.generation,selection:{releaseVersion:selected.releaseVersion,occurrence:1},
      host:{async dispatch(request,context){
        const result=await host.dispatch(request,{request,context});
        nativeOutcome={ok:result.ok,...(!result.ok?{code:result.code}:{}),effect:result.receipt?.effect,
          operation:result.receipt?.agentTurnOperation,hasTurn:!!result.receipt?.agentTurnId};
        return result;
      }}};
    return {bridge,host};
  }
  function answered(originRunId:string,note:string){
    const scope:SceneReviewScope={actorId,workspaceId,sessionId,threadId,applicationId:appId,
      releaseVersion:mount!.selection.releaseVersion,occurrence:mount!.selection.occurrence};
    assert.ok(questions.commit(scope,{action:'start',requestId:'start-'+originRunId,sessionId,note},originRunId).ok);
    const q=questions.read(scope).question;
    assert.ok(q);
    assert.ok(questions.commit(scope,{action:'answer',requestId:'answer-'+originRunId,sessionId,questionId:q.id,
      questionRevision:q.revision,optionId:'keep'},'answer-run-'+originRunId).ok);
  }
  let mounted=await mountBridge();
  try{
    answered('review-one','A fictional harbor lamp.');
    const first={action:'draft-start',requestId:'draft-one',sessionId,originRunId:'review-one'};
    const ok=await mounted.bridge.dispatch(actorId,workspaceId,first);
    assert.ok(ok.ok,JSON.stringify({outcome:ok,nativeOutcome,startFault,admittedCount:turnRuns.size,modelCalls}));
    assert.equal((await turnRuns.get(ok.turnId)!.outcomePromise).status,'completed');
    await mounted.bridge.reconcile();
    assert.equal((await mounted.bridge.read(actorId,workspaceId,sessionId,'review-one'))?.artifact?.revision,1);
    assert.equal(writes.size,1);
    assert.deepEqual(await mounted.bridge.dispatch(actorId,workspaceId,first),ok);
    assert.equal(modelCalls,1);

    await mounted.bridge.close();draftStore.close();
    draftStore=openSceneReviewDraftStore(join(directory,'drafts.sqlite'));
    mounted=await mountBridge();
    assert.equal((await mounted.bridge.read(actorId,workspaceId,sessionId,'review-one'))?.status,'completed');
    await mounted.bridge.reconcile();
    assert.equal(writes.size,1);

    answered('review-two','A second fictional harbor shot.');
    lateDraft=true;
    const held=await mounted.bridge.dispatch(actorId,workspaceId,{...first,requestId:'draft-two',originRunId:'review-two'});
    assert.ok(held.ok,JSON.stringify(held));
    await Promise.race([timeline.promise,delay(8_000).then(()=>assert.fail('Provider did not reach final-chunk barrier'))]);
    const stopping={action:'draft-stop',requestId:'stop-two',sessionId,originRunId:'review-two',turnId:held.turnId};
    assert.equal((await mounted.bridge.read(actorId,workspaceId,sessionId,'review-two'))?.canStop,true);
    assert.deepEqual(await mounted.bridge.dispatch(actorId,'other-workspace',stopping),{ok:false,code:'DENIED'});
    assert.deepEqual(await mounted.bridge.dispatch(actorId,workspaceId,{...stopping,turnId:ok.turnId}),{ok:false,code:'NOT_FOUND'});
    const untrusted={actionId:SCENE_DRAFT_ACTIONS['draft-stop'],generation:mount!.generation,input:stopping};
    assert.equal((await mounted.host.dispatch(untrusted,{request:untrusted,context:{}})).ok,false);
    const stopped=await mounted.bridge.dispatch(actorId,workspaceId,stopping);
    assert.ok(stopped.ok,JSON.stringify(stopped));
    await Promise.race([abortSeen.promise,delay(8_000).then(()=>assert.fail('Provider AbortSignal never fired'))]);
    const cancelled=await turnRuns.get(held.turnId)!.outcomePromise;
    assert.equal(cancelled.status,'cancelled');
    await mounted.bridge.reconcile();
    const events=await stores.streamLedger.listEventsFrom(cancelled.streamId,0);
    assert.equal(events.filter(e=>e.kind==='response.cancelled').length,1);
    assert.equal(events.some(e=>e.kind==='response.completed'),false);
    assert.equal(writes.has(held.turnId),false);
    assert.deepEqual(await mounted.bridge.dispatch(actorId,workspaceId,stopping),stopped);
    assert.equal((await mounted.bridge.read(actorId,workspaceId,sessionId,'review-two'))?.status,'cancelled');

    // Retry after a terminal cancellation remains possible in the same session.
    lateDraft=false;
    const next=await mounted.bridge.dispatch(actorId,workspaceId,{...first,requestId:'draft-three',originRunId:'review-two'});
    assert.ok(next.ok,JSON.stringify(next));
    assert.equal((await turnRuns.get(next.turnId)!.outcomePromise).status,'completed');
    await mounted.bridge.reconcile();
    assert.equal(writes.size,2);

    // Record a genuine completed provider turn without a projected artifact.
    // Restart under a later owner policy epoch but the exact same VICT release.
    answered('review-epoch','A third fictional harbor shot.');
    withholdCompletedReply=true;
    const old=await mounted.bridge.dispatch(actorId,workspaceId,{...first,requestId:'draft-stale-epoch',originRunId:'review-epoch'});
    assert.ok(old.ok);
    assert.equal((await turnRuns.get(old.turnId)!.outcomePromise).status,'completed');
    await mounted.bridge.reconcile();
    assert.equal(writes.has(old.turnId),false);
    assert.ok(draftStore.linked().some(link=>link.turnId===old.turnId&&link.activationEpoch===1));
    const pinned=mount!.selection;
    await mounted.bridge.close();draftStore.close();
    withholdCompletedReply=false;
    activationEpoch=3;
    draftStore=openSceneReviewDraftStore(join(directory,'drafts.sqlite'));
    mounted=await mountBridge();
    assert.deepEqual(mount!.selection,pinned);
    await mounted.bridge.reconcile();
    assert.equal(writes.has(old.turnId),false);
    assert.equal((await mounted.bridge.read(actorId,workspaceId,sessionId,'review-one'))?.status,'completed');
    assert.equal((await mounted.bridge.read(actorId,workspaceId,sessionId,'review-epoch'))?.status,'ready');
    const newJob=await mounted.bridge.dispatch(actorId,workspaceId,{...first,requestId:'draft-fresh-epoch',originRunId:'review-epoch'});
    assert.ok(newJob.ok);
    assert.notEqual(newJob.turnId,old.turnId);
    assert.equal((await turnRuns.get(newJob.turnId)!.outcomePromise).status,'completed');
    await mounted.bridge.reconcile();
    assert.equal(writes.has(old.turnId),false);
    assert.equal(writes.has(newJob.turnId),true);
  }finally{
    await mounted.bridge.close();
    draftStore.close();questions.close();await memory.close();
    // Dedicated fixture storage only. Windows can defer SQLite file release.
    await rm(directory,{recursive:true,force:true,maxRetries:12,retryDelay:40});
  }
});
