import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { mkdtempSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { createDeterministicOfflineModel } from '@victframework/mastra';
import { openOwnerConfiguredNativeConversation } from '../../src/host/native-fixture.ts';
import { createWorkspacePorts } from '../../src/host/workspace-projection.ts';
import { openWorkspaceStore } from '../../src/workspace/store.ts';

test('installed Tori performs one chat and two prompt scopes across an exact restart', async()=>{
  const directory=mkdtempSync(join(tmpdir(),'tori-handoff-'));
  const vaultKey=randomBytes(32);
  const observed:string[]=[];
  let markProviderEntered!:()=>void;
  const providerEntered=new Promise<void>(resolve=>{markProviderEntered=resolve;});
  const baseOptions={
    directory,vaultKey,modeId:'chat-only',sharedConversation:true,
    adapters:[{
      routeId:'handoff-qualification',providerId:'offline-fixture',models:[{id:'deterministic-1'}],
      async probe(){return 'passed' as const;},
      prepare(){
        const model=createDeterministicOfflineModel({script:new Proxy(Object.create(null),{
          get:()=>({kind:'text',text:'A blue notebook.'}),
        })});
                return {...model,async doStream(request:Parameters<typeof model.doStream>[0]){
          if(JSON.stringify(request.prompt.at(-1)).includes('Hold before provider reply')){
            markProviderEntered();
            await new Promise<void>((resolve,_reject)=>{
              if(request.abortSignal?.aborted) return resolve();
              request.abortSignal?.addEventListener('abort',()=>resolve(),{once:true});
            });
            request.abortSignal?.throwIfAborted();
          }
          observed.push(JSON.stringify(request.prompt));return model.doStream(request);
        }};
      },
    }],
  };
  let runtime=await openOwnerConfiguredNativeConversation(baseOptions);
  const makePort=()=>createWorkspacePorts(runtime,{qualificationMode:'synthetic',installedConversation:runtime.installedConversation})('owner-1');
  let port=makePort();
  async function selectAgent(id:string){
    const view=await port.read();
    assert.ok(view.sessionId&&view.responderRevision!==undefined);
    await port.selectAgent(id,{sessionId:view.sessionId,responderRevision:view.responderRevision});
  }
  async function send(text:string){
    const p=(await port.read()).nativeConversation?.projection;
    assert.ok(p?.canSend);
    assert.equal(await port.dispatchInstalledConversation!({actionId:'tori.conversation.send',
      sessionId:p.sessionId,release:p.release,projectionRevision:p.revision,requestId:randomUUID(),text}),true);
    return await new Promise<Awaited<ReturnType<typeof port.read>>>((resolve,reject)=>{
      let dispose=()=>{};
      const timeout=setTimeout(()=>{dispose();reject(Error('No settled Tori chat'));},8000);
      dispose=port.subscribe(view=>{
        if(!view.run||view.run.phase==='running')return;
        clearTimeout(timeout);dispose();resolve(view);
      });
    });
  }
  try {
    const settings=runtime.providerConnections!;
    const connected=await settings.mutate({action:'add',revision:0,routeId:'handoff-qualification',
      label:'Fixture connection',modelIds:['deterministic-1'],secret:'synthetic-handoff-only'});
    const connectionId=connected.view.connections[0]!.id;
    const enabled=await settings.mutate({action:'set-enabled',revision:connected.view.revision,connectionId,enabled:true});
    await settings.mutate({action:'set-default',revision:enabled.view.revision,
      selection:{connectionId,modelId:'deterministic-1',modeId:'chat-only',tools:[]}});
    const initial=await port.read();
    const sessionId=initial.sessionId;
    assert.ok(sessionId);
    assert.equal(initial.sessions.length,1);
    assert.equal(initial.agentId,'tori');
    const reviewer=runtime.agentInstructions!('tori.reviewer');
    const tori=runtime.agentInstructions!('tori');
    const draft=await reviewer.setInstructions(0,'REVIEWER_ONLY_OVERRIDE');
    await reviewer.applyInstructions(draft.revision);
    assert.equal((await tori.view()).appliedInstructionsRevision,undefined);
    const first=await send('Pick a stationery item.');
    assert.equal(first.run?.phase,'completed');
    await assert.rejects(()=>port.selectAgent('not-an-installed-profile',{sessionId,responderRevision:0}));
    await selectAgent('tori.reviewer');
    assert.equal(observed.length,1,'select must not dispatch');
    await assert.rejects(()=>port.selectAgent('tori',{sessionId,responderRevision:0}));
    assert.equal((await port.read()).sessionId,sessionId);
    const second=await send('Which item did Tori pick?');
    assert.equal(second.run?.phase,'completed');
    assert.deepEqual(second.messages.filter(m=>m.role==='assistant').map(m=>m.author),['Tori','Reviewer']);
    assert.match(observed[1]!,/blue notebook/i);
    assert.match(observed[1]!,/REVIEWER_ONLY_OVERRIDE/);
    assert.doesNotMatch(observed[0]!,/REVIEWER_ONLY_OVERRIDE/);
    await selectAgent('tori');
    const third=await send('Thanks.');
    assert.equal(third.run?.phase,'completed');
    assert.deepEqual(third.messages.filter(m=>m.role==='assistant').map(m=>m.author),['Tori','Reviewer','Tori']);
    assert.doesNotMatch(observed[2]!,/REVIEWER_ONLY_OVERRIDE/);
    await selectAgent('tori.reviewer');
    await runtime.close();
    runtime=await openOwnerConfiguredNativeConversation(baseOptions);
    port=makePort();
    const reopened=await port.read();
    assert.equal(reopened.sessionId,sessionId);
    assert.equal(reopened.agentId,'tori.reviewer');
    assert.deepEqual(reopened.messages,third.messages);
    assert.ok((await runtime.agentInstructions!('tori.reviewer').view()).appliedInstructionsRevision);
    assert.equal((await runtime.agentInstructions!('tori').view()).appliedInstructionsRevision,undefined);
    const frozen=(await port.read()).nativeConversation!.projection!;
    const requestId=randomUUID();
    const pending={actionId:'tori.conversation.send' as const,sessionId:frozen.sessionId,release:frozen.release,
      projectionRevision:frozen.revision,requestId,text:'Hold before provider reply'};
    assert.equal(await port.dispatchInstalledConversation!(pending),true);
    await providerEntered;
    const active=await port.read();
    const scope=active.nativeConversation!.projection!;
    assert.ok(scope.activeRunId);
    await assert.rejects(()=>port.selectAgent('tori',{sessionId,responderRevision:active.responderRevision!}));
    assert.equal(await port.dispatchInstalledConversation!({actionId:'tori.conversation.stop',runId:scope.activeRunId,
      sessionId:scope.sessionId,release:scope.release,projectionRevision:scope.revision}),true);
    const cancelled=await new Promise<Awaited<ReturnType<typeof port.read>>>((resolve,reject)=>{
      let dispose=()=>{};
      const timeout=setTimeout(()=>{dispose();reject(Error('No Stop acknowledgement'));},7000);
      dispose=port.subscribe(view=>{
        if(view.run?.phase!=='cancelled')return;
        clearTimeout(timeout);dispose();resolve(view);
      });
    });
    assert.equal(cancelled.agentId,'tori.reviewer');
    assert.deepEqual(cancelled.messages.filter(m=>m.role==='assistant'),third.messages.filter(m=>m.role==='assistant'));
    const retry=(await port.read()).nativeConversation!.projection!;
    assert.equal(await port.dispatchInstalledConversation!({...pending,projectionRevision:retry.revision}),true);
    assert.equal(observed.length,3,'cancelled prior request must not redispatch');
  } finally {
    vaultKey.fill(0);
    await runtime.close();
    await rm(directory,{recursive:true,force:true}).catch(error=>{
      if(process.platform!=='win32'||!['EPERM','EBUSY'].includes(error?.code))throw error;
    });
  }
});

test('shared conversation never silently opens an old private conversation database', async()=>{
  const directory=mkdtempSync(join(tmpdir(),'tori-handoff-legacy-'));
  const path=join(directory,'workspaces.sqlite');
  const owner={ownerActorId:'owner-test'};
  const actor={actorId:'owner-test'};
  try {
    const legacy=openWorkspaceStore(path,owner);
    const ws=legacy.ensureDefaultWorkspace(actor);
    const existing=legacy.createSession(actor,{workspaceId:ws.id,profileId:'tori',title:'Prior chat'});
    legacy.close();
    assert.throws(()=>openWorkspaceStore(path,{...owner,sharedConversation:true}),
      /TORI_SHARED_WORKSPACE_MIGRATION_REQUIRED/);
    const preserved=openWorkspaceStore(path,owner);
    try{assert.equal(preserved.listSessions(actor,ws.id)[0]?.id,existing.id);}
    finally{preserved.close();}
  } finally {await rm(directory,{recursive:true,force:true});}
});