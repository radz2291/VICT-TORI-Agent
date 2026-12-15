import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID,createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {mkdtempSync,mkdirSync,rmSync,copyFileSync,readFileSync,realpathSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {pathToFileURL} from 'node:url';
import {DatabaseSync} from 'node:sqlite';
import {PURPOSE_SCHEMA,insertBoundDraft,writeReviewedOnly} from './purpose-fixture.ts';
const overlay=resolve(process.env.VICT_INSTALLER_OVERLAY??'overlay');
const donor=resolve(process.env.VICT_INSTALLER_DONOR??'../r03-profile-linux-f062');
const mod=(p)=>import(pathToFileURL(p).href);
const portURL=pathToFileURL(join(overlay,'agent-control-adapter.js')).href;
const {createSqliteAgentControlStores}=await import(portURL);
const {inTransaction}=await mod(join(overlay,'driver.js'));
const {destinationOf,createExternalJournal,runStoppedInstall,INSTALL_RECEIPT_SCHEMA}=await mod(join(overlay,'stopped-installer.mjs'));
const {ControlPlaneService,resolveActorContext}=await mod(join(donor,'packages/control/dist/control-plane.js'));
const sh=x=>createHash('sha256').update(x).digest('hex');
const bytes=readFileSync(new URL('./install-evidence/target-manifest.json',import.meta.url));
assert.equal(sh(bytes),'952fda91006118a07e1f247f231456ae2d56c0ccec46a0be47e7960d17c32e5b');
const evidence=JSON.parse(bytes);
assert.equal(sh(JSON.stringify(evidence.nativeManifest)),'a251bc1b18d6219e2559c0328dd4b46246032d89c1a5f206173e6c586aaa896b');
assert.equal(evidence.selection,false);assert.equal(evidence.writeOrApproval,false);
const app=evidence.nativeManifest.applicationId, old=evidence.migrationBase.expected.release, next=evidence.target.releaseVersion;
const appVersion=evidence.target.applicationVersion;
const base={app,oldRelease:old,occurrence:1},t=1730000000000;
const ids={changesetId:randomUUID,changesetApprovalId:randomUUID,auditId:randomUUID,controlRunId:randomUUID};
const targetManifestDigest='sha256:'+evidence.target.nativeManifestSha256;
const simulator={simulatorId:'fictional-no-effects',async simulate({operationIdentities}){
 return {outcome:'passed',operations:operationIdentities.map((operationDigest,operationIndex)=>({operationIndex,operationDigest,outcome:'applied'}))};
}};
const options={catalog:{},clock:()=>t,ids,simulator};
function open(p) {
 const db=new DatabaseSync(join(p,'native.sqlite'));
 db.exec('PRAGMA foreign_keys=ON;');
 const stores=createSqliteAgentControlStores({database:db});
 return {db,stores,native:new ControlPlaneService({...options,stores})};
}
function cwdSnapshot(folder){return sh(readFileSync(join(folder,'native.sqlite')));}
function runChild(folder){
 const script=`
  import {DatabaseSync} from 'node:sqlite';
  import {createSqliteAgentControlStores} from ${JSON.stringify(portURL)};
  const db=new DatabaseSync(process.argv[1]);const s=createSqliteAgentControlStores({database:db});
  try{
   const h=await s.control.listReleaseSelections(${JSON.stringify(app)});
   console.log(JSON.stringify({h:h.map(r=>[r.releaseVersion,r.selectionRevision]),
     receipts:db.prepare('SELECT target_release,selection_revision FROM dedicated_reviewed_install_fixture').all(),
     legacy:db.prepare('SELECT COUNT(*) AS n FROM vict_changeset_approval').get().n}));
  }finally{db.close();}
 `;
 return JSON.parse(execFileSync(process.execPath,['--input-type=module','-e',script,join(folder,'native.sqlite')],{encoding:'utf8'}));
}
function scenario(body){return async()=>{
 const root=realpathSync(mkdtempSync(join(tmpdir(),'tori-reviewed-stopped-')));
 const source=join(root,'untouched-old'),dest=join(root,'allocated-clone'),other=join(root,'unallocated-clone');
 for(const p of [source,dest,other])mkdirSync(p,{mode:0o700});
 const marker=new DatabaseSync(join(source,'standard-local-host.sqlite'));
 marker.exec('CREATE TABLE lease_fixture (format TEXT); INSERT INTO lease_fixture VALUES (\'test-v1\');');marker.close();
 const journal=createExternalJournal(root);
 let original,clone,otherCopy;
 try{
   original=open(source);
   original.db.exec(PURPOSE_SCHEMA);original.db.exec(INSTALL_RECEIPT_SCHEMA);
   for(const [actorId,role] of [['fictional-owner','approver'],['fictional-installer','administrator'],['fictional-reader','viewer']])
    await original.stores.actors.upsert({actorId,roles:[role],status:'active',createdAt:0});
   const owner=await resolveActorContext(original.stores.actors,'fictional-owner');
   const installer=await resolveActorContext(original.stores.actors,'fictional-installer');
   for(const releaseVersion of [old,next,'other-fictional-release'])
    await original.native.publishRelease(installer,{releaseVersion,applicationId:app,
      applicationVersion:appVersion,rendererIdentity:'fictional-renderer',componentRegistryIdentity:'fictional-registry',
      dataAdapterIdentity:'fictional-data',activationBinding:evidence.target.activationBinding});
   await original.native.selectRelease(installer,{applicationId:app,releaseVersion:old});
   const release=await original.stores.control.getRelease(next);
   const attemptId='reviewed-fixture',generation=1, destination=destinationOf(dest);
   let request, decision;
   const p=new ControlPlaneService({...options,stores:{...original.stores,control:{...original.stores.control,async saveChangeSet(draft){
     const a={id:attemptId,changeId:draft.changesetId,generation,owner:owner.actorId,contentHash:draft.contentHash,
       expires:draft.expiresAt,base,target:{release:next,digest:targetManifestDigest,destination}};
     const reviewHash=inTransaction(original.db,()=>insertBoundDraft(original.db,a,draft));
     decision={id:attemptId,generation,contentHash:draft.contentHash,reviewHash,decision:'approved'};
     request=Object.freeze({id:attemptId,generation,reviewHash,contentHash:draft.contentHash,applicationId:app,
       oldRelease:old,oldOccurrence:1,targetRelease:next,targetManifestDigest,targetNativeContentHash:release.contentHash,destination});
   }}}});
   await p.propose(installer,{changesetId:'native-reviewed-fixture',base:{kind:'release',subjectId:app,expectedVersion:old,expectedSelectionRevision:1},
     operations:[{kind:'select-release',applicationId:app,releaseVersion:next}],rationale:'Fictional stopped migration '+targetManifestDigest,
     riskClass:'low',requiredApproverCount:1,expiresAt:t+5000});
   for(const kind of ['validation','simulation']){
     const r=await original.native.executeChangeSetCheck(installer,{changesetId:'native-reviewed-fixture',kind});assert.equal(r.outcome,'passed');
     await (kind==='validation'?original.native.attachValidationEvidence(installer,{changesetId:'native-reviewed-fixture',runId:r.runId}):
       original.native.attachSimulationEvidence(installer,{changesetId:'native-reviewed-fixture',runId:r.runId}));
   }
   inTransaction(original.db,()=>writeReviewedOnly(original.db,decision,owner,()=>owner,()=>t));
   original.db.close();original=undefined;
   const untouched=cwdSnapshot(source);
   for(const folder of [dest,other])for(const file of ['native.sqlite','standard-local-host.sqlite'])copyFileSync(join(source,file),join(folder,file));
   clone=open(dest);otherCopy=open(other);
   await assert.rejects(resolveActorContext(clone.stores.actors,'fictional-owner'));
   await assert.rejects(resolveActorContext(clone.stores.actors,'fictional-installer'));
   // Separate ephemeral fixture enrollment, no copied sessions/actors/grants/API credentials.
   for(const [actorId,role] of [['fictional-stopped-installer','administrator'],['fictional-stopped-viewer','viewer']])
     await clone.stores.actors.upsert({actorId,roles:[role],status:'active',createdAt:0});
   const stoppedInstaller=await resolveActorContext(clone.stores.actors,'fictional-stopped-installer');
   const reader=await resolveActorContext(clone.stores.actors,'fictional-stopped-viewer');
   const nonce=journal.seed(request,t+4000);
   const cfg={db:clone.db,adapter:clone.stores.control,journal,path:dest,nonce,request,installer:stoppedInstaller,now:t+1};
   const rows=()=>clone.stores.control.listReleaseSelections(app);
   const receiptCount=()=>clone.db.prepare('SELECT COUNT(*) n FROM dedicated_reviewed_install_fixture').get().n;
   await body({source,dest,other,clone,otherCopy,cfg,rows,receiptCount,reader,installer:stoppedInstaller,journal,request});
   clone.db.close();clone=undefined;
   assert.equal(cwdSnapshot(source),untouched);
   assert.deepEqual(runChild(source),{h:[[old,1]],receipts:[],legacy:0});
 }finally{original?.db.close();clone?.db.close();otherCopy?.db.close();journal.close();rmSync(root,{recursive:true,force:true});}
};}

test('exclusive dedicated broker appends one real native selection/receipt and stock cannot reach reviewed target',scenario(async f=>{
 await assert.rejects(f.clone.native.selectRelease(f.installer,{applicationId:app,releaseVersion:next}));
 await assert.rejects(f.clone.native.commit(f.installer,{changesetId:'native-reviewed-fixture'}));
 assert.equal((await f.rows()).length,1);
 assert.deepEqual(runStoppedInstall(f.cfg),{release:next,occurrence:2});
 assert.equal(f.receiptCount(),1);
 assert.throws(()=>runStoppedInstall(f.cfg),/OLD_OCCURRENCE/);
 assert.deepEqual(runChild(f.dest),{h:[[old,1],[next,2]],receipts:[{target_release:next,selection_revision:2}],legacy:0});
 assert.deepEqual(runChild(f.other),{h:[[old,1]],receipts:[],legacy:0});
}));
test('wrong destination, absent broker, stale scope/hash and active old launcher cannot burn or select',scenario(async f=>{
 assert.throws(()=>runStoppedInstall({...f.cfg,adapter:{}}),/BROKER_UNAVAILABLE/);
 assert.throws(()=>runStoppedInstall({...f.cfg,db:f.otherCopy.db,adapter:f.otherCopy.stores.control,path:f.other}),/INSTALL_SCOPE/);
 assert.throws(()=>runStoppedInstall({...f.cfg,installer:f.reader}),/INSTALL_SCOPE/);
 assert.throws(()=>runStoppedInstall({...f.cfg,request:{...f.request,targetManifestDigest:'sha256:'+'a'.repeat(64)}}),/EXACT_REVIEW/);
 const existingHost=new DatabaseSync(join(f.dest,'standard-local-host.sqlite'));
 existingHost.exec('BEGIN IMMEDIATE;');
 try{assert.throws(()=>runStoppedInstall(f.cfg),/locked|busy/i);}finally{existingHost.exec('ROLLBACK;');existingHost.close();}
 assert.equal((await f.rows()).length,1);assert.equal(f.receiptCount(),0);
 assert.deepEqual(runStoppedInstall(f.cfg),{release:next,occurrence:2});
}));
test('crash after outside-copy spend burns permit; native receipt failure rolls selection back; no retry',scenario(async f=>{
 assert.throws(()=>runStoppedInstall({...f.cfg,stopAfterBurn:true}),/INTERRUPTED_AFTER_BURN/);
 assert.throws(()=>runStoppedInstall(f.cfg),/NONCE_REFUSED/);
 assert.equal((await f.rows()).length,1);
 // Independently fresh fixture issuance for the transaction otherwise unreachable after a lost authorization.
 const nonce=f.journal.seed(f.request,t+4000);
 f.clone.db.exec('CREATE TRIGGER reject_install_receipt BEFORE INSERT ON dedicated_reviewed_install_fixture BEGIN SELECT RAISE(IGNORE); END;');
 assert.throws(()=>runStoppedInstall({...f.cfg,nonce}),/RECEIPT/);
 assert.equal((await f.rows()).length,1);assert.equal(f.receiptCount(),0);
 f.clone.db.exec('DROP TRIGGER reject_install_receipt;');
 assert.throws(()=>runStoppedInstall({...f.cfg,nonce}),/NONCE_REFUSED/);
 assert.deepEqual(runChild(f.dest),{h:[[old,1]],receipts:[],legacy:0});
}));
test('lost post-commit response is reconciled by cold read; ABA cannot use original receipt',scenario(async f=>{
 const nonce2=f.journal.seed(f.request,t+4000);
 assert.throws(()=>{runStoppedInstall(f.cfg);throw Error('fixture response lost');},/response lost/);
 assert.deepEqual(runChild(f.dest).h,[[old,1],[next,2]]);
 // Test-only independent old-release selection demonstrates monotonic ABA denial.
 await f.clone.native.selectRelease(f.installer,{applicationId:app,releaseVersion:old});
 assert.throws(()=>runStoppedInstall({...f.cfg,nonce:nonce2}),/OLD_OCCURRENCE/);
 assert.equal(f.receiptCount(),1);
 assert.deepEqual(runChild(f.dest).h,[[old,1],[next,2],[old,3]]);
}));
