import assert from 'node:assert/strict';
import {createHash,randomBytes,randomUUID} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {copyFileSync,mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import test from 'node:test';
import {setTimeout as sleep} from 'node:timers/promises';
import {type NativeActionReceipt} from '@victframework/application';
import {createInstalledHealer} from '../../src/stage04/healer/installed-recovery.ts';
import {createSqliteStores,createSqliteAgentControlStores} from '@victframework/store-sqlite';
import {startStage02Preview} from '../../src/host/stage02-preview.ts';
import {type SyntheticChatWriteOperator} from '../../src/host/stage04-chat-write.ts';
import {extensionSurfaceEndpoint,type TrustedWorkspaceExtension} from '../../src/extensions/ui-contract.ts';
import {stage02Endpoint,type Stage02View} from '../../src/browser/stage02-port.ts';
import {stage04OwnerReviewEndpoint} from '../../src/stage04/operator/owner-port.ts';
import {type Stage04SelectedMaterial} from '../../src/stage04/operator/coordinator.ts';
import {CandidateStaging,materializeCandidate} from '../../src/stage04/builder/staging.mjs';
import {createDeclarativeExtension} from '../../src/stage04/builder/generated-adapter.ts';
import {names} from '../../src/stage04/builder/author.mjs';
import {builderSurface} from '../../src/stage04/builder/handoff.ts';
import {digest} from '../../src/stage04/worker/program.mjs';
import {readWindowsWorkerPolicy} from '../../src/stage04/worker/windows-helper/policy.mjs';
import {OFFLINE_MODEL_ID,OFFLINE_MODEL_PROVIDER} from '@victframework/mastra';
import {openBuilder,actionId as builderAction,extensionId as builderId} from '../../extensions/builder/adapter.ts';
import type {WorkspaceView} from '../../src/browser/port.ts';

const appId='tori.stage01-native-conversation';
const proposalPrompt='Build a Film Practice Log extension with date, what I practiced, what worked, and next experiment.';
const brief={slug:'film-practice-log',title:'Film Practice Log',description:'A fictional scene-practice journal.',fields:[
  {name:'practicedDate',label:'Practice date',codec:'date',required:true},
  {name:'practiced',label:'What I practiced',codec:'text',required:true},
  {name:'worked',label:'What worked and why',codec:'text',required:true},
  {name:'nextExperiment',label:'Next experiment',codec:'text',required:true},
  {name:'project',label:'Scene or project',codec:'text',required:false},
  {name:'sourceLink',label:'Source link',codec:'https',required:false},
]};
const savedFields={practicedDate:'2026-12-10',practiced:'Diffused blue light in a fictional scene.',
  worked:'Soft reflections gave the face room.',nextExperiment:'Move the source to the doorway.',project:'Fictional Lantern Test',sourceLink:'https://practice.example.invalid/reference'};
const pin=(path:string)=>({path,digest:'sha256:'+createHash('sha256').update(readFileSync(path)).digest('hex')});
const bin=(name:string)=>pin(execFileSync('which',[name],{encoding:'utf8'}).trim());
const workerPolicy=()=>({
  unshare:bin('unshare'),bwrap:bin('bwrap'),prlimit:bin('prlimit'),node:pin(process.execPath),
  libraries:[...new Set(execFileSync('ldd',[process.execPath],{encoding:'utf8'}).match(/\/lib(?:64)?\/[^\s]+/gu))].map(pin),
  cpuSeconds:2,addressBytes:1073741824,openFiles:64,wallMs:6000,heapMiB:64,messageBytes:262144
});
async function until<T>(f:()=>T|Promise<T>){
  const deadline=Date.now()+(process.platform==='win32'?40_000:8_500);
  while(Date.now()<deadline){const value=await f();if(value)return value;await sleep(25);}
  throw Error('Expected native Builder proof was not observed.');
}
type Preview=Awaited<ReturnType<typeof startStage02Preview>>;
type Request=Awaited<ReturnType<typeof client>>;
async function client(app:Preview){
  const response=await fetch(app.server.bootstrapUrl,{redirect:'manual'});
  assert.equal(response.status,303);
  const cookie=response.headers.getSetCookie()[0]!.split(';')[0]!;
  return (path:string,body?:unknown)=>fetch(app.server.origin+path,{headers:{Cookie:cookie,
    ...(body===undefined?{}:{Origin:app.server.origin,'Content-Type':'application/json'})},
    ...(body===undefined?{}:{method:'POST',body:JSON.stringify(body)})});
}
async function json(request:Request,path:string,body?:unknown,expected=200){
  const response=await request(path,body);
  const data=await response.json();
  assert.equal(response.status,expected,JSON.stringify(data));
  return data;
}
const settings=(request:Request)=>json(request,stage02Endpoint) as Promise<Stage02View>;
const command=async(request:Request,kind:string,fields:object={})=>json(request,stage02Endpoint,{
  kind,expectedRevision:(await settings(request)).revision,...fields,
});
const workspace=(request:Request)=>json(request,'/api/workspace') as Promise<WorkspaceView>;
const surface=async(request:Request,id:string)=>(await workspace(request)).extensionSurfaces?.find(x=>x.id===id);
function recordRows(directory:string,extensionId:string){
  const store=new DatabaseSync(join(directory,'stage04-worker.sqlite'),{readOnly:true});
  try{return store.prepare('SELECT record_id,payload,receipt FROM tori_worker_commit_v1 WHERE kind=? AND extension=? ORDER BY record_id')
    .all('artifact.append',extensionId);}
  finally{store.close();}
}
async function history(directory:string){
  const control=createSqliteAgentControlStores({path:join(directory,'extension-releases.sqlite')});
  try{return [...await control.control.listReleaseSelections(appId)].sort((a,b)=>b.selectionRevision-a.selectionRevision);}
  finally{control.close();}
}
async function submit(request:Request,route:string,action:string,note:typeof savedFields){
  const rendered=await surface(request,route);
  assert.ok(rendered);
  const endpoint=extensionSurfaceEndpoint(rendered);
  const form=await json(request,endpoint);
  assert.ok(Object.values(form.nativeForm.plan.forms).length>0);
  const body={activation:rendered.activation,command:{actionId:action,requestId:randomUUID(),input:note}};
  await json(request,endpoint,body);
  return {endpoint,body};
}

test('generated Film Practice Log heals by exact approved compatible rollback; failed repair retains serving selection and records', {timeout:process.platform==='win32'?180_000:75_000},async()=>{
  const directory=mkdtempSync(join(tmpdir(),'tori-generated-operator-'));
  const previewDirectory=mkdtempSync(join(tmpdir(),'tori-generated-detached-'));
  const vaultKey=randomBytes(32),previewKey=randomBytes(32);
  const windows = process.platform==='win32';
  const workerDirectory=process.env.TORI_STAGE04_WINDOWS_WORKER;
  assert.ok(!windows||workerDirectory,'Set TORI_STAGE04_WINDOWS_WORKER to the prepared pinned worker directory.');
  const policy=windows ? readWindowsWorkerPolicy(workerDirectory) : workerPolicy();
  const dependency=windows ? policy.guest : policy.bwrap;
  const workerDependency=join(directory,windows?'healer-probe-guest.cwasm':'healer-probe-bwrap');
  copyFileSync(dependency.path,workerDependency);
  const dependencyPin={...dependency,path:workerDependency};
  const selectedWorkerPolicy=windows ? {...policy,guest:dependencyPin} : {...policy,bwrap:dependencyPin};
  const receiptLog=new Map<string,NativeActionReceipt>();
  const executionStores=new Map<string,ReturnType<typeof createSqliteStores>>();
  function observeNativeReceipt(definition:TrustedWorkspaceExtension):TrustedWorkspaceExtension {
    return {...definition,async open(host){
      const runtime=await definition.open(host);
      return {...runtime,surfaces:runtime.surfaces.map(s=>!s.nativeForm?s:{
        ...s,nativeForm:{async submit(request){
          const result=await s.nativeForm!.submit(request);
          if(result.receipt?.runId)receiptLog.set(result.receipt.runId,result.receipt);
          return result;
        }},
      })};
    }};
  }
  const packageSetDigest=JSON.parse(execFileSync(process.execPath,[
    'scripts/verify-stage02-package-pins.mjs','vendor/stage02/manifest.json','package-lock.json',
  ],{encoding:'utf8'})).packageSetDigest;
  const builder=openBuilder({packageSetDigest,workerPolicy:policy,authorPolicy:{wallMs:15000,messageBytes:1048576},allowedRoute:r=>r.routeId==='stage02-generated-preview'&&r.providerId===OFFLINE_MODEL_PROVIDER&&r.modelId===OFFLINE_MODEL_ID});
  let operatorDecision:Parameters<SyntheticChatWriteOperator['bind']>[0]|undefined;
  const materials=new Map<string,Stage04SelectedMaterial>();
  const evidence=new Map<string,string>();
  let restored:TrustedWorkspaceExtension[]=[];
  let expectedGrant:string|undefined,ownerApprovedOccurrence:number|undefined,revoked=false;
  const options={directory,assetsDir:directory,vaultKey,workspaceExtensions:[builder],
    generatedChatCard:{actionId:builderAction,fixtureToolInput:{prompt:proposalPrompt,args:brief}},
    syntheticChatWriteOperator:{bind(fn:NonNullable<typeof operatorDecision>){operatorDecision=fn;}},
    stage04Activation:{occupantKey:'synthetic-generated-operator-review',approvalValidityMs:180_000,
      readMaterial:async(ref:{candidateId:string})=>materials.get(ref.candidateId),
      readEvidence:async(ref:{candidateId:string})=>evidence.get(ref.candidateId),
      readAuthority:async(candidate:Stage04SelectedMaterial)=>candidate.snapshot.kind==='rollback'?{policy:'fixture-owner-policy-1',grants:[]}:
        !revoked&&expectedGrant&&JSON.stringify(candidate.snapshot.grants)===JSON.stringify([expectedGrant])
          ?{policy:'fixture-owner-policy-1',grants:[expectedGrant]}:undefined,
      restoreDefinitions:async()=>restored,
    }};
  let running:Preview|undefined, detached:Preview|undefined;
  let packetFiles:ReturnType<typeof materializeCandidate>|undefined;
  let failure:unknown;
  try{
    running=await startStage02Preview({...options,bootstrapGeneratedExtensions:[builderId]});
    let request=await client(running);
    const base=(await history(directory))[0]!;
    assert.equal(base.selectionRevision,1);
    const initialSurfaces=(await workspace(request)).extensionSurfaces??[];
    assert.deepEqual(initialSurfaces.map(({id,activation})=>[id,activation.extensionId]),[[builderSurface,builderId]],
      'only the installed Builder preview is available before generation');
    const initialInstalled=await running.inspect();
    assert.ok(initialInstalled);
    assert.ok(!initialInstalled.entities.some(entity=>entity.localId.startsWith('tori.'+brief.slug+'-')),
      'no generated Film Practice Log route, tool, or action is present');
    const p=(await workspace(request)).nativeConversation!.projection;
    await json(request,'/api/workspace',{action:'native-conversation',actionId:'tori.conversation.send',release:p.release,
      projectionRevision:p.revision,sessionId:p.sessionId,requestId:randomUUID(),text:proposalPrompt});
    const stores=createSqliteAgentControlStores({path:join(directory,'switch-control.sqlite')});
    let candidate:Awaited<ReturnType<CandidateStaging['read']>>;
    try{
      const approval=await until(async()=>(await stores.approvals.listOpenApprovals()).find(x=>x.capabilityId===builderAction));
      assert.ok(operatorDecision);
      await operatorDecision({approvalId:approval.approvalId,invocationId:approval.invocationId,
        turnId:approval.turnId,argDigest:approval.argDigest,decision:'approved'});
      await until(async()=>{
        const invocation=await stores.invocations.getInvocation(approval.invocationId);
        if(invocation?.status==='completed')return true;
        if(invocation?.status==='failed'||invocation?.status==='outcome_unknown'||invocation?.status==='cancelled'){
          throw Error('Governed Builder ended before staging: '+invocation.status+' ('+(invocation.errorCode??'no public code')+').');
        }
      });
      const sql=new DatabaseSync(join(directory,'stage04-staging.sqlite'),{readOnly:true});
      const row=sql.prepare('SELECT id,revision,workspace,actor FROM tori_build_staging_v1').get();
      sql.close();
      assert.ok(row&&row.workspace&&row.actor&&row.id&&row.revision);
      const staging=new CandidateStaging(join(directory,'stage04-staging.sqlite'));
      try{candidate=staging.read({workspaceId:row.workspace,actorId:row.actor},row.id,row.revision,()=> 'allow');}
      finally{staging.close();}
    }finally{stores.close();}
    assert.ok(candidate);
    assert.deepEqual(candidate.brief,brief);
    const envelope=candidate.envelope, ids=names(envelope.extensionId);
    assert.deepEqual(envelope.base,{release:base.releaseVersion,occurrence:1});
    packetFiles=materializeCandidate(candidate,directory);
    expectedGrant=ids.action; // Host policy decides; not copied from requested privileges.
    const definition=observeNativeReceipt(createDeclarativeExtension({packet:candidate,materialized:packetFiles,workerPolicy:selectedWorkerPolicy,
      hasGrant({grant,activation}){return !revoked&&grant===expectedGrant&&activation.selectionOccurrence===ownerApprovedOccurrence;}}));
    const detachedDefinition=createDeclarativeExtension({packet:candidate,materialized:packetFiles,workerPolicy:selectedWorkerPolicy,
      hasGrant({grant}){return grant===expectedGrant;}});
    const ref={candidateId:envelope.candidateId,revision:envelope.revision,kind:'install'} as const;
    materials.set(ref.candidateId,{snapshot:{...envelope,kind:'install'},definition,packageDigest:packetFiles.snapshot.digest});
    assert.equal(await surface(request,ids.route),undefined);
    assert.equal((await history(directory)).length,1,'Builder has not altered serving selection');
    // Independent disposable serving instance checks the actual authored bytes.
    detached=await startStage02Preview({directory:previewDirectory,assetsDir:previewDirectory,vaultKey:previewKey,
      workspaceExtensions:[builder,detachedDefinition],bootstrapGeneratedExtensions:[builderId,envelope.extensionId]});
    const previewRequest=await client(detached), previewValue={...savedFields,practiced:'Preview only: different fictional lighting.'};
    await submit(previewRequest,ids.route,ids.action,previewValue);
    const previewRecords=recordRows(previewDirectory,envelope.extensionId);
    assert.equal(previewRecords.length,1);
    assert.deepEqual(JSON.parse(String(previewRecords[0]?.payload)),previewValue);
    evidence.set(ref.candidateId,digest({tree:envelope.treeDigest,package:packetFiles.snapshot.digest,
      check:'isolated-installed-form',row:previewRecords[0]?.record_id,profile:'synthetic-disposable'}));
    await detached.close();detached=undefined;
    const staged=await running.stage04!.propose(ref);
    assert.equal(await surface(request,ids.route),undefined);
    await json(request,stage02Endpoint,{kind:'prepare',action:'enable',extensionId:envelope.extensionId,
      expectedRevision:(await settings(request)).revision},400);
    assert.deepEqual((await json(request,stage04OwnerReviewEndpoint)).review,staged);
    assert.equal((await history(directory)).length,1);
    await json(request,stage04OwnerReviewEndpoint,{id:staged.id,hash:'sha256:different'},409);
    const approval={id:staged.id,hash:staged.hash};
    const published=await json(request,stage04OwnerReviewEndpoint,approval);
    assert.equal(published.status,'ready');
    ownerApprovedOccurrence=published.occurrence;
    assert.equal((await history(directory))[0]?.operationId,published.opId);
    assert.equal(recordRows(directory,envelope.extensionId).length,0,'preview row does not leak');
    const actual=await submit(request,ids.route,ids.action,savedFields);
    const records=recordRows(directory,envelope.extensionId);
    assert.equal(records.length,1);assert.deepEqual(JSON.parse(String(records[0]?.payload)),savedFields);
    assert.notEqual(records[0]?.record_id,previewRecords[0]?.record_id);

    const selectedLog=(await history(directory))[0]!;
    const chatBefore=(await workspace(request)).messages;
    const sibling='tori.daily-brief';
    const siblingDraft=await command(request,'prepare',{action:'enable',extensionId:sibling});
    await command(request,'approve',{candidateId:siblingDraft.candidate.id});
    const faultyBase=(await history(directory))[0]!;
    assert.equal(faultyBase.selectionRevision,selectedLog.selectionRevision+1);
    assert.notEqual(faultyBase.releaseVersion,selectedLog.releaseVersion);
    ownerApprovedOccurrence=faultyBase.selectionRevision;
    const faulty=await surface(request,ids.route);assert.ok(faulty);
    const faultyModel=await running.inspect();assert.ok(faultyModel);
    const actionKey=faultyModel.entities.find(x=>x.kind==='action'&&x.localId===ids.action)?.key;assert.ok(actionKey);
    rmSync(workerDependency);
    await json(request,extensionSurfaceEndpoint(faulty),{activation:faulty.activation,command:{actionId:ids.action,
      requestId:randomUUID(),input:{...savedFields,practiced:'Not recorded during genuine worker dependency failure.'}}},409);
    assert.deepEqual(recordRows(directory,envelope.extensionId),records);
    const failedReceipt=[...receiptLog.values()].find(x=>x.runStatus==='not-completed');
    assert.ok(failedReceipt?.runId);
    const healer=createInstalledHealer({
      async selected(){
        const [picked]=await history(directory);
        const mapped=(await running!.inspect())?.layers.installed;
        if(!picked||mapped?.state!=='current'||picked.releaseVersion!==mapped.releaseVersion)return;
        return {applicationId:appId,releaseVersion:picked.releaseVersion,occurrence:picked.selectionRevision,generation:mapped.generation};
      },
      inspect:()=>running!.inspect(),
      async attempt(args){
        const receipt=receiptLog.get(args.attemptId);
        if(!receipt||args.subjectKey!==actionKey)return {state:'denied'};
        return {state:'observed',receipt:{...receipt,attemptId:args.attemptId,subjectKey:actionKey,
          structureDigest:faultyModel.structureDigest}};
      },
      async execution(selection){
        let store=executionStores.get(selection.releaseVersion);
        if(!store){store=createSqliteStores({path:join(directory,'runs-'+selection.releaseVersion+'.sqlite')});
          executionStores.set(selection.releaseVersion,store);}
        return store.execution;
      },
    });
    const diagnosis=await healer.diagnose({attemptId:failedReceipt.runId,subjectKey:actionKey});
    assert.equal(diagnosis?.evidenceCode,'VICT_RUNTIME_CAPABILITY_THREW');
    assert.equal(diagnosis?.capabilityId,ids.capability);
    assert.equal(diagnosis?.selection.occurrence,faultyBase.selectionRevision);
    const operator={prepare:(reference:{candidateId:string;revision:string;kind:'install'|'rollback'})=>running!.stage04!.propose(reference)};
    const rollback={candidateId:'generated-healer-rollback',revision:'1',kind:'rollback'} as const;
    materials.set(rollback.candidateId,{snapshot:{...rollback,base:{release:faultyBase.releaseVersion,occurrence:faultyBase.selectionRevision},
      config:{},grants:[],dataTransition:{kind:'preserve'}},targetRelease:selectedLog.releaseVersion});
    // Try and actually fail the compatible target's user journey before creating a review.
    detached=await startStage02Preview({directory:previewDirectory,assetsDir:previewDirectory,vaultKey:previewKey,
      workspaceExtensions:[builder,detachedDefinition]});
    const targetCapture=(await detached.inspect())?.layers.installed;
    assert.equal(targetCapture?.state,'current');
    assert.equal(targetCapture?.releaseVersion,selectedLog.releaseVersion,'detached mirrors the exact compatible target release');
    const q=await client(detached);
    const previewRowsBefore=recordRows(previewDirectory,envelope.extensionId);
    const broken=await surface(q,ids.route);assert.ok(broken);
    await json(q,extensionSurfaceEndpoint(broken),{activation:broken.activation,command:{actionId:ids.action,
      requestId:randomUUID(),input:savedFields}},409);
    assert.deepEqual(recordRows(previewDirectory,envelope.extensionId),previewRowsBefore);
    await assert.rejects(()=>healer.prepareRepair(diagnosis!,rollback,operator),/AUTHORITY_OR_EVIDENCE/);
    assert.deepEqual((await history(directory))[0],faultyBase);
    assert.deepEqual(recordRows(directory,envelope.extensionId),records);
    // Only isolated preview can use restored dependency until an owner approves reselection.
    await running.stage04!.fence.run(()=>{revoked=true;copyFileSync(dependency.path,workerDependency);});
    const recoveryProbe={...savedFields,practiced:'Detached healed target check, never stored in serving log.'};
    await submit(q,ids.route,ids.action,recoveryProbe);
    const healedPreviewRows=recordRows(previewDirectory,envelope.extensionId);
    const healedRow=healedPreviewRows.find(r=>JSON.parse(String(r.payload)).practiced===recoveryProbe.practiced);
    assert.equal(healedPreviewRows.length,previewRowsBefore.length+1);
    assert.ok(healedRow);
    // Evidence binds the rollback target to exact package, dependency and independent successful attempt.
    evidence.set(rollback.candidateId,digest({target:selectedLog.releaseVersion,check:'exact-prior-generated-module-worker-probe',
      tree:envelope.treeDigest,program:envelope.programDigest,package:packetFiles.snapshot.digest,
      dependency:dependencyPin.digest,receipt:healedRow.receipt}));
    await detached.close();detached=undefined;
    const review=await healer.prepareRepair(diagnosis!,rollback,operator);assert.ok(review);
    assert.equal(review.targetRelease,selectedLog.releaseVersion);
    assert.deepEqual((await history(directory))[0],faultyBase,'preparation is not selection');
    const governance=createSqliteAgentControlStores({path:join(directory,'extension-releases.sqlite')});
    let checked:NonNullable<Awaited<ReturnType<typeof governance.control.getChangeSet>>>;
    try{
      const record=await governance.control.getChangeSet(review.id);
      assert.ok(record?.validation&&record.simulation);
      checked=record;
      assert.equal(record.validation.outcome,'passed');assert.equal(record.simulation.outcome,'passed');
      assert.notEqual(record.validation.runId,record.simulation.runId);
      assert.equal(record.base.expectedSelectionRevision,faultyBase.selectionRevision);
      assert.equal(record.operations[0]?.kind,'rollback-release');
    }finally{governance.close();}
    await json(request,stage04OwnerReviewEndpoint,{id:review.id,hash:'sha256:wrong'},409);
    assert.deepEqual((await history(directory))[0],faultyBase);
    const selected=await json(request,stage04OwnerReviewEndpoint,{id:review.id,hash:review.hash});
    assert.equal(selected.status,'ready');
    assert.equal(selected.release,selectedLog.releaseVersion);
    assert.equal(selected.occurrence,faultyBase.selectionRevision+1);
    assert.equal((await history(directory))[0]?.reason,'rollback');
    const acceptedControl=createSqliteAgentControlStores({path:join(directory,'extension-releases.sqlite')});
    try{
      const [decision]=await acceptedControl.control.listChangeSetApprovals(review.id);
      assert.equal(decision?.decision,'approved');
      assert.notEqual(decision?.approverActorId,checked.authorActorId);
      assert.equal(decision?.contentHash,checked.contentHash);
      const [op]=await acceptedControl.control.listOperationReceipts(review.id);
      assert.equal(op?.state,'applied');
      assert.equal((await acceptedControl.control.getChangeSet(review.id))?.status,'committed');
    }finally{acceptedControl.close();}
    assert.deepEqual(recordRows(directory,envelope.extensionId),records);
    assert.deepEqual((await workspace(request)).messages,chatBefore);
    ownerApprovedOccurrence=selected.occurrence;revoked=false;
    const restoredSurface=await surface(request,ids.route);assert.ok(restoredSurface);
    await json(request,extensionSurfaceEndpoint(restoredSurface),actual.body,409);
    assert.equal(await healer.diagnose({attemptId:failedReceipt.runId,subjectKey:actionKey}),undefined);
    await submit(request,ids.route,ids.action,{...savedFields,practiced:'Fresh deliberate entry after approved rollback.'});
    const final=recordRows(directory,envelope.extensionId);
    assert.equal(final.length,2);assert.ok(final.some(r=>JSON.stringify(r)===JSON.stringify(records[0])));
    restored=[definition];
    await running.close();running=await startStage02Preview(options);request=await client(running);
    assert.deepEqual(recordRows(directory,envelope.extensionId),final);
    assert.deepEqual((await workspace(request)).messages,chatBefore);
    console.log(JSON.stringify({failure:diagnosis?.runId,failedRelease:faultyBase.releaseVersion,
      failedOccurrence:faultyBase.selectionRevision,target:review.targetRelease,restoredOccurrence:selected.occurrence,
      changeSet:review.id,newRows:final.length}));
  }catch(error){
    failure=error;
    throw error;
  }finally{
    await detached?.close();await running?.close();packetFiles?.remove();
    await Promise.all([...executionStores.values()].map(s=>s.dispose()));
    vaultKey.fill(0);previewKey.fill(0);
    // The Windows verification runner cleans its disposable root after native SQLite handles close.
    if(process.platform!=='win32'||process.env.TORI_HEALER_TEST_ROOT!==tmpdir()){
      try{
        rmSync(directory,{recursive:true,force:true,maxRetries:8,retryDelay:75});
        rmSync(previewDirectory,{recursive:true,force:true,maxRetries:8,retryDelay:75});
      }catch(error){
        if(!failure)throw error;
        console.warn('Disposable Healer cleanup also failed:',(error as NodeJS.ErrnoException).code);
      }
    }
  }
});
