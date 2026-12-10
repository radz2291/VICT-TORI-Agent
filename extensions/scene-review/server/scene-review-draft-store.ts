import { createHash } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import type { SceneReviewScope } from './scene-review-store.ts';

export type DraftBinding = Readonly<{
  scope:SceneReviewScope;
  originRunId:string;
  requestId:string;
  idempotencyKey:string;
  activationEpoch:number|null;
  turnId:string|null;
  stopKey:string|null;
  terminal:'completed'|'cancelled'|'failed'|'interrupted'|null;
  artifactId:string|null;
  artifactRevision:number|null;
}>;
type Row = {
  actorId:string; workspaceId:string; sessionId:string; threadId:string; applicationId:string;
  releaseVersion:string; occurrence:number; originRunId:string; requestId:string; idempotencyKey:string; activationEpoch:number|null;
  turnId:string|null; stopKey:string|null; terminal:DraftBinding['terminal'];
  artifactId:string|null; artifactRevision:number|null;
};
const identity = (s:SceneReviewScope) => [s.actorId,s.workspaceId,s.sessionId,s.threadId,s.applicationId,s.releaseVersion,s.occurrence] as const;
const where='actorId=? AND workspaceId=? AND sessionId=? AND threadId=? AND applicationId=? AND releaseVersion=? AND occurrence=?';
function binding(row:Row):DraftBinding {
  return Object.freeze({scope:Object.freeze({
    actorId:row.actorId,workspaceId:row.workspaceId,sessionId:row.sessionId,threadId:row.threadId,
    applicationId:row.applicationId,releaseVersion:row.releaseVersion,occurrence:row.occurrence,
  }),originRunId:row.originRunId,requestId:row.requestId,idempotencyKey:row.idempotencyKey,activationEpoch:row.activationEpoch,
  turnId:row.turnId,stopKey:row.stopKey,terminal:row.terminal,artifactId:row.artifactId,artifactRevision:row.artifactRevision});
}

export function openSceneReviewDraftStore(path:string){
  const db=new DatabaseSync(path);
  try{db.exec(`
    CREATE TABLE IF NOT EXISTS tori_scene_draft(
      actorId TEXT NOT NULL, workspaceId TEXT NOT NULL, sessionId TEXT NOT NULL, threadId TEXT NOT NULL,
      applicationId TEXT NOT NULL, releaseVersion TEXT NOT NULL, occurrence INTEGER NOT NULL,
      activationEpoch INTEGER CHECK(activationEpoch>=0),
      originRunId TEXT NOT NULL, requestId TEXT NOT NULL, idempotencyKey TEXT NOT NULL UNIQUE,
      turnId TEXT UNIQUE, stopKey TEXT, terminal TEXT CHECK(terminal IN ('completed','cancelled','failed','interrupted')),
      artifactId TEXT, artifactRevision INTEGER,
      UNIQUE(actorId,workspaceId,sessionId,threadId,applicationId,releaseVersion,occurrence,requestId),
      CHECK ((artifactId IS NULL)=(artifactRevision IS NULL)),
      CHECK (artifactId IS NULL OR terminal='completed')
    );
    CREATE INDEX IF NOT EXISTS tori_scene_draft_origin ON tori_scene_draft(actorId,workspaceId,sessionId,originRunId);
  `);
    // Existing rows were written before extension epochs existed. Never give
    // an unfinished legacy row authority to create a newly committed artifact.
    const cols=db.prepare('PRAGMA table_info(tori_scene_draft)').all();
    if(!cols.some(row=>row.name==='activationEpoch'))
      db.exec('ALTER TABLE tori_scene_draft ADD COLUMN activationEpoch INTEGER CHECK(activationEpoch>=0)');
  }catch(error){db.close();throw error;}
  function latest(scope:SceneReviewScope,origin:string,epoch:number){
    const row=db.prepare(`SELECT * FROM tori_scene_draft WHERE ${where} AND originRunId=? AND (activationEpoch=? OR (terminal='completed' AND artifactId IS NOT NULL)) ORDER BY rowid DESC LIMIT 1`)
      .get(...identity(scope),origin,epoch) as Row|undefined;
    return row&&binding(row);
  }
  function byKey(key:string){
    const row=db.prepare('SELECT * FROM tori_scene_draft WHERE idempotencyKey=?').get(key) as Row|undefined;
    return row&&binding(row);
  }
  function reserve(scope:SceneReviewScope,origin:string,requestId:string,epoch:number):DraftBinding|'BUSY'|'REQUEST_CONFLICT' {
    db.exec('BEGIN IMMEDIATE');
    try{
      const known=db.prepare(`SELECT * FROM tori_scene_draft WHERE ${where} AND requestId=?`)
        .get(...identity(scope),requestId) as Row|undefined;
      if(known){db.exec('COMMIT');return known.originRunId===origin&&known.activationEpoch===epoch?binding(known):'REQUEST_CONFLICT';}
      const prior=latest(scope,origin,epoch);
      if(prior&&(!prior.terminal||prior.terminal==='completed')){db.exec('COMMIT');return 'BUSY';}
      const idempotencyKey='scene-draft.'+createHash('sha256').update(JSON.stringify([...identity(scope),origin,requestId,epoch])).digest('hex');
      db.prepare('INSERT INTO tori_scene_draft(actorId,workspaceId,sessionId,threadId,applicationId,releaseVersion,occurrence,originRunId,requestId,idempotencyKey,activationEpoch) VALUES (?,?,?,?,?,?,?,?,?,?,?)')
        .run(...identity(scope),origin,requestId,idempotencyKey,epoch);
      db.exec('COMMIT');
      return byKey(idempotencyKey)!;
    }catch(error){if(db.isTransaction)db.exec('ROLLBACK');throw error;}
  }
  function link(draft:DraftBinding,turnId:string){
    db.prepare('UPDATE tori_scene_draft SET turnId=? WHERE idempotencyKey=? AND terminal IS NULL AND turnId IS NULL')
      .run(turnId,draft.idempotencyKey);
    return byKey(draft.idempotencyKey)?.turnId===turnId;
  }
  function recordStop(draft:DraftBinding,stopKey:string){
    // Accepted native cancellation may reach terminal before the command acknowledgment.
    db.prepare("UPDATE tori_scene_draft SET stopKey=COALESCE(stopKey,?) WHERE idempotencyKey=? AND turnId=? AND (terminal IS NULL OR terminal='cancelled')")
      .run(stopKey,draft.idempotencyKey,draft.turnId);
    return byKey(draft.idempotencyKey);
  }
  function mark(draft:DraftBinding,terminal:NonNullable<DraftBinding['terminal']>,artifact?:{artifactId:string;revision:number}){
    db.prepare('UPDATE tori_scene_draft SET terminal=?,artifactId=?,artifactRevision=? WHERE idempotencyKey=? AND turnId=? AND terminal IS NULL')
      .run(terminal,artifact?.artifactId??null,artifact?.revision??null,draft.idempotencyKey,draft.turnId);
    return byKey(draft.idempotencyKey);
  }
  function linked() {
    return (db.prepare('SELECT * FROM tori_scene_draft WHERE turnId IS NOT NULL AND terminal IS NULL').all() as unknown as Row[]).map(binding);
  }
  return Object.freeze({reserve,latest,link,recordStop,mark,linked,byKey,close:()=>db.close()});
}
