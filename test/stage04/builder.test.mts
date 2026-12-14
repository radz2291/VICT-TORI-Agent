import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash,randomUUID} from 'node:crypto';
import {execFileSync,spawn} from 'node:child_process';
import {rm} from 'node:fs/promises';
import {mkdtempSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {setTimeout as sleep} from 'node:timers/promises';
import {OFFLINE_MODEL_ID,OFFLINE_MODEL_PROVIDER} from '@victframework/mastra';
import {createSqliteAgentControlStores} from '@victframework/store-sqlite';
import {startStage02Preview} from '../../src/host/stage02-preview.ts';
import {briefContract,openBuilder,actionId,extensionId} from '../../extensions/builder/adapter.ts';
import {CandidateStaging,materializeCandidate,runNativeAuthor} from '../../src/stage04/builder/staging.mjs';
import {createDeclarativeExtension} from '../../src/stage04/builder/generated-adapter.ts';
import {names,parseBrief} from '../../src/stage04/builder/author.mjs';
import {canonical} from '../../src/stage04/worker/program.mjs';
import {type SyntheticChatWriteOperator} from '../../src/host/stage04-chat-write.ts';
import {readWindowsWorkerPolicy} from '../../src/stage04/worker/windows-helper/policy.mjs';
const pin=(path:string)=>({path,digest:'sha256:'+createHash('sha256').update(readFileSync(path)).digest('hex')});
const bin=(name:string)=>pin(execFileSync('which',[name],{encoding:'utf8'}).trim());
const workerPolicy = () => process.platform === 'win32' ?
  readWindowsWorkerPolicy(process.env.TORI_STAGE04_WINDOWS_WORKER) : {unshare:bin('unshare'),bwrap:bin('bwrap'),prlimit:bin('prlimit'),node:pin(process.execPath),
  libraries:[...new Set(execFileSync('ldd',[process.execPath],{encoding:'utf8'}).match(/\/lib(?:64)?\/[^\s]+/gu))].map(pin),
  cpuSeconds:3,addressBytes:1073741824,openFiles:64,wallMs:8000,heapMiB:64,messageBytes:262144};
const packageSetDigest=JSON.parse(execFileSync(process.execPath,['scripts/verify-stage02-package-pins.mjs','vendor/stage02/manifest.json','package-lock.json'],{encoding:'utf8'})).packageSetDigest;
const authorPolicy={wallMs:10000,messageBytes:512*1024};
const brief={slug:'film-practice-log',title:'Film Practice Log',description:'Track fictional filmmaking practice and lessons.',
  fields:[{name:'practicedDate',label:'Practice date',codec:'date',required:true,role:'group-date'},
    {name:'practiced',label:'What I practiced',codec:'text',required:true},
    {name:'worked',label:'What worked and why',codec:'text',required:true},
    {name:'nextExperiment',label:'Next experiment',codec:'text',required:true,role:'next-step'},
    {name:'project',label:'Scene or project',codec:'text',required:false},
    {name:'sourceLink',label:'Source link',codec:'https',required:false}]};
const prompt='Build a Film Practice Log. Let me record what I practiced, what worked and why, and my next experiment. Let me log from chat or a form and see my practice days.';
const until=async<T>(read:()=>T|Promise<T>)=>{
  for(let i=0;i<220;i++){const x=await read();if(x)return x;await sleep(40);}
  throw Error('Builder state never arrived');
};
const settings='/api/environment/extensions',workspace='/api/workspace';
const assetsDir=resolve('var/browser-build');
const supported=(route:{providerId:string;modelId:string;routeId:string})=>route.providerId===OFFLINE_MODEL_PROVIDER&&
  route.modelId===OFFLINE_MODEL_ID&&route.routeId==='stage02-generated-preview';

type Preview=Awaited<ReturnType<typeof startStage02Preview>>;
async function apiPort(app:Preview){
  const session=await fetch(app.server.bootstrapUrl,{redirect:'manual'});
  assert.equal(session.status,303);
  const cookie=session.headers.getSetCookie()[0]!.split(';')[0]!;
  const origin=app.server.origin;
  return {cookie,origin,async send(path:string,body?:object,expected=200){
    const response=await fetch(origin+path,{headers:{cookie,origin,'content-type':'application/json'},
      ...(body?{method:'POST',body:JSON.stringify(body)}:{})});
    const found=await response.json();assert.equal(response.status,expected,JSON.stringify(found));return found;
  }};
}
test('Builder contract requires omission outside the provider transport decode',()=>{
  const withNullRoles={...brief,fields:brief.fields.map(field=>({role:null,...field}))};
  assert.deepEqual(briefContract.parse(brief),{ok:true,value:brief});
  assert.equal(briefContract.parse(withNullRoles).ok,false);
  assert.throws(()=>parseBrief(withNullRoles),/BUILDER_BRIEF_INVALID/);
  for(const patch of [{required:null},{name:null},{codec:null},{role:'unregistered-role'},{authority:null}]){
    const badField={...brief.fields[1],...patch};
    assert.equal(briefContract.parse({...brief,fields:[brief.fields[0],badField]}).ok,false);
  }
  assert.equal(briefContract.parse({...brief,action:'extension.install'}).ok,false);
});

test('native Playbook and Scaffold author different real modules for different briefs',async()=>{
  const req={value:brief,candidateId:'a'.repeat(32),base:{release:'fixture',occurrence:1},packageSetDigest};
  const p=await runNativeAuthor(req,authorPolicy);
  const q=await runNativeAuthor({...req,value:{...brief,title:'Workshop Notebook',slug:'workshop',
    fields:[{name:'topic',label:'Topic',codec:'text',required:true}]}},authorPolicy);
  assert.match(p.files['declarations/record.yaml'],/nextExperiment/);
  assert.equal(p.playbook.playbookId,'routed-workspace');
  assert.doesNotMatch(q.files['declarations/record.yaml'],/nextExperiment/);
  assert.notEqual(p.envelope.programDigest,q.envelope.programDigest);
  assert.notEqual(p.envelope.treeDigest,q.envelope.treeDigest);
  await assert.rejects(runNativeAuthor({...req,value:{...brief,grants:['release.select']}},authorPolicy),/BUILDER_AUTHOR_REFUSED/);
});

test('ordinary chat builds and seals an uninstalled extension; its exact detached stock form records under broker scope',
  {timeout:60000,skip:process.platform==='win32'&&!process.env.TORI_STAGE04_WINDOWS_WORKER},async()=>{
  const directory=mkdtempSync(join(tmpdir(),'tori-stage04-builder-'));
  const previewDir=mkdtempSync(join(tmpdir(),'tori-stage04-detached-'));
  let decide:Parameters<SyntheticChatWriteOperator['bind']>[0]|undefined;
  const receipts:any[]=[];
  let app:Preview|undefined,detached:Preview|undefined;
  const initial={directory,assetsDir,vaultKey:new Uint8Array(32).fill(67),
    generatedChatCard:{actionId,fixtureToolInput:{prompt,args:brief}},
    syntheticChatWriteOperator:{bind(next:NonNullable<typeof decide>){decide=next;}}};
  try{
    app=await startStage02Preview({...initial,workspaceExtensions:[openBuilder({workerPolicy:workerPolicy(),authorPolicy,packageSetDigest,
      fixtureRoute:supported,onReceipt:r=>receipts.push(r)})]});
    const api=await apiPort(app);
    async function mutate(cmd:object){return api.send(settings,{...cmd,expectedRevision:(await api.send(settings)).revision});}
    assert.doesNotMatch(JSON.stringify(await api.send(settings)),/film-practice-log/i);
    const plan=await mutate({kind:'prepare',action:'enable',extensionId});
    await mutate({kind:'approve',candidateId:plan.candidate.id});
    const p=(await api.send(workspace)).nativeConversation.projection;
    await api.send(workspace,{action:'native-conversation',actionId:'tori.conversation.send',release:p.release,
      projectionRevision:p.revision,sessionId:p.sessionId,requestId:randomUUID(),text:prompt});
    const control=createSqliteAgentControlStores({path:join(directory,'switch-control.sqlite')});
    let packet;
    try{
      const a=await until(async()=>(await control.approvals.listOpenApprovals())[0]);
      assert.equal(a.capabilityId,actionId);assert.equal(a.effect,'write');assert.equal(receipts.length,0);
      assert.ok(decide);
      const accepted=await decide({approvalId:a.approvalId,invocationId:a.invocationId,turnId:a.turnId,argDigest:a.argDigest,decision:'approved'});
      assert.notEqual(accepted.approverActorId,a.actorId);
      const native=await until(()=>receipts[0]);assert.equal(native.runStatus,'completed');
      const turn=await control.turns.getTurn(a.turnId);
      const invocation=await control.invocations.getInvocation(a.invocationId);assert.ok(invocation);
      const db=new DatabaseSync(join(directory,'workspaces.sqlite'),{readOnly:true});
      let id:unknown;
      try{id=db.prepare('SELECT workspace_id FROM tori_work_session WHERE id=?').get(p.sessionId)?.workspace_id;}finally{db.close();}
      assert.equal(typeof id,'string');
      const principal={workspaceId:id,actorId:a.actorId};
      const candidateId=createHash('sha256').update(canonical([principal,invocation.idempotencyKey])).digest('hex').slice(0,32);
      const store=new CandidateStaging(join(directory,'stage04-staging.sqlite'));
      try{
        packet=store.read(principal,candidateId,'1',()=> 'allow');
        assert.ok(packet,'read back new staged packet from ordinary chat');
        assert.equal(store.read({...principal,workspaceId:'other'},candidateId,'1',()=> 'allow'),null);
        assert.throws(()=>store.read(principal,candidateId,'1',()=> 'stale'),/BUILDER_STAGE_DENIED/);
        assert.equal(packet.brief.title,'Film Practice Log');
        assert.equal(packet.envelope.base.release,turn?.admission?.applicationReleaseVersion);
      }finally{store.close();}
    }finally{control.close();}
    assert.doesNotMatch(JSON.stringify(await api.send(settings)),/film-practice-log/i,'builder cannot select the new package');
    const definition=materializeCandidate(packet,previewDir), n=names(definition.snapshot.manifest.id);
    const records:any[]=[];
    try{
      // Detached preview authorizes a fictional save only in this private, disposable store.
      // It does not add an owner release grant or select the serving Tori release.
      const simulatedPreviewGrant=n.action;
      const extension=createDeclarativeExtension({packet,materialized:definition,workerPolicy:workerPolicy(),
        hasGrant:check=>check.grant===simulatedPreviewGrant,history:{pageSize:1,canRead:b=>b.extensionId===definition.snapshot.manifest.id&&b.resource===n.artifact},onRecord:r=>records.push(r)});
      detached=await startStage02Preview({directory:previewDir,assetsDir,vaultKey:new Uint8Array(32).fill(19),
        workspaceExtensions:[extension]});
      if(process.env.TORI_BUILDER_PROOF_CHROMIUM){
        await new Promise<void>((finished,reject)=>{
          const child=spawn('python',['test/stage04/builder-form.py'],{stdio:['pipe','inherit','inherit']});
          child.once('error',reject); child.once('exit',code=>code===0?finished():reject(Error('Detached Chromium form failed')));
          child.stdin.end(JSON.stringify({origin:detached!.server.origin,bootstrap:detached!.server.bootstrapUrl,id:definition.snapshot.manifest.id,
            chromium:process.env.TORI_BUILDER_PROOF_CHROMIUM,projection:process.env.TORI_BUILDER_PROJECTION_PROOF==='1'}));
        });
      }else{
        const preview=await apiPort(detached);
        const state=await preview.send(settings);
        const review=await preview.send(settings,{kind:'prepare',action:'enable',extensionId:definition.snapshot.manifest.id,expectedRevision:state.revision});
        await preview.send(settings,{kind:'approve',candidateId:review.candidate.id,expectedRevision:(await preview.send(settings)).revision});
        const projection=await preview.send(workspace);
        const surface=projection.extensionSurfaces.find((s:any)=>s.id===n.route);assert.ok(surface);
        const a=surface.activation, path='/api/extensions/surfaces/'+a.extensionId+'/'+n.route+'/'+a.selectionOccurrence+'/'+a.epoch;
        const exposed=await preview.send(path);assert.deepEqual(Object.keys(exposed.nativeForm.plan.actions),[n.action]);
        await preview.send(path,{activation:a,command:{actionId:n.action,requestId:randomUUID(),input:{
          practicedDate:'2026-11-18',practiced:'Held a shot for eight beats.',worked:'Foreground hand stayed legible.',nextExperiment:'Try a one-beat lead.'}}});
      }
      assert.equal(records.length,process.env.TORI_BUILDER_PROJECTION_PROOF==='1'?2:1);
      assert.ok(records[0].runId&&records[0].recordId);
      assert.doesNotMatch(JSON.stringify(await api.send(settings)),/film-practice-log/i);
    }finally{await detached?.close();definition.remove();}
  }finally{await app?.close();await rm(directory,{recursive:true,force:true,maxRetries:8,retryDelay:75});
    await rm(previewDir,{recursive:true,force:true,maxRetries:8,retryDelay:75});}
});
