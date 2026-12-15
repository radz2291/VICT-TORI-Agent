import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {tmpdir} from 'node:os';
import {writeReviewedDecisionInsideImmediate as decide} from './reviewed-decision-sqlite.ts';

const dist=resolve(process.env.VICT_NATIVE_SQLITE_DIST??'../r03-profile-linux-f062/packages/store-sqlite/dist');
const {createSqliteAgentControlStores}=await import(pathToFileURL(join(dist,'agent-control-adapter.js')).href);
const {inTransaction}=await import(pathToFileURL(join(dist,'driver.js')).href);
const H='v1_'+'a'.repeat(64),K='v1_'+'b'.repeat(64),time=1730000000000;
const fail=(code)=>{throw Error(code);};
const withDB=fn=>async()=>{
  const dir=mkdtempSync(join(tmpdir(),'tori-review-atomic-')), path=join(dir,'fictional.db');
  const db=new DatabaseSync(path), other=new DatabaseSync(path);
  db.exec('PRAGMA foreign_keys=ON;');other.exec('PRAGMA foreign_keys=ON;');
  const adapter=createSqliteAgentControlStores({database:db});
  const add=(id,quorum=1)=>adapter.control.saveChangeSet({changesetId:id,schema:'vict.changeset@1',authorActorId:'builder',
    createdAt:time-100,base:{kind:'release',subjectId:'tori.fixture',expectedVersion:'none'},operations:[],rationale:'fictional draft',
    riskClass:'medium',requiredApproverCount:quorum,expiresAt:time+1000,validation:undefined,simulation:undefined,contentHash:H,status:'draft'});
  const make=(id,actor='fictional-owner',decision='approved',hash=H)=>({
    approvalId:id+'-'+actor,changesetId:id,contentHash:hash,approverActorId:actor,decision,decidedAt:time,
  });
  const claim=(connection,id,actor,d,hash,t=time)=>inTransaction(connection,()=>decide(connection,make(id,actor,d,hash),()=>t,fail));
  const state=(id)=>db.prepare('SELECT status,content_hash FROM vict_changeset WHERE changeset_id=?').get(id);
  const votes=(id)=>db.prepare('SELECT content_hash,decision FROM vict_changeset_approval WHERE changeset_id=? ORDER BY approver_actor_id').all(id);
  try { await fn({db,other,adapter,add,make,claim,state,votes}); }
  finally {other.close();db.close();rmSync(dir,{recursive:true,force:true});}
};
test('ordinary native SQLite schema: revision first invalidates reviewed hash; no decision or quorum side effect',withDB(async({db,other,adapter,add,claim,state,votes})=>{
  await add('stale');
  const peer=createSqliteAgentControlStores({database:other});
  await peer.control.reviseChangeSetContent('stale',r=>({...r,contentHash:K,validation:undefined,simulation:undefined}));
  assert.throws(()=>claim(db,'stale'),/CONTENT_HASH_MISMATCH/);
  assert.equal(votes('stale').length,0);assert.equal(state('stale').status,'draft');assert.equal(state('stale').content_hash,K);
  assert.equal(db.prepare('SELECT COUNT(*) AS count FROM vict_release_selection').get().count,0);
}));
test('two connections: reviewed vote + exact quorum are one transaction; no quorum, decline, replay and status',withDB(async({db,other,add,claim,state,votes})=>{
  await add('quorum',2);
  assert.equal(claim(db,'quorum','a').promoted,false);
  assert.equal(state('quorum').status,'draft');
  assert.throws(()=>claim(other,'quorum','a'),/APPROVAL_CONFLICT/);
  assert.equal(claim(other,'quorum','b','declined').promoted,false);
  assert.equal(state('quorum').status,'draft');
  assert.equal(claim(other,'quorum','c').promoted,true);
  assert.equal(state('quorum').status,'approved');
  assert.throws(()=>claim(db,'quorum','d'),/NOT_DRAFT/);
  assert.equal(votes('quorum').length,3);
}));
test('writer contention, expiry, and compare-and-set fault all leave zero writes',withDB(async({db,other,add,claim,state,votes})=>{
  await add('contention');
  other.exec('BEGIN IMMEDIATE;'); db.exec('PRAGMA busy_timeout=0;');
  try { assert.throws(()=>claim(db,'contention')); } finally { other.exec('ROLLBACK'); }
  assert.throws(()=>claim(db,'contention',undefined,undefined,H,time+1000),/CHANGESET_EXPIRED/);
  db.exec(`CREATE TRIGGER skip_reviewed_quorum BEFORE UPDATE OF status ON vict_changeset
    WHEN OLD.changeset_id='contention' BEGIN SELECT RAISE(IGNORE); END`);
  assert.throws(()=>claim(db,'contention'),/CONTENT_HASH_MISMATCH/);
  assert.equal(votes('contention').length,0);assert.equal(state('contention').status,'draft');
  db.exec('DROP TRIGGER skip_reviewed_quorum');
  assert.equal(claim(other,'contention').promoted,true);
}));
