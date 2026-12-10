import assert from 'node:assert/strict';
import {createHash,randomBytes,randomUUID} from 'node:crypto';
import {execFileSync,spawn} from 'node:child_process';
import {mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import test from 'node:test';
import {setTimeout as sleep} from 'node:timers/promises';
import {createSqliteAgentControlStores} from '@victframework/store-sqlite';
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
import {OFFLINE_MODEL_ID,OFFLINE_MODEL_PROVIDER} from '@victframework/mastra';
import {openBuilder,actionId as builderAction,extensionId as builderId} from '../../extensions/builder/adapter.ts';
import type {WorkspaceView} from '../../src/browser/port.ts';

const appId='tori.stage01-native-conversation';
const proposalPrompt='Build a Film Practice Log extension with date, what I practiced, what worked, and next experiment.';
const brief={slug:'film-practice-log',title:'Film Practice Log',description:'A fictional scene-practice journal.',fields:[
  {name:'practicedDate',label:'Practice date',codec:'date',required:true,role:'group-date'},
  {name:'practiced',label:'What I practiced',codec:'text',required:true},
  {name:'worked',label:'What worked and why',codec:'text',required:true},
  {name:'nextExperiment',label:'Next experiment',codec:'text',required:true,role:'next-step'},
  {name:'project',label:'Scene or project',codec:'text',required:false},
  {name:'sourceLink',label:'Source link',codec:'https',required:false},
]};
const chatPrompt='Record this new fictional practice note in my Film Practice Log.';
const savedFields={practicedDate:'2026-12-10',practiced:'Diffused blue light in a fictional scene.',
  worked:'Soft reflections gave the face room.',nextExperiment:'Move the source to the doorway.',project:'Fictional Lantern Test',sourceLink:'https://practice.example.invalid/reference'};
const chatFields={...savedFields,practicedDate:'2026-12-11',practiced:'Tested a harder edge on the same fictional shot.',
  nextExperiment:'Try a warmer bounce.'};
const pin=(path:string)=>({path,digest:'sha256:'+createHash('sha256').update(readFileSync(path)).digest('hex')});
const bin=(name:string)=>pin(execFileSync('which',[name],{encoding:'utf8'}).trim());
const workerPolicy=()=>({
  unshare:bin('unshare'),bwrap:bin('bwrap'),prlimit:bin('prlimit'),node:pin(process.execPath),
  libraries:[...new Set(execFileSync('ldd',[process.execPath],{encoding:'utf8'}).match(/\/lib(?:64)?\/[^\s]+/gu))].map(pin),
  cpuSeconds:2,addressBytes:1073741824,openFiles:64,wallMs:6000,heapMiB:64,messageBytes:262144
});
async function until<T>(f:()=>T|Promise<T>){
  for(let i=0;i<340;i++){const value=await f();if(value)return value;await sleep(25);}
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
  try{return store.prepare('SELECT record_id,payload,binding,receipt FROM tori_worker_commit_v1 WHERE kind=? AND extension=? ORDER BY record_id')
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

async function browserReview(app:Preview,kind:'install'|'rollback',candidateId:string,chromium:string){
  const child=spawn('python',['test/host/stage04-generated-owner-click.py'],{stdio:['pipe','pipe','pipe']});
  const errors:string[]=[],output:string[]=[];
  child.stderr.on('data',chunk=>errors.push(chunk.toString()));
  child.stdout.on('data',chunk=>output.push(chunk.toString()));
  child.stdin.end(JSON.stringify({bootstrap:app.server.issueBootstrapUrl(),kind,candidateId,chromium}));
  await new Promise<void>((resolve,reject)=>{
    child.once('error',reject);
    child.once('close',code=>code===0?resolve():reject(Error(errors.join('').split('\n').slice(-18).join('\n'))));
  });
  return JSON.parse(output.join(''));
}
async function nativeSend(request:Request,content:string){
  const p=(await workspace(request)).nativeConversation!.projection;
  await json(request,'/api/workspace',{action:'native-conversation',actionId:'tori.conversation.send',release:p.release,
    projectionRevision:p.revision,sessionId:p.sessionId,requestId:randomUUID(),text:content});
  return p;
}
async function approveTool(directory:string,action:string,operatorDecision:NonNullable<Parameters<SyntheticChatWriteOperator['bind']>[0]>|undefined){
  const control=createSqliteAgentControlStores({path:join(directory,'switch-control.sqlite')});
  try{
    const approval=await until(async()=>(await control.approvals.listOpenApprovals()).find(x=>x.capabilityId===action));
    assert.ok(operatorDecision);
    const decision=await operatorDecision({approvalId:approval.approvalId,invocationId:approval.invocationId,
      turnId:approval.turnId,argDigest:approval.argDigest,decision:'approved'});
    assert.notEqual(decision.approverActorId,approval.actorId);
    await until(async()=>(await control.invocations.getInvocation(approval.invocationId))?.status==='completed');
    await until(async()=>(await control.turns.getTurn(approval.turnId))?.status==='completed');
    return {approval,invocation:await control.invocations.getInvocation(approval.invocationId)};
  }finally{control.close();}
}

test('real Builder produces a package; isolated preview qualifies it; exact owner approval installs it', {timeout:75_000},async()=>{
  const directory=mkdtempSync(join(tmpdir(),'tori-generated-operator-'));
  const previewDirectory=mkdtempSync(join(tmpdir(),'tori-generated-detached-'));
  const vaultKey=randomBytes(32),previewKey=randomBytes(32),policy=workerPolicy();
  const packageSetDigest=JSON.parse(execFileSync(process.execPath,[
    'scripts/verify-stage02-package-pins.mjs','vendor/stage02/manifest.json','package-lock.json',
  ],{encoding:'utf8'})).packageSetDigest;
  const builder=openBuilder({packageSetDigest,workerPolicy:policy,authorPolicy:{wallMs:15000,messageBytes:1048576},allowedRoute:r=>r.routeId==='stage02-generated-preview'&&r.providerId===OFFLINE_MODEL_PROVIDER&&r.modelId===OFFLINE_MODEL_ID});
  let operatorDecision:Parameters<SyntheticChatWriteOperator['bind']>[0]|undefined;
  const materials=new Map<string,Stage04SelectedMaterial>();
  const evidence=new Map<string,string>();
  let restored:TrustedWorkspaceExtension[]=[];
  let expectedGrant:string|undefined,ownerApprovedOccurrence:number|undefined,revoked=false;
  const chromium=process.env.TORI_GENERATED_PROOF_CHROMIUM;
  const options={directory,assetsDir:chromium?join(process.cwd(),'var/browser-build'):directory,vaultKey,workspaceExtensions:[builder],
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
    const p=await nativeSend(request,proposalPrompt);
    const stores=createSqliteAgentControlStores({path:join(directory,'switch-control.sqlite')});
    let candidate:Awaited<ReturnType<CandidateStaging['read']>>;
    try{
      const approval=await until(async()=>(await stores.approvals.listOpenApprovals()).find(x=>x.capabilityId===builderAction));
      assert.ok(operatorDecision);
      await operatorDecision({approvalId:approval.approvalId,invocationId:approval.invocationId,
        turnId:approval.turnId,argDigest:approval.argDigest,decision:'approved'});
      await until(async()=>(await stores.invocations.getInvocation(approval.invocationId))?.status==='completed');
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
    const definition=createDeclarativeExtension({packet:candidate,materialized:packetFiles,workerPolicy:policy,
      history:{pageSize:10,canRead({extensionId,resource,activation}){
        return extensionId===envelope.extensionId&&resource===ids.artifact&&activation.selectionOccurrence===ownerApprovedOccurrence;
      }},
      hasGrant({grant,activation}){return !revoked&&grant===expectedGrant&&activation.selectionOccurrence===ownerApprovedOccurrence;},
      allowedRoute:r=>r.routeId==='stage02-generated-preview'&&r.providerId===OFFLINE_MODEL_PROVIDER&&r.modelId===OFFLINE_MODEL_ID});
    const detachedDefinition=createDeclarativeExtension({packet:candidate,materialized:packetFiles,workerPolicy:policy,
      history:{pageSize:10,canRead({extensionId,resource}){return extensionId===envelope.extensionId&&resource===ids.artifact;}},
      hasGrant({grant}){return grant===expectedGrant;}});
    const ref={candidateId:envelope.candidateId,revision:envelope.revision,kind:'install'} as const;
    materials.set(ref.candidateId,{snapshot:{...envelope,kind:'install'},definition,packageDigest:packetFiles.snapshot.digest});
    assert.equal(await surface(request,ids.route),undefined);
    assert.equal((await history(directory)).length,1,'Builder has not altered serving selection');
    // Independent disposable serving instance checks the actual authored bytes.
    detached=await startStage02Preview({directory:previewDirectory,assetsDir:previewDirectory,vaultKey:previewKey,
      workspaceExtensions:[detachedDefinition],bootstrapGeneratedExtensions:[envelope.extensionId]});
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
    const published=chromium?await browserReview(running,'install',ref.candidateId,chromium):
      await json(request,stage04OwnerReviewEndpoint,approval);
    assert.equal(published.status,'ready');
    ownerApprovedOccurrence=published.occurrence;
    assert.equal((await history(directory))[0]?.operationId,published.opId);
    assert.equal(recordRows(directory,envelope.extensionId).length,0,'preview row does not leak');
    const actual=await submit(request,ids.route,ids.action,savedFields);
    const formRecords=recordRows(directory,envelope.extensionId);
    assert.equal(formRecords.length,1);assert.deepEqual(JSON.parse(String(formRecords[0]?.payload)),savedFields);
    assert.notEqual(formRecords[0]?.record_id,previewRecords[0]?.record_id);
    assert.equal((await fetch(running.server.origin+actual.endpoint)).status,401);
    await json(request,actual.endpoint,{...actual.body,command:{...actual.body.command,sessionId:'other-session'}},404);
    const replay=await request(actual.endpoint,actual.body);
    assert.ok([200,409].includes(replay.status),'exact retry may acknowledge or refuse but must not duplicate');
    assert.deepEqual(recordRows(directory,envelope.extensionId),formRecords);

    // Reopen the same workspace with the deterministic test model now
    // emitting this installed extension's declared tool, not the Builder's.
    restored=[definition];
    const chatOptions={...options,generatedChatCard:{actionId:ids.action,fixtureToolInput:{prompt:chatPrompt,args:chatFields}}};
    await running.close(); running=undefined;
    running=await startStage02Preview(chatOptions);request=await client(running);
    assert.equal((await history(directory))[0]?.selectionRevision,published.occurrence);
    const sent=await nativeSend(request,chatPrompt);
    assert.equal(sent.sessionId,p.sessionId);
    const nativeChat=await approveTool(directory,ids.action,operatorDecision);
    const records=recordRows(directory,envelope.extensionId);
    assert.equal(records.length,2);
    const chatRow=records.find(row=>row.record_id!==formRecords[0]?.record_id)!;
    assert.deepEqual(JSON.parse(String(chatRow.payload)),chatFields);
    const chatBinding=JSON.parse(String(chatRow.binding));
    assert.equal(chatBinding.originSessionId,p.sessionId);
    assert.equal(chatBinding.operationId,nativeChat.invocation?.idempotencyKey);
    assert.equal(chatBinding.selection.occurrence,String(published.occurrence));
    const acrossSessions=await surface(request,ids.route);assert.ok(acrossSessions);
    const historyView=(await json(request,extensionSurfaceEndpoint(acrossSessions))).projection;
    assert.equal(historyView.groupBy,'practicedDate');
    assert.deepEqual(historyView.rows.map((row:{fields:unknown})=>row.fields),[chatFields,savedFields]);
    assert.deepEqual(historyView.summary,[{label:'Distinct dates',value:'2'},
      {label:'Next experiment',value:chatFields.nextExperiment}]);
    await command(request,'disable',{extensionId:envelope.extensionId});
    assert.equal(await surface(request,ids.route),undefined);
    await running.close(); running=undefined;
    running=await startStage02Preview(chatOptions);request=await client(running);
    assert.equal(await surface(request,ids.route),undefined);
    await command(request,'reenable',{extensionId:envelope.extensionId});
    const enabled=await surface(request,ids.route);assert.ok(enabled);
    await json(request,extensionSurfaceEndpoint(enabled),actual.body,409);
    await running.stage04!.fence.run(()=>{revoked=true;});
    await json(request,extensionSurfaceEndpoint(enabled),{activation:enabled.activation,command:{actionId:ids.action,
      requestId:randomUUID(),input:savedFields}},409);
    assert.deepEqual(recordRows(directory,envelope.extensionId),records);
    const rollback={candidateId:'fictional-generated-rollback',revision:'1',kind:'rollback'} as const;
    materials.set(rollback.candidateId,{snapshot:{...rollback,base:{release:published.release,occurrence:published.occurrence},
      config:{},grants:[],dataTransition:{kind:'preserve'}},targetRelease:base.releaseVersion});
    evidence.set(rollback.candidateId,digest({target:base.releaseVersion,first:published.release,mode:'preserve-records'}));
    const returnPlan=await running.stage04!.propose(rollback);
    if(chromium)await browserReview(running,'rollback',rollback.candidateId,chromium);
    else await json(request,stage04OwnerReviewEndpoint,{id:returnPlan.id,hash:returnPlan.hash});
    assert.equal((await history(directory))[0]?.reason,'rollback');
    assert.equal((await history(directory))[0]?.releaseVersion,base.releaseVersion);
    assert.equal(await surface(request,ids.route),undefined);
    assert.deepEqual(recordRows(directory,envelope.extensionId),records);
    assert.equal((await json(request,stage04OwnerReviewEndpoint,approval)).status,'historical');
    assert.equal((await history(directory)).length,3);
  }finally{
    await detached?.close();await running?.close();packetFiles?.remove();
    vaultKey.fill(0);previewKey.fill(0);
    rmSync(directory,{recursive:true,force:true});rmSync(previewDirectory,{recursive:true,force:true});
  }
});
