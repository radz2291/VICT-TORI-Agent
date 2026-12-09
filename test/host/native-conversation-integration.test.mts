import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { mkdtempSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setImmediate as tick } from 'node:timers/promises';
import test from 'node:test';
import { createDeterministicOfflineModel, createMastraProviderSummarySource, MASTRA_ADAPTER_REVISION,
  type MastraProviderSummaryPart } from '@victframework/mastra';
import type { NativeConversationRequest } from '../../src/browser/port.ts';
import { makeToriPlanSelection, openNativeConversationQualification, openNativePlanConversationQualification } from '../../src/host/native-fixture.ts';
import { createWorkspacePorts } from '../../src/host/workspace-projection.ts';

test('installed YAML Conversation Send uses native VICT and packaged Mastra', async () => {
  const directory=mkdtempSync(join(tmpdir(),'tori-installed-document-'));
  const vaultKey=randomBytes(32);
  let runtime:Awaited<ReturnType<typeof openNativeConversationQualification>>|undefined;
  try {
    runtime=await openNativeConversationQualification({directory,vaultKey});
    assert.ok(runtime.installedConversation);
    const port=createWorkspacePorts(runtime,{qualificationMode:'synthetic',
      installedConversation:runtime.installedConversation})('tori-installed-test');
    const view=await port.read();
    assert.equal(view.nativeConversation?.mode,'required');
    const mounted=view.nativeConversation?.document;
    assert.ok(mounted);
    assert.equal(mounted.plan.sourceDigest,mounted.release.conversationSourceDigest);
    assert.equal(mounted.plan.documentId,'tori.conversation');
    assert.deepEqual(mounted.plan.extensions.map(item=>item.extensionId).sort(),
      ['tori.composer-options','vict.ai.model-selector','vict.ai.prompt-input','vict.ai.transcript']);
    const scope=view.nativeConversation?.projection;
    assert.ok(scope?.canSend);
    const request:NativeConversationRequest={actionId:'tori.conversation.send',
      release:scope.release,sessionId:scope.sessionId,projectionRevision:scope.revision,
      requestId:randomUUID(),text:'Verify the installed Conversation.'};
    assert.equal(await port.dispatchInstalledConversation!({...request,
      release:{...request.release,conversationSourceDigest:'wrong-source'}}),false);
    assert.equal(await port.dispatchInstalledConversation!(request),true);
    // Retry the same admitted request before or after its provider settles.
    assert.equal(await port.dispatchInstalledConversation!(request),true);
    const result=await new Promise<Awaited<ReturnType<typeof port.read>>>((resolve,reject)=>{
      let unsubscribe:()=>void=()=>undefined;
      const timer=setTimeout(()=>{unsubscribe();reject(Error('Installed conversation did not finish'));},12_000);
      unsubscribe=port.subscribe(snapshot=>{
        if(snapshot.run?.phase==='running'||!snapshot.run)return;
        clearTimeout(timer);unsubscribe();resolve(snapshot);
      });
    });
    assert.equal(result.run?.phase,'completed');
    assert.equal(result.messages.filter(message=>message.role==='user').length,1);
    assert.equal(result.messages.find(message=>message.role==='user')?.text,request.text);
    assert.equal(result.messages.filter(message=>message.role==='assistant').length,1);
    assert.deepEqual(JSON.parse(result.nativeConversation!.projection!.transcriptData).messages,result.messages);
    const inspection=await runtime.inspectNative?.();
    assert.equal(inspection?.state,'available');
    if(inspection?.state==='available')assert.equal(inspection.selection.appVersion,mounted.release.applicationVersion);
    await tick();
  } finally {
    vaultKey.fill(0);
    try{await runtime?.close();}
    finally{await rm(directory,{recursive:true,force:true}).catch(error=>{
      if(process.platform!=='win32'||!['EPERM','EBUSY'].includes(error?.code))throw error;
    });}
  }
});

test('installed native Stop acts only on the displayed private turn', async () => {
  const directory=mkdtempSync(join(tmpdir(),'tori-installed-stop-'));
  const vaultKey=randomBytes(32);
  let runtime:Awaited<ReturnType<typeof openNativeConversationQualification>>|undefined;
  const controller=new AbortController();
  let started!:()=>void;
  const waiting=new Promise<void>(resolve=>{started=resolve;});
  try {
    runtime=await openNativeConversationQualification({directory,vaultKey,beforeStream:async (_profile,signal)=>{
      started();
      await new Promise<void>(resolve=>{
        if(signal?.aborted||controller.signal.aborted){resolve();return;}
        signal?.addEventListener('abort',()=>resolve(),{once:true});
        controller.signal.addEventListener('abort',()=>resolve(),{once:true});
      });
    }});
    const port=createWorkspacePorts(runtime,{installedConversation:runtime.installedConversation})('tori-stop-proof');
    const view=await port.read();
    const scope=view.nativeConversation?.projection;
    assert.ok(scope?.canSend);
    assert.equal(await port.dispatchInstalledConversation!({actionId:'tori.conversation.send',
      release:scope.release,sessionId:scope.sessionId,projectionRevision:scope.revision,
      requestId:randomUUID(),text:'Hold this synthetic reply until Stop.'}),true);
    await waiting;
    const live=await port.read();
    const run=live.nativeConversation!.projection!;
    assert.ok(run.canStop&&run.activeRunId);
    const request:NativeConversationRequest={actionId:'tori.conversation.stop',
      release:run.release,sessionId:run.sessionId,projectionRevision:run.revision,runId:run.activeRunId};
    assert.equal(await port.dispatchInstalledConversation!({...request,runId:'different-run'}),false);
    assert.equal((await port.read()).run?.phase,'running');
    assert.equal(await port.dispatchInstalledConversation!(request),true);
    const result=await new Promise<Awaited<ReturnType<typeof port.read>>>((resolve,reject)=>{
      let unsubscribe:()=>void=()=>undefined;
      const timer=setTimeout(()=>{unsubscribe();reject(Error('Native Stop did not settle'));},12_000);
      unsubscribe=port.subscribe(snapshot=>{
        if(snapshot.run?.phase==='running'||!snapshot.run)return;
        clearTimeout(timer);unsubscribe();resolve(snapshot);
      });
    });
    assert.equal(result.run?.phase,'cancelled');
    assert.equal(result.run.id,request.runId);
    assert.ok(result.messages.every(message=>message.role!=='assistant'));
  } finally {
    controller.abort();
    vaultKey.fill(0);
    try{await runtime?.close();}
    finally{await rm(directory,{recursive:true,force:true}).catch(error=>{
      if(process.platform!=='win32'||!['EPERM','EBUSY'].includes(error?.code))throw error;
    });}
  }
});

test('plan-shaped native model choice changes the next reply without republishing or losing history', async () => {
  const directory=mkdtempSync(join(tmpdir(),'tori-native-private-model-'));
  const vaultKey=randomBytes(32);
  const modelIds=['gpt-6.2-sol','gpt-6.1-sol'] as const;
  const dispatched:string[]=[];
  const systemInputs:string[]=[];
  const planSelection=makeToriPlanSelection({expiresAt:Date.now()+60_000,
    catalog:modelIds.map(slug=>({slug,visibility:'list'})),
    createModel(modelId){
      const model=createDeterministicOfflineModel({script:new Proxy(Object.create(null),{
        get:()=>({kind:'text',text:'Synthetic reply from '+modelId}),
      })});
      return {...model,provider:'openai-chatgpt-plan',modelId,async doStream(...args:Parameters<typeof model.doStream>){
        dispatched.push(modelId);
        systemInputs.push(JSON.stringify(args[0].prompt.filter(part=>part.role==='system')));
        return model.doStream(...args);
      }};
    },
  });
  let runtime:Awaited<ReturnType<typeof openNativePlanConversationQualification>>|undefined;
  const connect=async()=>{
    const candidate=await openNativePlanConversationQualification({directory,vaultKey,planSelection});
    runtime=candidate;
    return createWorkspacePorts(candidate,{installedConversation:candidate.installedConversation,
      modelSelection:candidate.modelSelection,qualificationMode:'synthetic'})('tori-native-switch-proof');
  };
  const send=async (port:Awaited<ReturnType<typeof connect>>,text:string)=>{
    const view=await port.read();
    const scope=view.nativeConversation?.projection;
    assert.ok(scope?.canSend);
    assert.equal(await port.dispatchInstalledConversation!({actionId:'tori.conversation.send',
      release:scope.release,sessionId:scope.sessionId,projectionRevision:scope.revision,
      requestId:randomUUID(),text}),true);
    return new Promise<Awaited<ReturnType<typeof port.read>>>((resolve,reject)=>{
      let unsubscribe:()=>void=()=>undefined;
      const timer=setTimeout(()=>{unsubscribe();reject(Error('Model selection proof did not finish'));},12_000);
      unsubscribe=port.subscribe(snapshot=>{
        if(snapshot.run?.phase==='running'||!snapshot.run)return;
        clearTimeout(timer);unsubscribe();resolve(snapshot);
      });
    });
  };
  try {
    const port=await connect();
    const start=await port.read();
    const before=await runtime!.instructions.view();
    const saved=await runtime!.instructions.setInstructions(before.revision,'Apply this exact synthetic owner instruction.');
    assert.equal(saved.appliedInstructionsRevision,undefined);
    assert.equal(start.modelSelection?.selectedModelId,modelIds[0]);
    const first=await send(port,'First attempt in the same private conversation.');
    assert.equal(first.run?.phase,'completed');
    assert.equal(first.messages.at(-1)?.text,'Synthetic reply from '+modelIds[0]);
    assert.doesNotMatch(systemInputs[0]!,/Apply this exact synthetic owner instruction/);
    assert.ok(runtime!.instructions.applyInstructions);
    const applied=await runtime!.instructions.applyInstructions(saved.revision);
    await assert.rejects(runtime!.instructions.applyInstructions(saved.revision),/TORI_SETTINGS_STALE/);
    const laterDraft=await runtime!.instructions.setInstructions(applied.revision,'Leave this newer synthetic draft unapplied.');
    assert.equal(laterDraft.appliedInstructionsRevision,applied.revision);
    await port.selectModel!(modelIds[1],first.modelSelection!.revision);
    await assert.rejects(port.selectModel!(modelIds[0],first.modelSelection!.revision),/TORI_PLAN_SELECTION_STALE/);
    const second=await send(port,'Follow-up after selecting the second model.');
    assert.equal(second.run?.phase,'completed');
    assert.equal(second.messages.at(-1)?.text,'Synthetic reply from '+modelIds[1]);
    assert.match(systemInputs[1]!,/Apply this exact synthetic owner instruction/);
    assert.doesNotMatch(systemInputs[1]!,/Leave this newer synthetic draft unapplied/);
    assert.equal(second.sessionId,first.sessionId);
    assert.equal(second.nativeConversation!.release!.applicationVersion,first.nativeConversation!.release!.applicationVersion);
    await runtime!.close();
    const reopened=await (await connect()).read();
    assert.equal(reopened.sessionId,first.sessionId);
    assert.deepEqual(reopened.messages,second.messages);
    assert.equal((await runtime!.instructions.view()).appliedInstructionsRevision,applied.revision);
    assert.equal(reopened.nativeConversation!.release!.applicationVersion,first.nativeConversation!.release!.applicationVersion);
    assert.deepEqual(dispatched,modelIds);
    assert.doesNotMatch(JSON.stringify(reopened),/plan-consent\.|credentialRef|routerModel/);
  } finally {
    planSelection.revoke();
    vaultKey.fill(0);
    try{await runtime?.close();}
    finally{await rm(directory,{recursive:true,force:true}).catch(error=>{
      if(process.platform!=='win32'||!['EPERM','EBUSY'].includes(error?.code))throw error;
    });}
  }
});

test('approved-shaped summary uses only the exact live workspace and is absent from stored conversation',async()=>{
  const directory=mkdtempSync(join(tmpdir(),'tori-native-summary-'));
  const vaultKey=randomBytes(32);
  const route={provider:'openai-chatgpt-plan',model:'gpt-6.2-sol',endpoint:'https://api.openai.com/v1/responses',
    adapterRevision:MASTRA_ADAPTER_REVISION,configurationRevision:'tori.synthetic-summary-test'};
  const source=createMastraProviderSummarySource({route,displayEvidenceId:'synthetic-test-only',
    decode:value=>value as MastraProviderSummaryPart});
  let letProviderContinue!:()=>void;
  const permit=new Promise<void>(resolve=>{letProviderContinue=resolve;});
  const models=makeToriPlanSelection({expiresAt:Date.now()+60_000,catalog:[{slug:route.model,visibility:'list'}],
    createModel(modelId){
      const model=createDeterministicOfflineModel({script:new Proxy(Object.create(null),{
        get:()=>({kind:'text',text:'Synthetic final response.'}),
      })});
      return {...model,provider:route.provider,modelId,providerModelIdentity:route.provider+'/'+modelId,async doStream(...args:Parameters<typeof model.doStream>){
        const emit=source.forCurrentTurn();
        await permit;
        assert.ok(emit);
        emit({phase:'start',nativeId:'summary-test'});
        emit({phase:'delta',nativeId:'summary-test',text:'Transient approved-shaped fragment one.'});
        emit({phase:'delta',nativeId:'summary-test',text:'Transient approved-shaped fragment two.'});
        emit({phase:'end',nativeId:'summary-test'});
        return model.doStream(...args);
      }};
    }});
  let runtime:Awaited<ReturnType<typeof openNativePlanConversationQualification>>|undefined;
  const deadline=AbortSignal.timeout(12_000);
  try{
    runtime=await openNativePlanConversationQualification({directory,vaultKey,planSelection:models,providerSummary:{source,route}});
    const port=createWorkspacePorts(runtime,{installedConversation:runtime.installedConversation,
      modelSelection:runtime.modelSelection})('tori-transient-summary-proof');
    const scope=(await port.read()).nativeConversation!.projection!;
    assert.equal(await port.dispatchInstalledConversation!({actionId:'tori.conversation.send',requestId:randomUUID(),
      release:scope.release,sessionId:scope.sessionId,projectionRevision:scope.revision,text:'Monitor the synthetic sideband.'}),true);
    const turn=(await port.read()).run!;
    assert.equal(turn.phase,'running');
    assert.equal(await port.openReasoning!('foreign-turn',deadline),undefined);
    const live=await port.openReasoning!(turn.id,deadline);
    assert.ok(live);
    const frames:string[]=[];
    const received=(async()=>{
      for await(const event of live.subscription.events){
        if(live.subscription.mayWrite(event))frames.push(event.kind==='reasoning.delta'?event.delta:event.kind);
      }
    })();
    letProviderContinue();
    await received;
    assert.deepEqual(frames,[
      'reasoning.started','Transient approved-shaped fragment one.','Transient approved-shaped fragment two.','reasoning.ended',
    ]);
    const snap=await new Promise<Awaited<ReturnType<typeof port.read>>>((resolve,reject)=>{
      let unsubscribe:()=>void=()=>undefined;
      const timer=setTimeout(()=>{unsubscribe();reject(Error('Synthetic sideband turn did not finish'));},12_000);
      unsubscribe=port.subscribe(snapshot=>{
        if(snapshot.run?.phase==='running'||!snapshot.run)return;
        clearTimeout(timer);unsubscribe();resolve(snapshot);
      });
    });
    assert.equal(snap.run?.phase,'completed');
    assert.equal(snap.messages.at(-1)?.text,'Synthetic final response.');
    assert.doesNotMatch(JSON.stringify(snap),/Transient approved-shaped/);
    assert.equal(await port.openReasoning!(turn.id,deadline),undefined);
  }finally{
    letProviderContinue();
    models.revoke();
    vaultKey.fill(0);
    try{await runtime?.close();}
    finally{await rm(directory,{recursive:true,force:true}).catch(error=>{
      if(process.platform!=='win32'||!['EPERM','EBUSY'].includes(error?.code))throw error;
    });}
  }
});
