// Disposable SQLite design fixture. No server, provider, install, owner data, or activation API.
import type { DatabaseSync } from 'node:sqlite';
import { createHash } from 'node:crypto';

export const PURPOSE_SCHEMA = `
CREATE TABLE reviewed_attempt_fixture (
 id TEXT PRIMARY KEY, change_id TEXT NOT NULL UNIQUE REFERENCES vict_changeset(changeset_id) DEFERRABLE INITIALLY DEFERRED,
 generation INTEGER NOT NULL CHECK(generation>0), purpose TEXT NOT NULL CHECK(purpose='migration-review@1'),
 owner TEXT NOT NULL, app TEXT NOT NULL, old_release TEXT NOT NULL, occurrence INTEGER NOT NULL CHECK(occurrence>0),
 content_hash TEXT NOT NULL, review_hash TEXT NOT NULL, target_release TEXT NOT NULL, target_digest TEXT NOT NULL,
 destination TEXT NOT NULL, expires INTEGER NOT NULL
) STRICT;
CREATE TABLE reviewed_decision_fixture (
 id TEXT PRIMARY KEY REFERENCES reviewed_attempt_fixture(id), generation INTEGER NOT NULL,
 owner TEXT NOT NULL, content_hash TEXT NOT NULL, review_hash TEXT NOT NULL,
 decision TEXT NOT NULL CHECK(decision IN ('approved','declined')), at INTEGER NOT NULL
) STRICT;
CREATE TABLE reviewed_audit_fixture (
 id TEXT PRIMARY KEY REFERENCES reviewed_decision_fixture(id), generation INTEGER NOT NULL,
 owner TEXT NOT NULL, content_hash TEXT NOT NULL, review_hash TEXT NOT NULL, decision TEXT NOT NULL, at INTEGER NOT NULL
) STRICT;
CREATE TRIGGER no_retroactive_review BEFORE INSERT ON reviewed_attempt_fixture
 WHEN EXISTS(SELECT 1 FROM vict_changeset WHERE changeset_id=NEW.change_id)
 BEGIN SELECT RAISE(ABORT,'attempt must be born with draft'); END;
CREATE TRIGGER immutable_attempt_update BEFORE UPDATE ON reviewed_attempt_fixture BEGIN SELECT RAISE(ABORT,'immutable attempt'); END;
CREATE TRIGGER immutable_attempt_delete BEFORE DELETE ON reviewed_attempt_fixture BEGIN SELECT RAISE(ABORT,'immutable attempt'); END;
CREATE TRIGGER no_stock_vote BEFORE INSERT ON vict_changeset_approval
 WHEN EXISTS(SELECT 1 FROM reviewed_attempt_fixture WHERE change_id=NEW.changeset_id)
 BEGIN SELECT RAISE(ABORT,'isolated reviewed vote'); END;
CREATE TRIGGER no_stock_change BEFORE UPDATE ON vict_changeset
 WHEN EXISTS(SELECT 1 FROM reviewed_attempt_fixture a WHERE a.change_id=OLD.changeset_id
  AND (NEW.status IS NOT OLD.status OR NEW.content_hash IS NOT OLD.content_hash OR
  NEW.base_json IS NOT OLD.base_json OR NEW.operations_json IS NOT OLD.operations_json OR
  NEW.rationale IS NOT OLD.rationale OR NEW.expires_at IS NOT OLD.expires_at OR
  NEW.required_approver_count IS NOT OLD.required_approver_count OR NEW.risk_class IS NOT OLD.risk_class OR
  NEW.created_at IS NOT OLD.created_at OR NEW.author_actor_id IS NOT OLD.author_actor_id OR
  NEW.changeset_id IS NOT OLD.changeset_id OR NEW.schema IS NOT OLD.schema OR
  (EXISTS(SELECT 1 FROM reviewed_decision_fixture d WHERE d.id=a.id) AND
   (NEW.validation_json IS NOT OLD.validation_json OR NEW.simulation_json IS NOT OLD.simulation_json))))
 BEGIN SELECT RAISE(ABORT,'immutable reviewed draft or evidence'); END;
CREATE TRIGGER no_stock_delete BEFORE DELETE ON vict_changeset
 WHEN EXISTS(SELECT 1 FROM reviewed_attempt_fixture WHERE change_id=OLD.changeset_id)
 BEGIN SELECT RAISE(ABORT,'immutable reviewed draft'); END;
`;

type Actor=Readonly<{actorId:string; scopes:readonly string[]}>;
type Base=Readonly<{app:string;oldRelease:string;occurrence:number}>;
type Target=Readonly<{release:string;digest:string;destination:string}>;
type Attempt=Readonly<{id:string;changeId:string;generation:number;owner:string;contentHash:string;expires:number;base:Base;target:Target}>;
type NativeDraft=Readonly<{
  changesetId:string;schema:string;authorActorId:string;createdAt:number;contentHash:string;expiresAt:number;status:'draft';
  requiredApproverCount:number;riskClass:string;rationale:string;base:unknown;operations:unknown;
}>;
type DraftCheck=Readonly<{outcome:'passed';contentHash:string;base:unknown}>;
type Request=Readonly<{id:string;generation:number;contentHash:string;reviewHash:string;decision:'approved'|'declined'}>;

const fail=(code:string):never=>{throw Error('REVIEW_FIXTURE_'+code);};
const sha=(x:unknown)=>'v1_'+createHash('sha256').update(JSON.stringify(x)).digest('hex');
const exact=(x:unknown)=>typeof x==='string'&&/^v1_[a-f0-9]{64}$/.test(x);
const digest=(x:unknown)=>typeof x==='string'&&/^sha256:[a-f0-9]{64}$/.test(x);
const read=(db:DatabaseSync,stmt:string,...args:(string|number)[])=>db.prepare(stmt).get(...args);
const writer=(db:DatabaseSync)=>{
 if (!db.isTransaction) fail('LOCK');
};
export function reviewIdentity(a:Attempt) {
 return sha(['migration-review@1', a.id,a.changeId,a.generation,a.owner,a.contentHash,a.expires,
   a.base.app,a.base.oldRelease,a.base.occurrence,a.target.release,a.target.digest,a.target.destination]);
}
function nativeBinding(draftBase:unknown, ops:unknown, base:Base, targetRelease:string) {
 const b=draftBase as Record<string,unknown>|null, out=ops as Record<string,unknown>[]|null;
 return b?.kind==='release'&&b.subjectId===base.app&&b.expectedVersion===base.oldRelease&&
   b.expectedSelectionRevision===base.occurrence&&out?.length===1&&out[0]?.kind==='select-release'&&
   out[0]?.applicationId===base.app&&out[0]?.releaseVersion===targetRelease;
}
function current(db:DatabaseSync,base:Base) {
 const r=read(db,'SELECT release_version,selection_revision FROM vict_release_selection WHERE application_id=? ORDER BY selection_revision DESC LIMIT 1',base.app);
 return r?.release_version===base.oldRelease&&r?.selection_revision===base.occurrence;
}
// Fixture staging stand-in for a future native atomic trusted propose API; no browser input can reach it.
export function insertBoundDraft(db:DatabaseSync,a:Attempt,draft:NativeDraft) {
 writer(db);
 if (!exact(a.contentHash)||!digest(a.target.digest)||!digest(a.target.destination)||
   !Number.isSafeInteger(a.generation)||a.generation<1||!Number.isSafeInteger(a.expires)||
   !a.owner||!current(db,a.base)||draft.changesetId!==a.changeId||draft.contentHash!==a.contentHash||
   draft.status!=='draft'||draft.requiredApproverCount!==1||draft.expiresAt!==a.expires||
   !nativeBinding(draft.base,draft.operations,a.base,a.target.release)) fail('BINDING');
 const reviewHash=reviewIdentity(a);
 db.prepare('INSERT INTO reviewed_attempt_fixture VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)').run(
   a.id,a.changeId,a.generation,'migration-review@1',a.owner,a.base.app,a.base.oldRelease,a.base.occurrence,
   a.contentHash,reviewHash,a.target.release,a.target.digest,a.target.destination,a.expires,
 );
 db.prepare(`INSERT INTO vict_changeset (changeset_id,schema,author_actor_id,created_at,base_json,operations_json,
  rationale,risk_class,required_approver_count,expires_at,validation_json,simulation_json,content_hash,status)
  VALUES (?,?,?,?,?,?,?,?,?,?,NULL,NULL,?,?)`).run(draft.changesetId,draft.schema,draft.authorActorId,new Date(draft.createdAt).toISOString(),
    JSON.stringify(draft.base),JSON.stringify(draft.operations),draft.rationale,draft.riskClass,draft.requiredApproverCount,
    new Date(draft.expiresAt).toISOString(),draft.contentHash,draft.status);
 return reviewHash;
}
function baseFrom(a:Record<string,unknown>):Base {
 return {app:String(a.app),oldRelease:String(a.old_release),occurrence:Number(a.occurrence)};
}
export function writeReviewedOnly(db:DatabaseSync, q:Request, closedOwner:Actor, ownerNow:()=>Actor|undefined, now:()=>number) {
 writer(db);
 const actor=ownerNow();
 if (!actor||closedOwner!==actor||!actor.scopes.includes('changeset.approve')) return fail('OWNER');
 const a=read(db,'SELECT * FROM reviewed_attempt_fixture WHERE id=?',q.id);
 if (!a||a.owner!==actor.actorId||a.generation!==q.generation||a.content_hash!==q.contentHash||
     a.review_hash!==q.reviewHash||(q.decision!=='approved'&&q.decision!=='declined')) return fail('BOUND_ATTEMPT');
 const t=now(), base=baseFrom(a);
 if (!Number.isSafeInteger(t)||t<0||t>=Number(a.expires)||!current(db,base)) return fail('STALE_OR_EXPIRED');
 const c=read(db,'SELECT * FROM vict_changeset WHERE changeset_id=?',String(a.change_id));
 const passed=(data:unknown)=>{
   if (typeof data!=='string') return false;
   const e=JSON.parse(data) as DraftCheck;
   const b=e.base as Record<string,unknown>|null;
   return e.outcome==='passed'&&e.contentHash===a.content_hash&&b?.kind==='release'&&
     b.subjectId===base.app&&b.expectedVersion===base.oldRelease&&b.expectedSelectionRevision===base.occurrence;
 };
 if (!c||c.status!=='draft'||c.content_hash!==a.content_hash||Date.parse(String(c.expires_at))!==a.expires||
   !nativeBinding(JSON.parse(String(c.base_json)),JSON.parse(String(c.operations_json)),base,String(a.target_release))||
   !passed(c.validation_json)||!passed(c.simulation_json)) return fail('EVIDENCE');
 if (read(db,'SELECT id FROM reviewed_decision_fixture WHERE id=?',q.id)) return fail('ALREADY_DECIDED');
 const args=[q.id,q.generation,actor.actorId,q.contentHash,q.reviewHash,q.decision,t] as const;
 if (db.prepare('INSERT INTO reviewed_decision_fixture VALUES (?,?,?,?,?,?,?)').run(...args).changes!==1||
   db.prepare('INSERT INTO reviewed_audit_fixture VALUES (?,?,?,?,?,?,?)').run(...args).changes!==1||
   !read(db,'SELECT id FROM reviewed_audit_fixture WHERE id=? AND generation=? AND owner=? AND content_hash=? AND review_hash=? AND decision=? AND at=?',...args)) return fail('AUDIT');
 return Object.freeze({attemptId:q.id,generation:q.generation,decision:q.decision});
}
