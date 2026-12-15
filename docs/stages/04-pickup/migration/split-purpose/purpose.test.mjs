import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {tmpdir} from 'node:os';
import {randomUUID} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {insertBoundDraft,PURPOSE_SCHEMA,reviewIdentity,writeReviewedOnly} from './purpose-fixture.ts';

const donor=resolve(process.env.VICT_RETAINED_DONOR??'../r03-profile-linux-f062');
const load=(p)=>import(pathToFileURL(join(donor,p)).href);
const {ControlPlaneService,resolveActorContext}=await load('packages/control/dist/control-plane.js');
const {createSqliteAgentControlStores}=await load('packages/store-sqlite/dist/agent-control-adapter.js');
const {inTransaction}=await load('packages/store-sqlite/dist/driver.js');
const clock=1730000000000, app='tori.fixture.review';
const ids={changesetId:randomUUID,changesetApprovalId:randomUUID,auditId:randomUUID,controlRunId:randomUUID};
const target=Object.freeze({release:'rel-fictional-prepared',digest:'sha256:a251bc1b18d6219e2559c0328dd4b46246032d89c1a5f206173e6c586aaa896b',destination:'sha256:'+'d'.repeat(64)});
const nativeBase={kind:'release',subjectId:app,expectedVersion:'rel-fictional-old',expectedSelectionRevision:1};
const base=Object.freeze({app,oldRelease:nativeBase.expectedVersion,occurrence:1});
const op=Object.freeze({kind:'select-release',applicationId:app,releaseVersion:target.release});

function fixture(body) {
 return async()=>{
   const dir=mkdtempSync(join(tmpdir(),'tori-purpose-recreated-')),path=join(dir,'fictional.sqlite');
   const db=new DatabaseSync(path), peer=new DatabaseSync(path);
   db.exec('PRAGMA foreign_keys=ON'); peer.exec('PRAGMA foreign_keys=ON');
   const stores=createSqliteAgentControlStores({database:db});
   // Simulation is pure fixture-only, but validation/simulation runs and attached evidence use real native APIs.
   const simulator={simulatorId:'fixture-only', async simulate({operationIdentities}) {
     return {outcome:'passed',operations:operationIdentities.map((operationDigest,operationIndex)=>({operationDigest,operationIndex,outcome:'applied'}))};
   }};
   const options={catalog:{},ids,clock:()=>clock,simulator};
   const stock=new ControlPlaneService({...options,stores});
   try {
     db.exec(PURPOSE_SCHEMA);
     for(const [actorId,role,status='active'] of [['fictional-owner','approver'],['other-approver','approver'],
       ['fixture-viewer','viewer'],['fixture-installer','administrator'],['disabled-owner','approver','disabled']])
       await stores.actors.upsert({actorId,roles:[role],status,createdAt:0});
     const [owner,other,viewer,installer]=await Promise.all(['fictional-owner','other-approver','fixture-viewer','fixture-installer']
       .map(id=>resolveActorContext(stores.actors,id)));
     for(const releaseVersion of ['rel-fictional-old',target.release,'rel-stock-changed']) await stock.publishRelease(installer,{
       releaseVersion,applicationId:app,applicationVersion:'app-v1',rendererIdentity:'renderer@1',componentRegistryIdentity:'registry@1',
       dataAdapterIdentity:'data@1',activationBinding:'activation-v1',
     });
     await stock.selectRelease(installer,{applicationId:app,releaseVersion:'rel-fictional-old'});
     const selections=()=>stores.control.listReleaseSelections(app);
     const prior=await selections();
     const proposal=id=>({changesetId:id,base:nativeBase,operations:[op],rationale:'Fictional reviewed target',
       riskClass:'low',requiredApproverCount:1,expiresAt:clock+5000});
     async function stage(id,generation=1,checks=['validation','simulation']){
       let issued;
       const source=new ControlPlaneService({...options,stores:{...stores,control:{...stores.control,
         async saveChangeSet(draft) {
           const a={id,changeId:draft.changesetId,generation,owner:owner.actorId,contentHash:draft.contentHash,expires:draft.expiresAt,base,target};
           const reviewHash=inTransaction(db,()=>insertBoundDraft(db,a,draft));
           issued={a,q:{id,generation,contentHash:draft.contentHash,reviewHash,decision:'approved'}};
         },
       }}});
       await source.propose(installer,proposal(id));
       for(const kind of checks) {
         const r=await stock.executeChangeSetCheck(installer,{changesetId:id,kind});
         assert.equal(r.outcome,'passed');
         await (kind==='validation'?stock.attachValidationEvidence(installer,{changesetId:id,runId:r.runId}):
           stock.attachSimulationEvidence(installer,{changesetId:id,runId:r.runId}));
       }
       return issued;
     }
     const vote=(q,actor=owner,access=()=>actor,t=clock)=>inTransaction(peer,()=>writeReviewedOnly(peer,q,actor,access,()=>t));
     const counts=id=>['reviewed_decision_fixture','reviewed_audit_fixture'].map(tab=>db.prepare('SELECT COUNT(*) n FROM '+tab+' WHERE id=?').get(id).n);
     await body({db,peer,stores,stock,owner,other,viewer,installer,prior,selections,proposal,stage,vote,counts});
   } finally {peer.close();db.close();rmSync(dir,{recursive:true,force:true});}
 };
}
test('real stock decide, commit, revise and raw status promotion cannot admit or install a reviewed attempt',fixture(async f=>{
 const {a,q}=await f.stage('review-a');
 assert.notEqual(reviewIdentity({...a,target:{...a.target,digest:'sha256:'+'a'.repeat(64)}}),q.reviewHash);
 assert.notEqual(reviewIdentity({...a,target:{...a.target,destination:'sha256:'+'e'.repeat(64)}}),q.reviewHash);
 assert.throws(()=>f.vote({...q,reviewHash:reviewIdentity({...a,target:{...a.target,digest:'sha256:'+'a'.repeat(64)}})}),/BOUND_ATTEMPT/);
 await assert.rejects(f.stock.decide(f.owner,{changesetId:q.id,decision:'approved'}));
 await assert.rejects(f.stock.revise(f.installer,{changesetId:q.id,operations:[op],rationale:'changed',
   riskClass:'medium',requiredApproverCount:1,expiresAt:clock+5000}));
 assert.throws(()=>f.db.prepare("UPDATE vict_changeset SET status='approved' WHERE changeset_id=?").run(q.id));
 assert.deepEqual(f.counts(q.id),[0,0]);
 assert.deepEqual(f.vote(q),{attemptId:q.id,generation:1,decision:'approved'});
 assert.deepEqual(f.counts(q.id),[1,1]);
 assert.equal((await f.stores.control.getChangeSet(q.id)).status,'draft');
 assert.deepEqual(await f.stores.control.listChangeSetApprovals(q.id),[]);
 assert.throws(()=>f.db.prepare('UPDATE vict_changeset SET validation_json=NULL WHERE changeset_id=?').run(q.id));
 await assert.rejects(f.stock.commit(f.installer,{changesetId:q.id}));
 await assert.rejects(f.stock.decide(f.other,{changesetId:q.id,decision:'approved'}));
 await f.stock.propose(f.installer,f.proposal('ordinary-comparison'));
 assert.equal((await f.stock.decide(f.owner,{changesetId:'ordinary-comparison',decision:'approved'})).record.status,'approved');
 assert.deepEqual(await f.selections(),f.prior);
}));
test('wrong owner/role/session, stale native hash/generation, absent simulation, expiry, and ABA cannot issue',fixture(async f=>{
 const {q}=await f.stage('review-b',2);
 assert.throws(()=>f.vote(q,f.other),/BOUND_ATTEMPT/);
 assert.throws(()=>f.vote(q,f.viewer),/OWNER/);
 assert.throws(()=>f.vote(q,f.owner,()=>undefined),/OWNER/);
 await assert.rejects(resolveActorContext(f.stores.actors,'disabled-owner'));
 assert.throws(()=>f.vote({...q,generation:1}),/BOUND_ATTEMPT/);
 assert.throws(()=>f.vote({...q,contentHash:'v1_'+'a'.repeat(64)}),/BOUND_ATTEMPT/);
 assert.throws(()=>f.vote(q,f.owner,()=>f.owner,clock+5000),/STALE_OR_EXPIRED/);
 const unchecked=await f.stage('missing-simulation',1,['validation']);
 assert.throws(()=>f.vote(unchecked.q),/EVIDENCE/);
 await f.stock.selectRelease(f.installer,{applicationId:app,releaseVersion:'rel-stock-changed'});
 await f.stock.selectRelease(f.installer,{applicationId:app,releaseVersion:'rel-fictional-old'});
 const after=await f.selections();
 assert.equal(after.at(-1).selectionRevision,3);
 assert.throws(()=>f.vote(q),/STALE_OR_EXPIRED/);
 assert.deepEqual(f.counts(q.id),[0,0]);
 assert.deepEqual(f.counts(unchecked.q.id),[0,0]);
 assert.deepEqual(await f.selections(),after);
}));
test('audit insertion fault rolls back vote; new decline terminal; lost response cannot be retried',fixture(async f=>{
 const r=await f.stage('review-with-audit-fault');
 f.db.exec("CREATE TRIGGER break_audit BEFORE INSERT ON reviewed_audit_fixture BEGIN SELECT RAISE(IGNORE); END;");
 assert.throws(()=>f.vote(r.q),/AUDIT/);
 assert.deepEqual(f.counts(r.q.id),[0,0]);
 f.db.exec('DROP TRIGGER break_audit;');
 const d=await f.stage('new-decision',2);
 assert.equal(f.vote({...d.q,decision:'declined'}).decision,'declined');
 assert.throws(()=>f.vote(d.q),/ALREADY_DECIDED/);
 const lost=await f.stage('lost-after-commit',3);
 assert.throws(()=>{f.vote(lost.q);throw Error('fictional lost reply');},/lost reply/);
 assert.deepEqual(f.counts(lost.q.id),[1,1]);
 assert.throws(()=>f.vote(lost.q),/ALREADY_DECIDED/);
 await assert.rejects(f.stock.commit(f.installer,{changesetId:lost.q.id}));
 assert.deepEqual(await f.selections(),f.prior);
}));

test('another native writer blocks decision; no isolated receipt and no current-selection change',fixture(async f=>{
  const {q}=await f.stage('held-lock');
  f.peer.exec('PRAGMA busy_timeout=0');
  f.db.exec('BEGIN IMMEDIATE');
  try { assert.throws(()=>f.vote(q),/busy|lock|STORE/i); }
  finally { f.db.exec('ROLLBACK'); }
  assert.deepEqual(f.counts(q.id),[0,0]);
  assert.deepEqual(await f.selections(),f.prior);
}));
