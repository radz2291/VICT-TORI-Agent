import {randomUUID} from 'node:crypto';
import assert from 'node:assert/strict';
import {mkdtempSync,readdirSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import test from 'node:test';
import {stringify} from 'yaml';
import {computeReleaseVersion,currentNativeScheduleTick,createNativeScheduleRunner} from '@victframework/application';
import {neutralJsonContract} from '@victframework/sdk';
import {createInMemoryStores,createRuntime,readDescriptionActivation,readDescriptionDefault} from '@victframework/runtime';
import {createDeterministicOfflineModel,OFFLINE_MODEL_ID,OFFLINE_MODEL_PROVIDER,sanitizeCapabilityToolName} from '@victframework/mastra';
import {
  openOwnerConfiguredNativeConversation,type NativeWorkspaceExtensionCandidate,type NativeWorkspaceExtensions,
} from '../../src/host/native-fixture.ts';
import {createWorkspacePorts} from '../../src/host/workspace-projection.ts';
import {openStage02ScheduleJournal} from '../../src/host/stage02-schedule-journal.ts';

const revision='1', grant='extension.execute', producer={id:'tori.proof-clock',revision};
const ids=['tori.proof-brief','tori.proof-check'];
const plans=ids.map((id,index)=>{
  const graphId=id+'.workflow', actionId=id+'.run', capabilityId=id+'.effect';
  return {
    id,graphId,actionId,capabilityId,
    module:{
      id:'proof-'+index,actions:[{id:actionId,revision,kind:'capability',capabilityId,capabilityRevision:revision,
        inputContractId:neutralJsonContract.id,inputContractRevision:neutralJsonContract.revision,
        outputContractId:neutralJsonContract.id,outputContractRevision:neutralJsonContract.revision}],
      workflows:[{id:graphId,revision,actionId,agent:{id:index===0?'tori':'tori.reviewer',revision},
        graph:{id:graphId,entry:'effect',nodes:[{id:'effect',capability:capabilityId}],edges:[]}}],
      triggers:[{id:id+'.schedule',revision,kind:'utc-interval' as const,actionId,intervalSeconds:86400,
        phaseSeconds:1800,windowSeconds:15,permission:grant,producer:{...producer}}],
      ...(index===0?{contractRefs:[{id:neutralJsonContract.id,revision:neutralJsonContract.revision}]}:{}),
      capabilityRefs:[{id:capabilityId,revision}],
    },
  };
});

test('the same Tori host boots only a durably matched extension candidate and fences stale generations', async t=>{
  const directory=mkdtempSync(join(tmpdir(),'tori-stage02-real-mount-'));
  t.after(()=>rmSync(directory,{recursive:true,force:true}));
  let approved:Readonly<{release:string;occurrence:number}>|undefined;
  let captured:NativeWorkspaceExtensionCandidate|undefined;
  let authorized=true;
  const hits:string[]=[];
  const typeCtx={};
  const readAction=plans[0]!.actionId;
  let toolSubject:{actorId:string;workspaceId:string}|undefined;
  let extensionToolEnabled=true;
  const extensions:NativeWorkspaceExtensions={
    chatTool:{
      actionId:readAction,description:'Read the trusted workspace proof.',
      modelRouteSupported:route=>route.routeId==='fixture.adapter',
      async eligible(subject){toolSubject=subject;return extensionToolEnabled;},
      invoke(subject){
        assert.equal(subject.selectionRevision,workspace.extensionNative!.selection.selectionRevision);
        const {host,selection}=workspace.extensionNative!;
        return host.dispatch({generation:selection.generation,actionId:readAction,input:{}},typeCtx);
      },
    },
    briefModelRouteSupported:route=>route.routeId==='fixture.adapter',
    modules:plans.map(({id,module})=>({extensionId:id,path:'fixture.yaml',source:stringify(module)})),
    catalog:{
      contracts:[{id:neutralJsonContract.id,revision:neutralJsonContract.revision}],
      capabilities:plans.map(({capabilityId:id})=>({id,revision})),
    },
    contracts:[neutralJsonContract],
    contributionSetDigest:'sha256:'+'a'.repeat(64),
    async prepareWorkflows(build){
      const workflows=await Promise.all(build.candidate.assembly.workflows.map(async ({actionId,graph})=>{
        const declared=plans.find(item=>item.graphId===graph.id)!;
        assert.ok(declared);
        const store=createInMemoryStores();
        const runtime=createRuntime({stores:store,authority:{grants:[grant]}});
        runtime.registerCapability({id:declared.capabilityId,revision,effect:'read',permissions:[grant],
          input:neutralJsonContract,output:neutralJsonContract,invoke(){
            hits.push(actionId);return {observed:actionId};
          }});
        const activation=await runtime.activate(graph);
        assert.ok(activation.ok);
        return {actionId,graphId:graph.id,activationVersion:activation.activationVersion,runtime,catalog:store.catalog};
      }));
      return {workflows,runtime:{
        async readSelection(graphId){
          const item=workflows.find(row=>row.graphId===graphId);
          return item?readDescriptionDefault(item.catalog,graphId):{state:'unknown'};
        },
        async readActivationIdentity(version){
          const item=workflows.find(row=>row.activationVersion===version);
          if(!item)return;
          const structure=await readDescriptionActivation(item.catalog,version);
          return structure?{graphId:item.graphId,activationVersion:version,structure}:undefined;
        },
      }};
    },
    capturePrepared(candidate){captured=candidate;},
    async authorizeSelection(candidate){
      return approved?.release===candidate.releaseVersion?{selectionRevision:approved.occurrence}:undefined;
    },
    async authorizeDispatch({context}){
      return authorized&&context===typeCtx?{actor:'tori.proof-dispatch',permissions:[grant]}:undefined;
    },
  };
  const opts={directory,vaultKey:new Uint8Array(32).fill(1),modeId:'fixture',
    adapters:[{routeId:'fixture.adapter',providerId:OFFLINE_MODEL_PROVIDER,models:[{id:OFFLINE_MODEL_ID}],
      async probe(){return 'passed' as const;},prepare(){
        return createDeterministicOfflineModel({script:{
          'Use the installed read.':{kind:'tool-call',toolName:sanitizeCapabilityToolName(readAction),args:{},thenText:'Read from the installed workflow.'},
          'Do not call a revoked read.':{kind:'text',text:'No read needed.'},
        }});
      }}],
    sharedConversation:true,experimentalInlineVersionReview:true as const,extensions,
  };
  await assert.rejects(openOwnerConfiguredNativeConversation(opts),/TORI_EXTENSION_SELECTION_UNVERIFIED/);
  assert.ok(captured);
  assert.equal(computeReleaseVersion(captured.manifest),captured.releaseVersion);
  assert.equal(captured.manifest.applicationId,'tori.stage01-native-conversation');
  assert.equal(captured.manifest.activation.kind,'references');
  assert.equal(readdirSync(directory).some(x=>x.startsWith('native-release-')),false);
  assert.deepEqual(hits,[]);
  approved={release:captured.releaseVersion,occurrence:3};
  let workspace=await openOwnerConfiguredNativeConversation(opts);
  t.after(()=>workspace.close());
  const e=workspace.extensionNative;
  assert.ok(e?.host&&e.candidate.releaseVersion===approved.release);
  assert.equal(e.selection.selectionRevision,3);
  const projection=await e.inspect();
  assert.ok(projection?.layers.assembly.state==='matched');
  assert.ok(projection.layers.source.state==='matched');
  assert.deepEqual(projection.entities.filter(({kind})=>kind==='agent').map(({localId})=>localId).sort(),
    ['tori','tori.reviewer']);
  assert.equal(projection.entities.filter(({kind})=>kind==='trigger').length,2);
  const priorChat=await workspace.createConversation!();
  const selected=e.host.current()!;
  assert.equal(selected.assembly?.schedules.length,2);
  const early=await e.host.dispatch({generation:e.selection.generation,actionId:plans[0]!.actionId,input:{}},{});
  assert.equal(early.ok,false);
  assert.deepEqual(hits,[]);
  const journal=openStage02ScheduleJournal(join(directory,'scoped-journal.sqlite'));
  t.after(()=>journal.close());
  const now=new Date('2026-12-10T00:30:05.000Z');
  const schedule=selected.assembly!.schedules[0]!;
  const scope={workspaceId:'workspace.proof',appId:e.candidate.applicationId,scheduleId:schedule.id};
  const runner=createNativeScheduleRunner({host:e.host,claimStore:journal.claimStore(scope),now:()=>now,
    authorizeTick:()=>({producer,permissions:[grant],dispatchContext:typeCtx})});
  const tick=currentNativeScheduleTick(e.selection.generation,schedule,now)!;
  const result=await runner.tick(tick,null);
  journal.recordOutcome(scope,schedule,tick,result);
  assert.ok(result.ok);
  assert.deepEqual(hits,[schedule.actionId]);
  assert.equal(journal.inspectOccurrence(scope,schedule,tick.scheduledAt,now).state,'completed');
  assert.equal((await runner.tick(tick,null)).ok,false);
  assert.deepEqual(hits,[schedule.actionId]);

  authorized=false;
  assert.equal((await e.host.dispatch({generation:e.selection.generation,actionId:plans[1]!.actionId,input:{}},typeCtx)).ok,false);
  authorized=true;
  approved={release:approved.release,occurrence:4};
  assert.equal((await e.host.dispatch({generation:e.selection.generation,actionId:plans[1]!.actionId,input:{}},typeCtx)).ok,false);
  assert.equal(await e.inspect(),undefined);
  assert.deepEqual(hits,[schedule.actionId]);
  await workspace.close();
  workspace=await openOwnerConfiguredNativeConversation(opts);
  assert.ok(workspace.extensionNative);
  assert.equal(workspace.extensionNative.selection.selectionRevision,4);
  assert.notEqual(workspace.extensionNative.selection.generation,e.selection.generation);
  assert.deepEqual(await workspace.history(priorChat),[]);
  assert.equal((await workspace.extensionNative.host.dispatch({generation:e.selection.generation,actionId:plans[1]!.actionId,input:{}},typeCtx)).ok,false);
  assert.deepEqual(hits,[schedule.actionId]);
  const settings=workspace.providerConnections!;
  const blank=await settings.view();
  const added=await settings.mutate({action:'add',revision:blank.revision,routeId:'fixture.adapter',
    label:'Offline route',modelIds:[OFFLINE_MODEL_ID],secret:'generated-only'});
  const connectionId=added.view.connections[0]!.id;
  const enabled=await settings.mutate({action:'set-enabled',revision:added.view.revision,connectionId,enabled:true});
  await settings.mutate({action:'set-default',revision:enabled.view.revision,selection:{
    connectionId,modelId:OFFLINE_MODEL_ID,modeId:'fixture',tools:[],
  }});
  const port=createWorkspacePorts(workspace,{installedConversation:workspace.installedConversation})(priorChat);
  async function submit(message:string,expected:string){
    const initial=(await port.read()).nativeConversation!.projection!;
    const done=new Promise<Awaited<ReturnType<typeof port.read>>>((resolve,reject)=>{
      let dispose:()=>void=()=>{};
      const timer=setTimeout(()=>{dispose();reject(Error('Timed out waiting for '+expected));},2500);
      dispose=port.subscribe(snapshot=>{
        if(snapshot.run?.phase==='running'||snapshot.messages.at(-1)?.text!==expected)return;
        clearTimeout(timer);dispose();resolve(snapshot);
      });
    });
    assert.equal(await port.dispatchInstalledConversation!({actionId:'tori.conversation.send',requestId:randomUUID(),
      release:initial.release,sessionId:initial.sessionId,projectionRevision:initial.revision,text:message}),true);
    assert.equal((await done).run?.phase,'completed');
  }
  await submit('Use the installed read.','Read from the installed workflow.');
  assert.deepEqual(hits,[schedule.actionId,readAction]);
  assert.ok(toolSubject);
  const mounted=workspace.extensionNative!;
  // The previous bare resolver call now fails closed: only the installed
  // dispatch lane can supply a current action authorization.
  assert.equal(await mounted.resolveBriefModel(toolSubject as Parameters<typeof mounted.resolveBriefModel>[0]),undefined);
  let briefAllowed=true;
  const authorizedBrief={...toolSubject,authorizes:async()=>briefAllowed};
  const model=await mounted.resolveBriefModel(authorizedBrief);
  assert.ok(model);
  assert.deepEqual(model.activation.capabilities,[]);
  assert.ok(await model.modelFactory(model.activation.profile.profile.modelProfile));
  assert.equal(await mounted.resolveBriefModel({...authorizedBrief,workspaceId:'foreign-workspace'}),undefined);
  briefAllowed=false;
  await assert.rejects(model.assertCurrent(),/TORI_BRIEF_MODEL_UNAVAILABLE/);
  assert.equal(await mounted.resolveBriefModel(authorizedBrief),undefined);
  briefAllowed=true;
  extensionToolEnabled=false;
  await submit('Do not call a revoked read.','No read needed.');
  assert.deepEqual(hits,[schedule.actionId,readAction]);
  approved={release:approved.release,occurrence:5};
  await assert.rejects(model.assertCurrent(),/TORI_BRIEF_MODEL_UNAVAILABLE/);
});
