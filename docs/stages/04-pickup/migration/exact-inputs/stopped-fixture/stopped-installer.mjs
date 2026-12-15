// Fictional fixture only: no general CLI/HTTP route, owner filesystem, mount, or deployment.
import {DatabaseSync} from 'node:sqlite';
import {randomUUID,createHash} from 'node:crypto';
import {realpathSync,statSync} from 'node:fs';
import {dirname,join} from 'node:path';

const held=new WeakSet(), burns=new WeakMap();
const deny=x=>{throw Error('REVIEWED_INSTALL_'+x);};
const digest=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
export const destinationOf=p=>{
 if(realpathSync(p)!==p)return deny('DESTINATION');
 const s=statSync(p,{bigint:true});
 if(!s.isDirectory()||s.uid!==BigInt(process.getuid())||(s.mode&0o077n)!==0n)return deny('DESTINATION');
 return 'sha256:'+digest([p,''+s.dev,''+s.ino,''+s.birthtimeNs]);
};
export function withPrivateStoppedLease(path,run){
 const destination=destinationOf(path);
 const db=new DatabaseSync(join(path,'standard-local-host.sqlite'));
 const lock=Object.freeze({path,destination});
 try{
   db.exec('PRAGMA busy_timeout=0; BEGIN IMMEDIATE; PRAGMA query_only=ON;');
   held.add(lock);
   const value=run(lock);
   if(value&&typeof value.then==='function')return deny('ASYNC_UNDER_LEASE');
   return value;
 } finally {held.delete(lock); if(db.isTransaction)db.exec('ROLLBACK'); db.close();}
}
const tuple=x=>[x.id,x.generation,x.reviewHash,x.contentHash,x.applicationId,x.oldRelease,x.oldOccurrence,
 x.targetRelease,x.targetManifestDigest,x.targetNativeContentHash,x.destination];
export function createExternalJournal(root){
 // Launcher-owned disposable parent; source and destination clones are direct children, and this file never moves with them.
 destinationOf(root);
 const db=new DatabaseSync(join(root,'uncloned-install-journal.sqlite'));
 db.exec(`PRAGMA journal_mode=DELETE; PRAGMA synchronous=EXTRA;
   CREATE TABLE IF NOT EXISTS install_nonce(
     nonce TEXT PRIMARY KEY,binding TEXT NOT NULL, expires INTEGER NOT NULL, burned_at INTEGER);
 `);
 return {
   // Fixture setup only. Product issuer needs independently verifiable owner approval and install authorization.
   seed(request,expires){
     const nonce=randomUUID();
     db.prepare('INSERT INTO install_nonce VALUES (?,?,?,NULL)').run(nonce,digest(tuple(request)),expires);
     return nonce;
   },
   burn(nonce,request,lease,now){
     if(!held.has(lease)||dirname(lease.path)!==root||lease.destination!==request.destination||
       destinationOf(lease.path)!==lease.destination) return deny('LEASE_OR_DESTINATION');
     if(db.prepare('UPDATE install_nonce SET burned_at=? WHERE nonce=? AND binding=? AND expires>? AND burned_at IS NULL')
       .run(now,nonce,digest(tuple(request)),now).changes!==1)return deny('NONCE_REFUSED');
     const ticket=Object.freeze({});
     burns.set(ticket,{requestHash:digest(tuple(request)),lease,now,nonce});
     return ticket;
   },
   close:()=>db.close(),
 };
}

export const INSTALL_RECEIPT_SCHEMA=`
CREATE TABLE dedicated_reviewed_install_fixture (
 id TEXT PRIMARY KEY,generation INTEGER NOT NULL,review_hash TEXT NOT NULL,content_hash TEXT NOT NULL,
 application_id TEXT NOT NULL,selection_revision INTEGER NOT NULL,target_release TEXT NOT NULL,
 external_nonce TEXT NOT NULL UNIQUE, destination TEXT NOT NULL);
`;
const read=(db,sql,...p)=>db.prepare(sql).get(...p);
function actualDbFor(db,lease){
 const main=db.prepare('PRAGMA database_list').all().find(x=>x.name==='main');
 return main?.file===join(lease.path,'native.sqlite')&&destinationOf(lease.path)===lease.destination;
}
export function validateReviewedPrior(db,request,lease,installer,now){
 if(!held.has(lease)||!actualDbFor(db,lease)||lease.destination!==request.destination||
   !installer?.scopes?.includes('release.select'))return deny('INSTALL_SCOPE');
 const a=read(db,'SELECT * FROM reviewed_attempt_fixture WHERE id=?',request.id);
 if(!a||a.generation!==request.generation||a.review_hash!==request.reviewHash||a.content_hash!==request.contentHash||
   a.app!==request.applicationId||a.old_release!==request.oldRelease||a.occurrence!==request.oldOccurrence||
   a.target_release!==request.targetRelease||a.target_digest!==request.targetManifestDigest||
   a.destination!==request.destination||now>=a.expires)return deny('EXACT_REVIEW');
 const decision=read(db,'SELECT * FROM reviewed_decision_fixture WHERE id=?',request.id);
 const audit=read(db,'SELECT * FROM reviewed_audit_fixture WHERE id=?',request.id);
 for(const x of [decision,audit]){
   if(!x||x.owner!==a.owner||x.generation!==a.generation||x.review_hash!==a.review_hash||
     x.content_hash!==a.content_hash||x.decision!=='approved'||x.at>=a.expires||x.at>now)return deny('VOTE_OR_AUDIT');
 }
 if(decision.at!==audit.at||installer.actorId===a.owner)return deny('INDEPENDENT_INSTALLER');
 const changeset=read(db,'SELECT * FROM vict_changeset WHERE changeset_id=?',a.change_id);
 const check=(v)=>{
   const e=JSON.parse(v??'null'), b=e?.base;
   return e?.outcome==='passed'&&e.contentHash===a.content_hash&&b?.kind==='release'&&b.subjectId===a.app&&
      b.expectedVersion===a.old_release&&b.expectedSelectionRevision===a.occurrence;
 };
 const ops=JSON.parse(changeset?.operations_json??'[]');
 if(changeset?.status!=='draft'||changeset.content_hash!==a.content_hash||
   !check(changeset.validation_json)||!check(changeset.simulation_json)||ops.length!==1||
   ops[0].kind!=='select-release'||ops[0].applicationId!==a.app||ops[0].releaseVersion!==a.target_release)
   return deny('NATIVE_REVIEW');
 const prior=read(db,'SELECT release_version,selection_revision FROM vict_release_selection WHERE application_id=? ORDER BY selection_revision DESC LIMIT 1',a.app);
 if(prior?.release_version!==a.old_release||prior.selection_revision!==a.occurrence)return deny('OLD_OCCURRENCE');
 const target=read(db,'SELECT application_id,content_hash FROM vict_release WHERE release_version=?',a.target_release);
 if(target?.application_id!==a.app||target.content_hash!==request.targetNativeContentHash)return deny('NATIVE_TARGET');
}
// Private adapter overlay calls this INSIDE its original IMMEDIATE transaction and hands over
// only its existing non-exported guarded native append. No user/profile read paths.
export function dedicatedNativeInstall(db,selectReleaseInTransaction,request,lease,installer,ticket,now){
 if(!db.isTransaction)return deny('NATIVE_TRANSACTION');
 const proof=burns.get(ticket);
 burns.delete(ticket); // even native transaction faults may not retry
 if(!proof||proof.lease!==lease||proof.requestHash!==digest(tuple(request))||proof.now>now)return deny('NO_BURN');
 validateReviewedPrior(db,request,lease,installer,now);
 const {selectionRevision}=selectReleaseInTransaction({applicationId:request.applicationId,releaseVersion:request.targetRelease,
   actorId:installer.actorId,at:now,reason:'select',operationId:'reviewed-install-'+request.id,
   expectedBaseVersion:request.oldRelease,expectedSelectionRevision:request.oldOccurrence});
 if(selectionRevision!==request.oldOccurrence+1)return deny('NATIVE_RESULT');
 if(db.prepare('INSERT INTO dedicated_reviewed_install_fixture VALUES (?,?,?,?,?,?,?,?,?)').run(request.id,request.generation,
     request.reviewHash,request.contentHash,request.applicationId,selectionRevision,request.targetRelease,proof.nonce,request.destination).changes!==1)
   return deny('RECEIPT');
 return {release:request.targetRelease,occurrence:selectionRevision};
}
export function runStoppedInstall({db,adapter,journal,path,nonce,request,installer,now,stopAfterBurn=false}){
 if(typeof adapter.installReviewedFixture!=='function')return deny('NATIVE_BROKER_UNAVAILABLE');
 return withPrivateStoppedLease(path,lease=>{
   validateReviewedPrior(db,request,lease,installer,now);
   const ticket=journal.burn(nonce,request,lease,now);
   if(stopAfterBurn)return deny('INTERRUPTED_AFTER_BURN');
   return adapter.installReviewedFixture(request,lease,installer,ticket,now);
 });
}
