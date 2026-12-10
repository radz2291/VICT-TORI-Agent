import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import test from 'node:test';
import {authenticatedActorContext,createInMemoryStores,type ActorScope} from '@victframework/runtime';
import {ControlPlaneService,createControlPlaneSandboxSimulator} from '@victframework/control';
import {createSqliteAgentControlStores} from '@victframework/store-sqlite';
import type {Stage02Intent} from '../../src/browser/stage02-port.ts';
import {openStage02Environment,type Stage02Selection} from '../../src/host/stage02-environment.ts';

const actor=(id:string,scopes:ActorScope[])=>authenticatedActorContext({actorId:id,roles:[],status:'active',createdAt:0,scopes},id);
const digest=(value:unknown)=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
test('owner UI lifecycle stages without selection, then upgrades and removes through exact VICT occurrences',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'tori-stage02-owner-environment-'));
  const file=join(dir,'extensions.sqlite'),appId='tori.test.extensions';
  const stores=createSqliteAgentControlStores({path:join(dir,'control.sqlite')});
  const catalog=createInMemoryStores().catalog,now=()=>1000;
  const opSeq=()=>crypto.randomUUID();
  const operator=new ControlPlaneService({catalog,stores,clock:now,simulator:createControlPlaneSandboxSimulator({catalog,stores}),
    ids:{changesetId:opSeq,changesetApprovalId:opSeq,auditId:opSeq,controlRunId:opSeq}});
  const builder=actor('fixture-builder',['changeset.propose','changeset.read']);
  const owner=actor('fixture-owner',['changeset.approve']);
  const installer=actor('fixture-installer',['release.publish','changeset.commit']);
  const readNativeSelection=async()=>{
    const selection=(await stores.control.listReleaseSelections(appId)).at(-1);
    return selection&&{releaseVersion:selection.releaseVersion,occurrence:selection.selectionRevision};
  };
  let mounted:Stage02Selection|undefined;
  let nextVersion='1.0.0';
  const first='tori.daily-brief',second='tori.scheduled-job-check';
  const pause=new Set<string>(),runs:string[]=[];
  const setup=()=>openStage02Environment({
    file,appId,operator,builder,owner,installer,now,approvalValidityMs:90000,readNativeSelection,
    readPublishedRelease:id=>stores.control.getRelease(id),
    catalog:[{id:first,version:'1.0.0',title:'Daily Brief',description:'Brief',scheduleLabel:'08:30 MYT',access:['Approved activity']},
      ...(nextVersion==='1.0.0'?[]:[{id:first,version:nextVersion,title:'Daily Brief',description:'Brief',scheduleLabel:'08:30 MYT',access:['Approved activity']}]),
      {id:second,version:'1.0.0',title:'Scheduled Job Check',description:'Check',scheduleLabel:'08:35 MYT',access:['Job statuses']}],
    async prepare(packages){
      const pin=digest(packages);
      return {lockDigest:'sha256:'+pin,release:{applicationId:appId,applicationVersion:'v1_'+pin,releaseVersion:'r1_'+pin,
        activationBinding:'assembly_'+pin,rendererIdentity:'renderer@1',componentRegistryIdentity:'registry@1',dataAdapterIdentity:'data@1'}};
    },
    async mount(selection){mounted=selection;},
    async project(selection){return {mounted:selection.occurrence===mounted?.occurrence,paused:[...pause]};},
    async changeSchedule(_selection,id,paused){if(paused)pause.add(id);else pause.delete(id);},
    async run(_selection,id){runs.push(id);},
  });
  let extension=setup();
  t.after(()=>{extension.close();stores.close();rmSync(dir,{recursive:true,force:true});});
  const state=()=>extension.read();
  const invoke=async(intent:Omit<Extract<Stage02Intent,{kind:'prepare'}>,'expectedRevision'>|
    Omit<Extract<Stage02Intent,{kind:'approve'|'withdraw'}>,'expectedRevision'>|
    Omit<Extract<Stage02Intent,{kind:'pause'|'resume'|'run'}>,'expectedRevision'>)=>
    extension.command({...intent,expectedRevision:(await state()).revision} as Stage02Intent);
  assert.equal((await state()).entries[0]?.state,'available');
  await assert.rejects(invoke({kind:'run',extensionId:first}),{code:'DENIED'});
  const staged=await invoke({kind:'prepare',extensionId:first,action:'enable'});
  assert.ok(staged.candidate);
  assert.equal(await readNativeSelection(),undefined);
  await assert.rejects(extension.command({kind:'approve',candidateId:staged.candidate.id,expectedRevision:0}),{code:'STALE'});
  const active=await invoke({kind:'approve',candidateId:staged.candidate.id});
  assert.equal(active.entries[0]?.state,'enabled');
  assert.equal((await readNativeSelection())?.occurrence,1);
  await invoke({kind:'pause',extensionId:first});
  assert.equal((await state()).entries[0]?.state,'paused');
  await invoke({kind:'run',extensionId:first});
  assert.deepEqual(runs,[first]);
  extension.recordActivity({id:'one',title:'Daily Brief',at:new Date(0).toISOString(),status:'completed',detail:'Generated'});
  extension.recordActivity({id:'one',title:'Duplicate',at:new Date(0).toISOString(),status:'failed'});
  const check=await invoke({kind:'prepare',extensionId:second,action:'enable'});
  await invoke({kind:'approve',candidateId:check.candidate!.id});
  assert.equal((await state()).entries[1]?.state,'enabled');
  extension.close();
  mounted=undefined;
  nextVersion='1.1.0';
  extension=setup();
  assert.equal((await state()).entries[0]?.state,'unavailable');
  await extension.bootstrap();
  assert.equal((await state()).entries[0]?.state,'paused');
  assert.equal((await state()).entries[0]?.upgradeVersion,'1.1.0');
  const update=await invoke({kind:'prepare',extensionId:first,action:'upgrade'});
  assert.equal(update.entries[0]?.version,'1.0.0');
  assert.equal(update.candidate?.version,'1.1.0');
  await invoke({kind:'approve',candidateId:update.candidate!.id});
  assert.equal((await state()).entries[0]?.version,'1.1.0');
  const remove=await invoke({kind:'prepare',extensionId:first,action:'remove'});
  await invoke({kind:'approve',candidateId:remove.candidate!.id});
  assert.equal((await state()).entries[0]?.state,'available');
  assert.equal((await state()).entries[1]?.state,'enabled');
  assert.deepEqual((await state()).activity.map(x=>[x.title,x.status]),[['Daily Brief','completed']]);
  assert.equal((await readNativeSelection())?.occurrence,4);
  await assert.rejects(invoke({kind:'run',extensionId:first}),{code:'DENIED'});
});
