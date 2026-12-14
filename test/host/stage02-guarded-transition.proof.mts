import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {rm} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import test from 'node:test';
import {stringify} from 'yaml';
import {ControlPlaneService,createControlPlaneSandboxSimulator} from '@victframework/control';
import {authenticatedActorContext,createInMemoryStores,createRuntime,readDescriptionDefault,readDescriptionActivation,type ActorScope} from '@victframework/runtime';
import {createSqliteAgentControlStores} from '@victframework/store-sqlite';
import {neutralJsonContract} from '@victframework/sdk';
import {createDisposableBranchTreeReviewDirectory,startDisposableBranchTreeReview} from '../../src/host/dedicated-branch-tree-launcher.ts';
import type {NativeWorkspaceExtensions,NativeWorkspaceExtensionCandidate} from '../../src/host/native-fixture.ts';
import {proposeExtensionRelease} from '../../src/host/extension-release-proposal.ts';

const actor=(id:string,scopes:ActorScope[])=>authenticatedActorContext({actorId:id,scopes,createdAt:1,roles:[],status:'active'},id);
test('generated guarded Stage 1 history, versions and deletion survive exact owner-selected Stage 2 transition',async t=>{
  const child=process.env.TORI_GENERATED_GUARDED_COLD_PROOF?JSON.parse(process.env.TORI_GENERATED_GUARDED_COLD_PROOF):undefined;
  const dir=child?.dir??createDisposableBranchTreeReviewDirectory();
  const assets=resolve('var/browser-build');
  const mode='synthetic' as const;
  const receipt=join(dir,'selected-irreversible-tree-release.json');
  const durable=createSqliteAgentControlStores({path:join(dir,'release-proof.sqlite')});
  const {catalog}=createInMemoryStores();
  const owner=actor('tori.native.owner',['changeset.approve']);
  const builder=actor('fixture.builder',['changeset.propose','changeset.read']);
  const installer=actor('fixture.installer',['release.publish','changeset.commit']);
  const operator=new ControlPlaneService({stores:durable,catalog,clock:Date.now,
    ids:{changesetId:randomUUID,changesetApprovalId:randomUUID,auditId:randomUUID,controlRunId:randomUUID},
    simulator:createControlPlaneSandboxSimulator({stores:durable,catalog})});
  let candidate:NativeWorkspaceExtensionCandidate|undefined;
  const ref={id:neutralJsonContract.id,revision:neutralJsonContract.revision};
  const actionId='tori.guard-proof.run',effectId='tori.guard-proof.effect',graphId='tori.guard-proof.workflow';
  const extensions:NativeWorkspaceExtensions={
    modules:[{extensionId:'tori.guard-proof',path:'proof.yaml',source:stringify({
      id:'guard-proof',contractRefs:[ref],capabilityRefs:[{id:effectId,revision:'1'}],
      actions:[{id:actionId,revision:'1',kind:'capability',capabilityId:effectId,capabilityRevision:'1',
        inputContractId:ref.id,inputContractRevision:ref.revision,outputContractId:ref.id,outputContractRevision:ref.revision}],
      workflows:[{id:graphId,revision:'1',actionId,agent:{id:'tori',revision:'1'},
        graph:{id:graphId,entry:'effect',nodes:[{id:'effect',capability:effectId}],edges:[]}}]
    })}],
    catalog:{contracts:[ref],capabilities:[{id:effectId,revision:'1'}]},
    contracts:[neutralJsonContract],contributionSetDigest:'sha256:'+'4'.repeat(64),
    capturePrepared(value){candidate=value;},
    async authorizeSelection(value){
      const selected=(await durable.control.listReleaseSelections(value.applicationId)).at(-1);
      const published=await durable.control.getSelectedRelease(value.applicationId);
      if(selected?.releaseVersion===value.releaseVersion&&published?.activationBinding===value.compositionVersion&&
        published.applicationVersion===value.applicationVersion)return {selectionRevision:selected.selectionRevision};
    },
    async authorizeDispatch(){return {actor:'guarded proof',permissions:[]};},
    async prepareWorkflows(build){
      const graph=build.candidate.assembly.workflows[0]!.graph;
      const stores=createInMemoryStores();
      const runtime=createRuntime({stores,authority:{grants:[]}});
      runtime.registerCapability({id:effectId,revision:'1',effect:'read',permissions:[],
        input:neutralJsonContract,output:neutralJsonContract,invoke(){return {proof:true};}});
      const activation=await runtime.activate(graph);
      assert.ok(activation.ok);
      return {workflows:[{graphId,actionId,activationVersion:activation.activationVersion,runtime,catalog:stores.catalog}],
        runtime:{
          readSelection:id=>readDescriptionDefault(stores.catalog,id),
          async readActivationIdentity(version){
            const structure=await readDescriptionActivation(stores.catalog,version);
            return structure?{graphId,activationVersion:version,structure}:undefined;
          },
        }};
    },
  };
  let running:Awaited<ReturnType<typeof startDisposableBranchTreeReview>>|undefined;
  async function client(){
    const url=running!.host.server.bootstrapUrl;
    const boot=await fetch(url,{redirect:'manual'});
    assert.equal(boot.status,303);
    const origin=new URL(url).origin;
    const cookie=boot.headers.getSetCookie()[0]!.split(';')[0]!;
    async function call(path:string,input?:object){
      const res=await fetch(origin+path,{headers:{origin,cookie,'content-type':'application/json'},
        ...(input?{method:'POST',body:JSON.stringify(input)}:{})});
      assert.equal(res.status,200);
      return res.json();
    }
    return {view:(input?:object)=>call('/api/workspace',input),remove:(input?:object)=>call('/api/conversation-deletion',input)};
  }
  async function stop(){await running?.close();running=undefined;}
  if(child){
    try{
      running=await startDisposableBranchTreeReview(dir,assets,{mode,stage02:{extensions}});
      const api=await client();
      assert.deepEqual(await api.remove({...child.target,operation:'confirm',receiptId:child.receiptId}),{status:'deleted'});
      const view=await api.view({action:'select-session',id:child.keep});
      assert.ok(view.messages.some((m:{text:string})=>m.text==='Generated old branch'));
      assert.equal(view.messages.some((m:{text:string})=>m.text==='Generated disposable target'),false);
      console.log('PASS_GUARDED_GENERATED_FRESH_RESTART');
    }finally{await stop();durable.close();}
    return;
  }
  t.after(()=>rm(dir,{recursive:true,force:true,maxRetries:8,retryDelay:75}));
  try{
    running=await startDisposableBranchTreeReview(dir,assets,{mode});
    let api=await client();
    const keep=(await api.view({action:'create-conversation'})).sessionId;
    const wait=async()=>{
      for(let i=0;i<100;i++){const view=await api.view();if(view.run?.phase==='completed')return view;await delay(25);}
      assert.fail('generated test message did not settle');
    };
    let view=await api.view(), p=view.nativeConversation.projection;
    await api.view({action:'native-conversation',actionId:'tori.conversation.send',release:p.release,
      projectionRevision:p.revision,sessionId:p.sessionId,requestId:randomUUID(),text:'Generated old root'});
    view=await wait();
    const root=view.messages.find((m:{text:string})=>m.text==='Generated old root');
    assert.ok(root);
    await api.view({action:'inline-version',sessionId:keep,projectionRevision:view.revision,release:view.nativeConversation.projection.release,
      operation:'save',messageId:root.id,text:'Generated old branch',requestId:randomUUID()});
    const branch=(await wait()).messages;
    assert.ok(branch.some((m:{text:string})=>m.text==='Generated old branch'));
    const pendingChat=(await api.view({action:'create-conversation'})).sessionId;
    p=(await api.view()).nativeConversation.projection;
    await api.view({action:'native-conversation',actionId:'tori.conversation.send',release:p.release,
      projectionRevision:p.revision,sessionId:pendingChat,requestId:randomUUID(),text:'Generated old pending target'});
    await wait();
    await api.view({action:'manage-conversation',operation:'archive',sessionId:pendingChat,expectedRevision:0});
    const oldPendingTarget={chatId:pendingChat,archiveRevision:1};
    const disposable=(await api.view({action:'create-conversation'})).sessionId;
    p=(await api.view()).nativeConversation.projection;
    await api.view({action:'native-conversation',actionId:'tori.conversation.send',release:p.release,
      projectionRevision:p.revision,sessionId:disposable,requestId:randomUUID(),text:'Generated disposable target'});
    await wait();
    await api.view({action:'manage-conversation',operation:'archive',sessionId:disposable,expectedRevision:0});
    const target={chatId:disposable,archiveRevision:1};
    const grant=await api.remove({...target,operation:'prepare'});
    assert.equal(grant.status,'confirmation-required');
    const oldPending=await api.remove({...oldPendingTarget,operation:'prepare'});
    assert.equal(oldPending.status,'confirmation-required');
    assert.deepEqual(await api.remove({...oldPendingTarget,operation:'confirm',receiptId:oldPending.receiptId}),{status:'deleting'});
    await stop();
    const old=JSON.parse(readFileSync(receipt,'utf8'));
    await assert.rejects(startDisposableBranchTreeReview(dir,assets,{mode,stage02:{extensions}}));
    assert.ok(candidate);
    const selected=candidate;
    const release={applicationId:selected.applicationId,applicationVersion:selected.applicationVersion,releaseVersion:selected.releaseVersion,
      activationBinding:selected.compositionVersion,rendererIdentity:selected.manifest.renderer.id+'@'+selected.manifest.renderer.revision,
      dataAdapterIdentity:selected.manifest.dataAdapter.id+'@'+selected.manifest.dataAdapter.revision,
      componentRegistryIdentity:'guarded.proof@1'};
    await operator.publishRelease(installer,release);
    const changesetId=randomUUID();
    await proposeExtensionRelease({operator,builder,durable:{getRelease:id=>durable.control.getRelease(id)},
      candidate:{release,expected:{release:'none',occurrence:'none'}},changesetId,expiresAt:Date.now()+60000});
    for(const kind of ['validation','simulation'] as const){
      const result=await operator.executeChangeSetCheck(builder,{changesetId,kind});
      assert.equal(result.outcome,'passed');
      if(kind==='validation')await operator.attachValidationEvidence(builder,{changesetId,runId:result.runId});
      else await operator.attachSimulationEvidence(builder,{changesetId,runId:result.runId});
    }
    await operator.decide(owner,{changesetId,decision:'approved'});
    assert.equal((await operator.commit(installer,{changesetId})).record.status,'committed');
    const transition={fromRelease:old.releaseVersion,toRelease:selected.releaseVersion,selectionRevision:1};
    await assert.rejects(startDisposableBranchTreeReview(dir,assets,{mode,stage02:{extensions,transition}}));
    assert.deepEqual(JSON.parse(readFileSync(receipt,'utf8')),old);
    running=await startDisposableBranchTreeReview(dir,assets,{mode});
    api=await client();
    assert.deepEqual(await api.remove({...oldPendingTarget,operation:'confirm',receiptId:oldPending.receiptId}),{status:'deleted'});
    assert.deepEqual(await api.remove({...target,operation:'cancel',receiptId:grant.receiptId}),{status:'cancelled'});
    await stop();
    await assert.rejects(startDisposableBranchTreeReview(dir,assets,{mode,stage02:{extensions,transition:{...transition,selectionRevision:2}}}));
    assert.deepEqual(JSON.parse(readFileSync(receipt,'utf8')),old);
    running=await startDisposableBranchTreeReview(dir,assets,{mode,stage02:{extensions,transition}});
    assert.deepEqual(JSON.parse(readFileSync(receipt,'utf8')),{...old,releaseVersion:selected.releaseVersion});
    assert.equal(running.host.runtime.extensionNative?.selection.selectionRevision,1);
    api=await client();
    view=await api.view({action:'select-session',id:keep});
    assert.deepEqual(view.messages,branch);
    assert.deepEqual(await api.remove({...target,operation:'confirm',receiptId:grant.receiptId}),{status:'refused'});
    const next=await api.remove({...target,operation:'prepare'});
    assert.equal(next.status,'confirmation-required');
    assert.deepEqual(await api.remove({...target,operation:'confirm',receiptId:next.receiptId}),{status:'deleting'});
    await stop();
    // Real process restart: libSQL native state from warm execution/earlier cold
    // compaction is not part of the next guarded startup.
    const env={...process.env,TORI_GENERATED_GUARDED_COLD_PROOF:JSON.stringify({dir,target,receiptId:next.receiptId,keep})};
    delete env.NODE_TEST_CONTEXT;
    const restart=await promisify(execFile)(process.execPath,['--test',fileURLToPath(import.meta.url)],{env,timeout:25000});
    assert.match(restart.stdout,/PASS_GUARDED_GENERATED_FRESH_RESTART/);
  }finally{
    try{await stop();}finally{durable.close();}
  }
});
