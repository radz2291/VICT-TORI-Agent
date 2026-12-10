import {test,type TestContext} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {openSceneArtifactStore} from '../../src/workspace/scene-artifacts.ts';

const scope={actorId:'owner',workspaceId:'review',sessionId:'scene'};
const draft={...scope,originRunId:'review-run',agentTurnId:'draft-turn',receiptId:'draft-receipt',text:'First brief — keep the wide.'} as const;
const bad=(code:string)=>({ok:false,code});
function create(store:ReturnType<typeof openSceneArtifactStore>){
  const r=store.commitDraft(draft);
  assert.equal(r.ok,true);
  if(!r.ok)throw new Error(r.code);
  return r.artifactId;
}
function fixture(t:TestContext){
  const path=mkdtempSync(join(tmpdir(),'tori-scene-artifact-'));
  t.after(()=>rmSync(path,{recursive:true,force:true,maxRetries:5,retryDelay:100}));
  return join(path,'fixture.sqlite');
}

test('the durable artifact write, immutable parent and coalesced event survive independent readers and restart',t=>{
  const path=fixture(t);
  let db=openSceneArtifactStore(path);
  const other=openSceneArtifactStore(path);
  const id=create(db);
  assert.deepEqual(db.commitDraft(draft),{ok:true,artifactId:id,revision:1});
  assert.deepEqual(db.commitDraft({...draft,text:'changed'}),bad('ARTIFACT_REQUEST_CONFLICT'));
  assert.deepEqual(db.changes(scope,id,0),bad('ARTIFACT_DENIED'));
  assert.deepEqual(db.observe(scope,id,true,'watch-1'),{ok:true,enabled:true,cursor:1});
  const a=db.read(scope,id);
  const b=other.read(scope,id);
  assert(a.ok&&b.ok);
  assert.equal(a.artifact.revision,b.artifact.revision);
  const write={artifactId:id,baseRevision:a.artifact.revision,content:'Winning revision\u0000 — precise wide.',requestId:'edit-a'};
  assert.deepEqual(db.save(scope,write,'native-run-1'),{ok:true,artifactId:id,revision:2});
  assert.deepEqual(other.save(scope,{...write,content:'Losing revision',requestId:'edit-b'},'native-run-2'),bad('ARTIFACT_CONFLICT'));
  assert.deepEqual(db.save(scope,write,'native-run-retry'),{ok:true,artifactId:id,revision:2});
  assert.deepEqual(db.save(scope,{...write,content:'Poisoned key'},'native-run-retry'),bad('ARTIFACT_REQUEST_CONFLICT'));
  const update=other.changes(scope,id,1);
  assert(update.ok&&update.event);
  assert.deepEqual(Object.keys(update.event).sort(),['artifactId','eventId','revision']);
  assert.equal(update.event.revision,2);
  const rev=other.read(scope,id,update.event.revision);
  assert(rev.ok);
  assert.equal(rev.artifact.parentRevision,1);
  assert.equal(rev.artifact.content,write.content);
  const canceled=db.save(scope,{...write,requestId:'edit-invalid',content:'\ud800'},'native-4');
  assert.deepEqual(canceled,bad('ARTIFACT_INVALID'));
  db.close();other.close();
  db=openSceneArtifactStore(path);
  try{
    assert.deepEqual(db.changes(scope,id,1),update);
    assert.deepEqual(db.changes(scope,id,2),{ok:true,cursor:2});
    const old=db.read(scope,id,1),head=db.read(scope,id);
    assert(old.ok&&head.ok);
    assert.equal(old.artifact.content,draft.text);
    assert.notEqual(head.artifact.sha256,old.artifact.sha256);
    assert.deepEqual(head.artifact.history.map(r=>r.revision),[2,1]);
    const proof=new DatabaseSync(path,{readOnly:true});
    try {
      const receipts=proof.prepare('SELECT revision,receipt_id FROM tori_scene_artifact_revision ORDER BY revision').all();
      assert.deepEqual(receipts.map(r=>[r.revision,r.receipt_id]),[[1,'draft-receipt'],[2,'native-run-1']]);
      assert.equal(proof.prepare('SELECT count(*) AS count FROM tori_scene_artifact_event').get()?.count,2);
    }finally{proof.close();}
  }finally{db.close();}
});

test('same owner in another workspace, another session, and another actor receive no artifact metadata',()=>{
  const db=openSceneArtifactStore(':memory:');
  try{
    const id=create(db);
    db.observe(scope,id,true,'watch-1');
    for(const other of [{...scope,workspaceId:'second'},{...scope,sessionId:'second'},{...scope,actorId:'second'}]){
      for(const outcome of [db.read(other,id),db.read(other,id,1),db.findForRun(other,'review-run'),db.latest(other),
        db.observe(other,id,true,'watch-2'),db.changes(other,id,0),
        db.save(other,{artifactId:id,baseRevision:1,content:'write through',requestId:'edit'},'native-8')])
        assert.deepEqual(outcome,bad('ARTIFACT_DENIED'));
    }
    assert.deepEqual(db.findForRun(scope,'review-run'),{ok:true,artifactId:id,revision:1});
    assert.deepEqual(db.latest(scope),{ok:true,artifactId:id,revision:1});
  }finally{db.close();}
});

test('opt-in observers only see committed latest events after their floor and cannot replay revocation',()=>{
  const db=openSceneArtifactStore(':memory:');
  try{
    const id=create(db);
    assert.deepEqual(db.observe(scope,id,true,'watch-1'),{ok:true,enabled:true,cursor:1});
    assert.deepEqual(db.save(scope,{artifactId:id,baseRevision:1,content:'Two',requestId:'edit-2'},'native-2'),{ok:true,artifactId:id,revision:2});
    assert.deepEqual(db.save(scope,{artifactId:id,baseRevision:2,content:'Three',requestId:'edit-3'},'native-3'),{ok:true,artifactId:id,revision:3});
    const latest=db.changes(scope,id,1);
    assert(latest.ok&&latest.event);
    assert.equal(latest.event.revision,3);
    assert.deepEqual(db.observe(scope,id,false,'watch-2'),{ok:true,enabled:false,cursor:3});
    // Delayed retry of old opt-in is a committed replay, not a fresh opt-in.
    db.observe(scope,id,true,'watch-1');
    assert.deepEqual(db.changes(scope,id,1),bad('ARTIFACT_DENIED'));
    db.save(scope,{artifactId:id,baseRevision:3,content:'Four',requestId:'edit-4'},'native-4');
    assert.deepEqual(db.observe(scope,id,true,'watch-3'),{ok:true,enabled:true,cursor:4});
    assert.deepEqual(db.changes(scope,id,0),{ok:true,cursor:4});
    assert.deepEqual(db.changes(scope,id,999),bad('ARTIFACT_INVALID'));
  }finally{db.close();}
});
