import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,readFileSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {randomUUID,createHash} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {startLocalWorkspaceServer} from './old/src/host/local-http.ts';
import {stage02Endpoint} from './old/src/browser/stage02-port.ts';
import {qualificationPath,bindQualification} from './old/src/host/private-approve-only-qualification.ts';
import {ControlPlaneService,resolveActorContext} from './old/node_modules/@victframework/control/dist/control-plane.js';
import {createSqliteAgentControlStores} from './old/node_modules/@victframework/store-sqlite/dist/agent-control-adapter.js';
import {inTransaction} from './old/node_modules/@victframework/store-sqlite/dist/driver.js';
import {PURPOSE_SCHEMA,insertBoundDraft,writeReviewedOnly} from './purpose-fixture.ts';

const hash=x=>createHash('sha256').update(x).digest('hex');
const bytes=readFileSync(new URL('./install-evidence/target-manifest.json',import.meta.url));
const appBytes=readFileSync(new URL('./install-evidence/app-build-receipt.json',import.meta.url));
assert.equal(hash(bytes),'952fda91006118a07e1f247f231456ae2d56c0ccec46a0be47e7960d17c32e5b');
assert.equal(hash(appBytes),'add31b5494024a178d609bc48861acc02e7f56cbd4b29419cffb6a645b3bc06b');
const sealed=JSON.parse(bytes), assembled=JSON.parse(appBytes);
assert.equal(sealed.appCommit,'61768fcb49afe139b66965b5b2a5948a5ce38960');
assert.equal(assembled.packageVerification.frameworkBuildCommit,'d50b737445154d596bd32263366839df4e14cbf8');
assert.equal(sealed.extension.version,'1.0.2');
assert.equal(hash(JSON.stringify(sealed.nativeManifest)),'a251bc1b18d6219e2559c0328dd4b46246032d89c1a5f206173e6c586aaa896b');
assert.equal(sealed.writeOrApproval,false);
assert.equal(sealed.selection,false);
const app=sealed.nativeManifest.applicationId, old=sealed.migrationBase.expected.release;
const next=sealed.target.releaseVersion;
const binding='sha256:'+hash(JSON.stringify([hash(bytes),hash(appBytes),sealed.frameworkReceiptSha256,
  sealed.target.nativeManifestSha256,sealed.extension.packageDigest]));
const t=1730000000000, ids={changesetId:randomUUID,changesetApprovalId:randomUUID,auditId:randomUUID,controlRunId:randomUUID};
const simulate={simulatorId:'fixture-pure',async simulate({operationIdentities}){
  return {outcome:'passed',operations:operationIdentities.map((operationDigest,operationIndex)=>({operationDigest,operationIndex,outcome:'applied'}))};
}};
const base={app,oldRelease:old,occurrence:sealed.migrationBase.expected.occurrence};
const nativeBase={kind:'release',subjectId:app,expectedVersion:old,expectedSelectionRevision:base.occurrence};
const post=(s,body,cookie,origin=s.origin,path=qualificationPath)=>fetch(s.origin+path,{
  method:'POST',headers:{'Content-Type':'application/json',...(origin?{Origin:origin}:{}),...(cookie?{Cookie:cookie}:{})},body:JSON.stringify(body),
});
async function cookieFrom(s,url=s.bootstrapUrl){
  const r=await fetch(url,{redirect:'manual'});
  assert.equal(r.status,303);
  assert.match(r.headers.get('set-cookie'),/HttpOnly; SameSite=Strict/);
  return r.headers.get('set-cookie').split(';')[0];
}
test('stock disabled and spoofed qualification remain unmounted on exact old HTTP source',async()=>{
 for(const privateQualification of [undefined,{approveOnly:()=>assert.fail('unbranded callback')}]) {
   const s=await startLocalWorkspaceServer({assetsDir:import.meta.dirname,createWorkspacePort:()=>({}),privateQualification});
   try{
     const data={reviewId:'review-first',digest:'v1_'+'a'.repeat(64)};
     assert.equal((await post(s,data)).status,401);
     assert.equal((await post(s,data,await cookieFrom(s))).status,404);
   }finally{await s.close();}
 }
});

test('declared private old owner session writes only native reviewed vote, not legacy approval/activation',async()=>{
 const d=mkdtempSync(join(tmpdir(),'tori-recreated-old-owner-')), db=new DatabaseSync(join(d,'fixture.sqlite'));
 db.exec('PRAGMA foreign_keys=ON;');
 const stores=createSqliteAgentControlStores({database:db});
 const opts={stores,catalog:{},clock:()=>t,ids,simulator:simulate};
 const native=new ControlPlaneService(opts);
 let s,workspace,legacy=0,writes=0;
 try{
   db.exec(PURPOSE_SCHEMA);
   await stores.actors.upsert({actorId:'fixture-owner',roles:['approver'],status:'active',createdAt:0});
   await stores.actors.upsert({actorId:'fixture-installer',roles:['administrator'],status:'active',createdAt:0});
   const owner=await resolveActorContext(stores.actors,'fixture-owner'), installer=await resolveActorContext(stores.actors,'fixture-installer');
   for(const releaseVersion of [old,next,'fictional-other']) await native.publishRelease(installer,{
     releaseVersion,applicationId:app,applicationVersion:sealed.target.applicationVersion,activationBinding:sealed.target.activationBinding,
     rendererIdentity:'fictional-renderer',componentRegistryIdentity:'fictional-registry',dataAdapterIdentity:'fictional-adapter',
   });
   await native.selectRelease(installer,{applicationId:app,releaseVersion:old});
   const selections=()=>stores.control.listReleaseSelections(app);
   const prior=await selections(), reviews=new Map();
   async function prepare(id,generation){
     const changesetId='native-'+id;
     const privileged=new ControlPlaneService({...opts,stores:{...stores,control:{...stores.control,async saveChangeSet(draft){
       const a={id,changeId:changesetId,generation,owner:owner.actorId,contentHash:draft.contentHash,
         expires:draft.expiresAt,base,target:{release:next,digest:binding,destination:'sha256:'+'e'.repeat(64)}};
       const reviewHash=inTransaction(db,()=>insertBoundDraft(db,a,draft));
       reviews.set(id,Object.freeze({id,generation,contentHash:draft.contentHash,reviewHash,decision:'approved'}));
     }}}});
     await privileged.propose(installer,{changesetId,base:nativeBase,operations:[{kind:'select-release',applicationId:app,releaseVersion:next}],
       rationale:'Fictional prepared content '+binding,riskClass:'low',requiredApproverCount:1,expiresAt:t+5000});
     for(const kind of ['validation','simulation']){
       const run=await native.executeChangeSetCheck(installer,{changesetId,kind});
       assert.equal(run.outcome,'passed');
       await (kind==='validation'?native.attachValidationEvidence(installer,{changesetId,runId:run.runId}):
         native.attachSimulationEvidence(installer,{changesetId,runId:run.runId}));
     }
     return {reviewId:id,digest:reviews.get(id).reviewHash};
   }
   const one=await prepare('review-first',1),audit=await prepare('review-audit',2),stale=await prepare('review-aba',3);
   s=await startLocalWorkspaceServer({assetsDir:import.meta.dirname,
     createWorkspacePort(){const p={};if(!workspace)workspace=p;return p;},
     stage02:{read:async()=>({fixture:true}),async command(intent){legacy++; await native.decide(owner,{changesetId:intent.candidateId,decision:'approved'});}},
     privateQualification:bindQualification(async (req,stillOwner)=>{
       if(!workspace||!stillOwner(workspace))throw Error('wrong owner session');
       const v=reviews.get(req.reviewId);
       if(!v||req.digest!==v.reviewHash)throw Error('digest mismatch');
       writes++;
       inTransaction(db,()=>writeReviewedOnly(db,v,owner,()=>stillOwner(workspace)?owner:undefined,()=>t));
     }),
   });
   const votes=id=>db.prepare('SELECT COUNT(*) n FROM reviewed_decision_fixture WHERE id=?').get(id).n;
   assert.equal((await post(s,one)).status,401);
   const ownerCookie=await cookieFrom(s), otherCookie=await cookieFrom(s,s.issueBootstrapUrl());
   assert.equal((await fetch(s.bootstrapUrl,{redirect:'manual'})).status,401);
   assert.equal((await post(s,one,otherCookie)).status,409);
   assert.equal((await post(s,one,ownerCookie,null)).status,403);
   assert.equal((await post(s,one,ownerCookie,'https://invalid.example')).status,403);
   assert.equal((await post(s,{...one,module:'refused'},ownerCookie)).status,400);
   assert.equal((await post(s,{...one,digest:'v1_'+'a'.repeat(64)},ownerCookie)).status,409);
   assert.equal(writes,0);
   const ok=await post(s,one,ownerCookie);
   assert.equal(ok.status,200);
   assert.deepEqual(await ok.json(),{status:'approved-not-installed'});
   const id='native-'+one.reviewId;
   assert.equal(votes(one.reviewId),1);
   assert.equal((await stores.control.getChangeSet(id)).status,'draft');
   assert.deepEqual(await stores.control.listChangeSetApprovals(id),[]);
   assert.equal((await post(s,one,ownerCookie)).status,409);
   assert.equal((await post(s,{kind:'approve',candidateId:id,expectedRevision:0},ownerCookie,s.origin,stage02Endpoint)).status,503);
   assert.equal(legacy,1);
   await assert.rejects(native.commit(installer,{changesetId:id}));
   assert.deepEqual(await selections(),prior);
   db.exec('CREATE TRIGGER deny_audit BEFORE INSERT ON reviewed_audit_fixture BEGIN SELECT RAISE(IGNORE); END;');
   assert.equal((await post(s,audit,ownerCookie)).status,409);
   assert.equal(votes(audit.reviewId),0);
   db.exec('DROP TRIGGER deny_audit;');
   await native.selectRelease(installer,{applicationId:app,releaseVersion:'fictional-other'});
   await native.selectRelease(installer,{applicationId:app,releaseVersion:old});
   const after=await selections();
   assert.equal(after.at(-1).selectionRevision,3);
   assert.equal((await post(s,stale,ownerCookie)).status,409);
   assert.equal(votes(stale.reviewId),0);
   assert.deepEqual(await selections(),after);
   assert.ok(after.every(r=>r.releaseVersion!==next));
 }finally{if(s)await s.close();db.close();rmSync(d,{recursive:true,force:true});}
});
