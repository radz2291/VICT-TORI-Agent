import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import test,{type TestContext} from 'node:test';
import {authenticatedActorContext,createInMemoryStores,type ActorScope} from '@victframework/runtime';
import {ControlPlaneService,createControlPlaneSandboxSimulator} from '@victframework/control';
import {createSqliteAgentControlStores} from '@victframework/store-sqlite';
import {createStage04MutationFence,openStage04Operator,type Candidate,type Reference} from '../../src/stage04/operator/index.ts';
import {bindStage04OwnerReview,stage04OwnerReviewEndpoint} from '../../src/stage04/operator/owner-port.ts';
import {startLocalWorkspaceServer} from '../../src/host/local-http.ts';

const actor=(id:string,scopes:ActorScope[])=>authenticatedActorContext({actorId:id,roles:[],status:'active',createdAt:0,scopes},id);
const appId='tori.stage04.operator-proof';
const release=(label:string)=>({
  applicationId:appId,applicationVersion:'app-'+label,releaseVersion:'release-'+label,activationBinding:'composed-'+label,
  rendererIdentity:'renderer@1',componentRegistryIdentity:'registry@1',dataAdapterIdentity:'sqlite@1',
});
const builder=actor('fixture-builder',['changeset.propose','changeset.read']);
const owner=actor('fixture-owner',['changeset.approve']);
const installer=actor('fixture-installer',['release.publish','release.select','changeset.commit']);
const builderElevated=actor('fixture-builder',['changeset.approve']);
const wrongOwner=actor('fixture-outside-owner',['changeset.approve']);
async function fixture(t:TestContext){
  const dir=mkdtempSync(join(tmpdir(),'tori-stage04-operator-')), path=join(dir,'control.sqlite');
  let stores=createSqliteAgentControlStores({path});
  t.after(()=>{stores.close();rmSync(dir,{recursive:true,force:true});});
  const {catalog}=createInMemoryStores();
  const fence=createStage04MutationFence();
  let now=1_000,sequence=0,evidence='sha256:'+'a'.repeat(64),grants=1,failMount=false;
  const mounts:Array<[string,number]>=[];
  const id=(kind:string)=>'fixture-'+kind+'-'+ ++sequence;
  const records=new Map<string,Candidate>();
  const author=(op:Reference,next:ReturnType<typeof release>,base:ReturnType<typeof release>,occurrence:number)=>{
    records.set(op.candidateId,{release:next,snapshot:{...op,base:{release:base.releaseVersion,occurrence},
      treeDigest:'sha256:'+'b'.repeat(64),dataTransition:{kind:'additive',recordType:'fictional'}}});
  };
  const setup=()=>{
    const native=new ControlPlaneService({catalog,stores,clock:()=>now,simulator:createControlPlaneSandboxSimulator({catalog,stores}),
      ids:{changesetId:()=>id('change'),changesetApprovalId:()=>id('approval'),auditId:()=>id('audit'),controlRunId:()=>id('run')}});
    const stage=openStage04Operator({appId,native,store:stores.control,builder,installer,fence,now:()=>now,approvalValidityMs:100,
      isOwner:a=>a.actorId===owner.actorId,readCandidate:async ref=>records.get(ref.candidateId),
      readEvidence:async()=>evidence,readAuthority:async()=>grants>0?{grants}:undefined,
      async mount(candidate,occ){mounts.push([candidate.releaseVersion,occ]);if(failMount)throw Error('isolated failure');}});
    return {stage,native};
  };
  const a=release('a'),b=release('b'),c=release('c');
  const first=setup();
  await first.native.publishRelease(installer,a);
  await first.native.selectRelease(installer,{applicationId:appId,releaseVersion:a.releaseVersion});
  return {first,a,b,c,author,fence,mounts,
    ref:(id:string,kind:Reference['kind']='install'):Reference=>({candidateId:id,revision:'1',kind}),
    count:async()=>(await stores.control.listReleaseSelections(appId)).length,
    history:()=>stores.control.listReleaseSelections(appId),setTime:(time:number)=>{now=time;},
    setEvidence:()=>{evidence='sha256:'+'c'.repeat(64);},
    setGrant:(value:number)=>{grants=value;},failMount:(value:boolean)=>{failMount=value;},
    reopen(){stores.close();stores=createSqliteAgentControlStores({path});return setup();}};
}

test('native simulation and validation bind exact approval; race, restore and rollback use native occurrences',async t=>{
  const f=await fixture(t), {first,a,b,c}=f;
  const xb=f.ref('candidate-b'),xc=f.ref('candidate-c'),back=f.ref('candidate-back','rollback');
  f.author(xb,b,a,1);f.author(xc,c,a,1);
  const [br,cr]=await Promise.all([first.stage.prepare(xb),first.stage.prepare(xc)]);
  assert.notEqual(br.review.validation,br.review.simulation);
  await assert.rejects(first.stage.approve(builderElevated,br.review),/OWNER_REQUIRED/);
  await assert.rejects(first.stage.approve(wrongOwner,br.review),/OWNER_REQUIRED/);
  await assert.rejects(first.stage.approve(owner,{...br.review,simulation:br.review.validation}),/CHANGED_REVIEW/);
  assert.equal(await f.count(),1);
  const race=await Promise.allSettled([first.stage.approve(owner,br.review),first.stage.approve(owner,cr.review)]);
  assert.equal(race[0].status,'fulfilled');assert.equal(race[1].status,'rejected');
  if(race[0].status!=='fulfilled')throw Error('race');
  const installed=race[0].value;
  assert.equal(installed.status,'ready');assert.equal(installed.occurrence,2);
  assert.equal((await f.history()).find(row=>row.selectionRevision===2)?.operationId,installed.opId);
  assert.deepEqual(await f.reopen().stage.approve(owner,br.review),installed);
  assert.equal(await f.count(),2);
  f.author(back,a,b,2);
  const reopen=f.reopen().stage;
  const rr=await reopen.prepare(back);
  assert.equal((await reopen.approve(owner,rr.review)).occurrence,3);
  assert.equal((await f.history()).find(row=>row.selectionRevision===3)?.reason,'rollback');
  const mountsBefore=f.mounts.length;
  assert.equal((await reopen.approve(owner,br.review)).status,'historical');
  assert.equal(f.mounts.length,mountsBefore);
  await assert.rejects(reopen.approve(owner,cr.review),/STALE/);
  assert.equal(await f.count(),3);
});

test('changed bytes, authority, evidence, expiry and ordered revocation make old reviews unusable',async t=>{
  const f=await fixture(t), {first,a,b}=f;
  const ref=f.ref('candidate');
  f.author(ref,b,a,1);
  const item=await first.stage.prepare(ref);
  f.author(ref,{...b,activationBinding:'different'},a,1);
  await assert.rejects(first.stage.approve(owner,item.review),/CHANGED_REVIEW/);
  f.author(ref,b,a,1);
  await f.fence.run(()=>f.setGrant(2));
  await assert.rejects(first.stage.approve(owner,item.review),/CHANGED_REVIEW/);
  f.setGrant(1);f.setEvidence();
  await assert.rejects(first.stage.approve(owner,item.review),/CHANGED_REVIEW/);
  f.setTime(1_013);
  const changed=await first.stage.prepare(ref);
  assert.notEqual(changed.review.hash,item.review.hash);
  assert.equal(await f.count(),1);
  await Promise.all([f.fence.run(()=>f.setGrant(0)),assert.rejects(first.stage.approve(owner,changed.review),/AUTHORITY_OR_EVIDENCE/)]);
  f.setGrant(1);f.setTime(1_113);
  await assert.rejects(first.stage.approve(owner,changed.review),/CHANGED_REVIEW/);
  assert.equal(await f.count(),1);
});

test('committed selection survives mount failure; replay never inserts twice',async t=>{
  const f=await fixture(t), {first,a,b}=f;
  const ref=f.ref('candidate');
  f.author(ref,b,a,1);
  const item=await first.stage.prepare(ref);
  f.failMount(true);
  const selected=await first.stage.approve(owner,item.review);
  assert.equal(selected.status,'selected-unavailable');
  assert.equal(await f.count(),2);
  f.failMount(false);
  const restored=await f.reopen().stage.approve(owner,item.review);
  assert.equal(restored.status,'ready');
  assert.equal(restored.opId,selected.opId);
  assert.equal(await f.count(),2);
});

test('actual local Tori owner transport denies forged/no-cookie requests and selects once',async t=>{
  const f=await fixture(t), {first,a,b}=f;
  const ref=f.ref('candidate');
  f.author(ref,b,a,1);
  const {review}=await first.stage.prepare(ref);
  const view={id:review.id,hash:review.hash,candidateId:ref.candidateId,revision:ref.revision,kind:ref.kind,
    candidateDigest:review.digest,release:a.releaseVersion,occurrence:1,targetRelease:b.releaseVersion,
    expiresAt:review.expiresAt,grantedCapabilities:['fixture.capability'],configDiff:{},dataTransition:{kind:'additive'}};
  let authorizeOwner=true;
  const stage04OwnerReview=bindStage04OwnerReview({operator:first.stage,owner:async()=>authorizeOwner?owner:undefined,
    reviewed:async id=>!id||id===review.id?{view,review}:undefined});
  const root=mkdtempSync(join(tmpdir(),'tori-stage04-operator-http-'));
  const workspace={revision:1,sessions:[],agents:[],sessionId:null,agentId:null,messages:[],run:null};
  const host=await startLocalWorkspaceServer({assetsDir:root,stage04OwnerReview,createWorkspacePort:()=>({
    async read(){return workspace;},subscribe(){return ()=>{};},async selectSession(){},
    async selectAgent(){},async send(){},async stop(){},
  })});
  t.after(async()=>{await host.close();rmSync(root,{recursive:true,force:true});});
  const endpoint=host.origin+stage04OwnerReviewEndpoint;
  assert.equal((await fetch(endpoint)).status,401);
  const boot=await fetch(host.bootstrapUrl,{redirect:'manual'});
  assert.equal(boot.status,303);
  const cookie=boot.headers.get('set-cookie')!.split(';')[0]!;
  assert.deepEqual(await (await fetch(endpoint,{headers:{Cookie:cookie}})).json(),{review:view});
  const apply=(body:unknown,origin=host.origin)=>fetch(endpoint,{method:'POST',headers:{
    Cookie:cookie,Origin:origin,'Content-Type':'application/json'},body:JSON.stringify(body)});
  const approval={id:review.id,hash:review.hash};
  assert.equal((await apply({...approval,actorId:owner.actorId})).status,400);
  assert.equal((await apply(approval,'https://example.invalid')).status,403);
  assert.equal((await apply({...approval,hash:'sha256:altered'})).status,409);
  authorizeOwner=false;
  assert.equal((await apply(approval)).status,403);
  assert.equal(await f.count(),1);
  authorizeOwner=true;
  const response=await apply(approval);
  assert.equal(response.status,200);
  const payload=await response.json() as {opId:string;occurrence:number};
  assert.equal(payload.occurrence,2);
  assert.equal((await f.history()).find(row=>row.selectionRevision===2)?.operationId,payload.opId);
  assert.deepEqual(await (await apply(approval)).json(),payload);
  assert.equal(await f.count(),2);
});
