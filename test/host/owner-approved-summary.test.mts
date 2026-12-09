import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { mkdtempSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { createDeterministicOfflineModel, createMastraProviderSummarySource, MASTRA_ADAPTER_REVISION,
  type MastraProviderSummaryPart } from '@victframework/mastra';
import type { NativeConversationRequest } from '../../src/browser/port.ts';
import { openOwnerConfiguredNativeConversation } from '../../src/host/native-fixture.ts';
import { createWorkspacePorts } from '../../src/host/workspace-projection.ts';

test('owner Settings can authorize exactly scoped provider summary without storing its text',async()=>{
  const directory=mkdtempSync(join(tmpdir(),'tori-owner-approved-summary-'));
  const vaultKey=randomBytes(32);
  const route={provider:'openai-chatgpt-plan',model:'gpt-6.2-sol',endpoint:'https://api.openai.com/v1/responses',
    adapterRevision:MASTRA_ADAPTER_REVISION,configurationRevision:'tori.synthetic-summary-test'};
  const source=createMastraProviderSummarySource({route,displayEvidenceId:'synthetic-test-only',
    decode:value=>value as MastraProviderSummaryPart});
  let letProviderContinue!:()=>void;
  const permit=new Promise<void>(resolve=>{letProviderContinue=resolve;});
  const adapter={
    routeId:'chatgpt-plan',providerId:route.provider,authorization:'sign-in' as const,models:[{id:route.model}],
    async probe(){return 'passed' as const;},
    prepare(modelId:string,secret:string){
      assert.equal(secret,'synthetic-consent');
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
    },
  };
  let runtime:Awaited<ReturnType<typeof openOwnerConfiguredNativeConversation>>|undefined;
  const deadline=AbortSignal.timeout(12_000);
  try{
    runtime=await openOwnerConfiguredNativeConversation({directory,vaultKey,adapters:[adapter],modeId:'chat-only',
      providerApprovedSummary:{source,route}});
    const settings=runtime.providerConnections;
    assert.ok(settings);
    const blank=await settings.view();
    const consented=await settings.recordConsentedConnection(blank.revision,{routeId:adapter.routeId,
      label:'Synthetic ChatGPT plan',modelIds:[route.model],protectedGrant:'synthetic-consent'});
    const connection=consented.connections.find(c=>c.routeId===adapter.routeId);
    assert.ok(connection);
    const enabled=await settings.mutate({action:'set-enabled',revision:consented.revision,connectionId:connection.id,enabled:true});
    await settings.mutate({action:'set-default',revision:enabled.view.revision,selection:{
      connectionId:connection.id,modelId:route.model,modeId:'chat-only',tools:[]}});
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

    vaultKey.fill(0);
    try{await runtime?.close();}
    finally{await rm(directory,{recursive:true,force:true}).catch(error=>{
      if(process.platform!=='win32'||!['EPERM','EBUSY'].includes(error?.code))throw error;
    });}
  }
});
