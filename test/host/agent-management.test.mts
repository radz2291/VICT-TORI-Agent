import assert from 'node:assert/strict';
import {randomBytes,randomUUID} from 'node:crypto';
import {mkdtempSync,readdirSync,readFileSync,statSync} from 'node:fs';
import {rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,relative,resolve,sep} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import test from 'node:test';
import {createDeterministicOfflineModel} from '@victframework/mastra';
import {openOwnerConfiguredNativeConversation} from '../../src/host/native-fixture.ts';
import {createWorkspacePorts} from '../../src/host/workspace-projection.ts';
import {openToriProductState} from '../../src/host/product-state.ts';

test('installed VICT lifecycle preserves chat authority and attribution but purges all custom prompt revisions', async()=>{
  const directory=mkdtempSync(join(tmpdir(),'tori-agent-lifecycle-'));
  const vaultKey=randomBytes(32);
  const captures:{prompt:string;tools:number;modelId:string}[]=[];
  let entered!:()=>void;
  const hold=new Promise<void>(resolve=>entered=resolve);
  const conf={directory,vaultKey,modeId:'chat-only',sharedConversation:true,adapters:[{
    routeId:'test-agents',providerId:'offline-fixture',models:[{id:'first'},{id:'second'}],
    async probe(){return 'passed' as const;},
    prepare(modelId:string){
      const m=createDeterministicOfflineModel({script:new Proxy(Object.create(null),{get:()=>({kind:'text',text:'Public reply only.'})})});
      return {...m,modelId,async doStream(request:Parameters<typeof m.doStream>[0]){
        if(JSON.stringify(request.prompt.at(-1)).includes('Hold execution')){
          entered();
          await new Promise<void>(resolve=>{
            if(request.abortSignal?.aborted)return resolve();
            request.abortSignal?.addEventListener('abort',()=>resolve(),{once:true});
          });
          request.abortSignal?.throwIfAborted();
        }
        captures.push({prompt:JSON.stringify(request.prompt),tools:request.tools?.length??0,modelId});
        return m.doStream(request);
      }};
    },
  }]};
  let runtime=await openOwnerConfiguredNativeConversation(conf);
  const makePort=()=>createWorkspacePorts(runtime,{installedConversation:runtime.installedConversation})('owner');
  let port=makePort();
  let management=runtime.agentManagement!;
  const original='FIRST_PRIVATE_CANARY_0fccb187';
  const revised='SECOND_PRIVATE_CANARY_495bade8';
  const draftOnly='UNAPPLIED_PRIVATE_CANARY_9e23bd7a';
  const profile=()=>management.view().profiles.find(x=>!x.builtin)!;
  const change=(action:'archive'|'restore')=>management.mutate({action,id:profile().id,revision:profile().revision});
  async function request(text:string,requestId=randomUUID()){
    const p=(await port.read()).nativeConversation!.projection!;
    return {actionId:'tori.conversation.send' as const,sessionId:p.sessionId,release:p.release,projectionRevision:p.revision,requestId,text};
  }
  async function until(phase:'completed'|'cancelled'){
    return await new Promise<Awaited<ReturnType<typeof port.read>>>((resolve,reject)=>{
      let dispose=()=>{};
      const timeout=setTimeout(()=>{dispose();reject(Error('No settled agent lifecycle turn'));},8000);
      dispose=port.subscribe(view=>{
        if(view.run?.phase!==phase)return;
        clearTimeout(timeout);dispose();resolve(view);
      });
    });
  }
  async function send(text:string){
    assert.equal(await port.dispatchInstalledConversation!(await request(text)),true);
    return until('completed');
  }
  try{
    const settings=runtime.providerConnections!;
    const added=await settings.mutate({action:'add',revision:0,routeId:'test-agents',label:'Synthetic',modelIds:['first','second'],secret:'synthetic-only'});
    const connectionId=added.view.connections[0]!.id;
    const enabled=await settings.mutate({action:'set-enabled',revision:added.view.revision,connectionId,enabled:true});
    await settings.mutate({action:'set-default',revision:enabled.view.revision,selection:{connectionId,modelId:'first',modeId:'chat-only',tools:[]}});
    const before=await port.read();
    const sessionId=before.sessionId!;
    const second=before.oneMessageModels!.models.find(x=>x.title.startsWith('second'))!;
    await port.selectConversationModel!({sessionId,id:second.id,settingsRevision:before.oneMessageModels!.revision,projectionRevision:before.revision});
    const firstTurn=await send('Start a public conversation');
    await assert.rejects(()=>openOwnerConfiguredNativeConversation(conf),/WORKSPACE_IN_USE/);
    const create={action:'create' as const,title:'Planning helper',instructions:original,requestId:randomUUID()};
    management.mutate(create);
    management.mutate(create);
    assert.equal(management.view().profiles.length,3);
    const id=profile().id;
    await port.selectAgent(id,{sessionId,responderRevision:firstTurn.responderRevision!});
    const secondTurn=await send('Continue this public conversation');
    assert.equal(secondTurn.sessionId,sessionId);
    assert.equal(secondTurn.conversationModel!.id,second.id);
    assert.deepEqual(secondTurn.messages.filter(m=>m.role==='assistant').map(m=>m.author),['Tori','Planning helper']);
    assert.match(captures[1]!.prompt,/FIRST_PRIVATE_CANARY/);
    assert.match(captures[1]!.prompt,/Public reply only/);
    assert.doesNotMatch(captures[0]!.prompt,/FIRST_PRIVATE_CANARY/);
    const customReceipt=await runtime.modelSwitch!.receipt(sessionId,secondTurn.run!.id);
    assert.deepEqual(customReceipt.admission?.allowedTools,[]);
    const initialRev=profile().revision;
    management.mutate({action:'rename',id,revision:initialRev,title:'Research helper'});
    assert.throws(()=>management.mutate({action:'archive',id,revision:initialRev}),/STALE/);
    const instructions=runtime.agentInstructions!(id);
    assert.equal((await instructions.view() as {draftApplied?:boolean}).draftApplied,true,'rename alone must not unset the applied draft');
    await assert.rejects(()=>instructions.setInstructions(initialRev,revised),/STALE/);
    const draft=await instructions.setInstructions(profile().revision,revised);
    await instructions.applyInstructions(draft.revision);
    await instructions.setInstructions(profile().revision,draftOnly);
    const thirdTurn=await send('Check your revised role');
    const authors=['Tori','Planning helper','Research helper'];
    assert.deepEqual(thirdTurn.messages.filter(m=>m.role==='assistant').map(m=>m.author),authors);
    assert.match(captures[2]!.prompt,/SECOND_PRIVATE_CANARY/);
    assert.doesNotMatch(captures[2]!.prompt,/FIRST_PRIVATE_CANARY|UNAPPLIED_PRIVATE_CANARY/);
    assert.equal(captures.every(c=>c.modelId==='second'&&c.tools===0),true);
    const pending=await request('Hold execution');
    assert.equal(await port.dispatchInstalledConversation!(pending),true);
    await hold;
    assert.throws(()=>change('archive'),/AGENT_BUSY/);
    await assert.rejects(()=>instructions.setInstructions(profile().revision,'racing'),/AGENT_BUSY/);
    const running=(await port.read()).nativeConversation!.projection!;
    assert.equal(await port.dispatchInstalledConversation!({actionId:'tori.conversation.stop',runId:running.activeRunId!,
      sessionId,release:running.release,projectionRevision:running.revision}),true);
    await until('cancelled');
    const old=captures.length;
    assert.equal(await port.dispatchInstalledConversation!(await request('Hold execution',pending.requestId)),true);
    assert.equal(captures.length,old);
    assert.throws(()=>management.mutate({action:'delete',id,revision:profile().revision,confirmation:'Research helper'}));
    assert.throws(()=>management.mutate({action:'archive',id:'tori',revision:0}));
    change('archive');
    assert.equal((await port.read()).nativeConversation!.projection!.canSend,false);
    await assert.rejects(()=>runtime.start(sessionId,'Must not send'),/RESPONDER_UNAVAILABLE/);
    assert.equal(captures.length,old);
    assert.equal(profile().id,id);
    assert.throws(()=>management.mutate({action:'delete',id,revision:profile().revision,confirmation:'Wrong name'}));
    change('restore');
    assert.equal(profile().id,id);
    const restored=await send('Same agent after restoring');
    assert.deepEqual(restored.messages.filter(m=>m.role==='assistant').map(m=>m.author),[...authors,'Research helper']);
    change('archive');
    management.mutate({action:'delete',id,revision:profile().revision,confirmation:'Research helper'});
    await assert.rejects(()=>instructions.view(),/INVALID/);
    assert.deepEqual(management.view().profiles.map(x=>x.id),['tori','tori.reviewer']);
    const afterDelete=await port.read();
    assert.equal(afterDelete.agentId,id);
    assert.equal(afterDelete.nativeConversation!.projection!.canSend,false);
    assert.deepEqual(afterDelete.messages,restored.messages);
    await runtime.close();
    // Verify actual product rows, not just the API projection.
    const db=new DatabaseSync(join(directory,'settings.sqlite'),{readOnly:true});
    try{
      assert.equal(db.prepare('SELECT count(*) n FROM tori_custom_agent').get()!.n,0);
      assert.equal(db.prepare('SELECT count(*) n FROM tori_custom_agent_instruction').get()!.n,0);
      assert.equal(db.prepare('SELECT count(*) n FROM tori_custom_agent_tombstone').get()!.n,1);
      assert.ok(Number(db.prepare('SELECT count(*) n FROM tori_custom_agent_attribution').get()!.n)>=2);
    }finally{db.close();}
    for(const file of readdirSync(directory,{recursive:true,encoding:'utf8'})){
      const path=join(directory,file);
      if(!statSync(path).isFile())continue;
      const bytes=readFileSync(path);
      for(const canary of [original,revised,draftOnly])for(const encoding of ['utf8','utf16le'] as const)
        assert.equal(bytes.includes(Buffer.from(canary,encoding)),false,'prompt canary retained in '+file);
    }
    runtime=await openOwnerConfiguredNativeConversation(conf);
    port=makePort();management=runtime.agentManagement!;
    const reopened=await port.read();
    assert.equal(reopened.agentId,id);
    assert.equal(reopened.conversationModel!.id,second.id);
    assert.deepEqual(reopened.messages,restored.messages);
    assert.deepEqual(await runtime.modelSwitch!.receipt(sessionId,secondTurn.run!.id),customReceipt);
    management.mutate(create);
    assert.equal(management.view().profiles.length,2,'retry cannot recreate deleted identity');
    management.mutate({action:'create',title:'Research helper',instructions:'Different identity',requestId:randomUUID()});
    assert.notEqual(profile().id,id);
    await assert.rejects(()=>port.selectAgent(id,{sessionId,responderRevision:reopened.responderRevision!}));
    assert.equal(captures.length,old+1);
    const foreignDirectory=mkdtempSync(join(tmpdir(),'tori-agent-scope-'));
    const outside=openToriProductState({directory:foreignDirectory,ownerActorId:'local.owner',
      sharedConversation:true,vaultKey,catalog:{routes:[],modes:[]}});
    try{assert.throws(()=>outside.forOwner({actorId:'foreign.owner'}),/SCOPE_DENIED/);}finally{outside.close();await cleanup(foreignDirectory);}
  }finally{await runtime.close();vaultKey.fill(0);await cleanup(directory);}
});

async function cleanup(directory:string){
  const child=relative(resolve(tmpdir()),resolve(directory));
  if(!/^tori-agent-(lifecycle|scope)-[a-z0-9]+$/i.test(child)||child.includes(sep))throw Error('Not a disposable fixture');
  await rm(directory,{recursive:true,force:true}).catch(error=>{
    if(process.platform!=='win32'||!['EPERM','EBUSY'].includes(error?.code))throw error;
  });
}
