import { createHash, randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';

// Domain storage only. The installed host authenticates and resolves this scope
// before invoking a port; a browser-supplied workspace/actor is never authority.
export type SceneArtifactScope = Readonly<{actorId:string;workspaceId:string;sessionId:string}>;
export type SceneArtifactDraft = SceneArtifactScope & Readonly<{
  originRunId:string;agentTurnId:string;receiptId:string;text:string;
}>;
export type SceneArtifactError = 'ARTIFACT_INVALID' | 'ARTIFACT_DENIED' | 'ARTIFACT_CONFLICT'
  | 'ARTIFACT_REQUEST_CONFLICT' | 'ARTIFACT_UNAVAILABLE';
export type SceneArtifactRefusal = Readonly<{ok:false;code:SceneArtifactError}>;
export type SceneArtifactWrite = Readonly<{ok:true;artifactId:string;revision:number}>;
export type SceneArtifactObservation = Readonly<{ok:true;enabled:boolean;cursor:number}>;
export type SceneArtifactView = Readonly<{
  id:string;title:string;type:'tori.scene-brief';revision:number;headRevision:number;
  parentRevision:number|null;content:string;sha256:string;savedAt:string;
  history:readonly Readonly<{revision:number;savedAt:string}>[];
  observing:boolean; observationCursor:number;
}>;
export type SceneArtifactChanges = Readonly<{ok:true;cursor:number;event?:Readonly<{
  eventId:string;artifactId:string;revision:number;
}>}>;

type ArtifactRow = {id:string;head:number;turn_id:string;origin_run_id:string;};
type RevisionRow = {revision:number;parent:number|null;body:Uint8Array;hash:string;created_at:string;receipt_id:string;author:string;};
type WatchRow = {enabled:0|1;floor:number;};
const scopeArgs = (s:SceneArtifactScope) => [s.actorId,s.workspaceId,s.sessionId] as const;
const denied = {ok:false,code:'ARTIFACT_DENIED'} as const;
const invalid = {ok:false,code:'ARTIFACT_INVALID'} as const;
const conflict = {ok:false,code:'ARTIFACT_CONFLICT'} as const;
const requestConflict = {ok:false,code:'ARTIFACT_REQUEST_CONFLICT'} as const;
export const validSceneArtifactId = (x:unknown):x is string =>
  typeof x==='string'&&/^[A-Za-z0-9._:-]{1,128}$/.test(x);
export const validSceneArtifactRevision = (x:unknown):x is number =>
  typeof x==='number'&&Number.isSafeInteger(x)&&x>0;
export const validSceneArtifactContent = (x:unknown):x is string => typeof x==='string'&&x.isWellFormed()&&x.trim().length>0;
const hash = (text:string) => createHash('sha256').update(text,'utf8').digest('hex');

export function openSceneArtifactStore(path:string, options:{now?:()=>number} = {}){
  const db = new DatabaseSync(path);
  const now = options.now??Date.now;
  const decode=(body:Uint8Array)=>Buffer.from(body).toString('utf8');
  try {
    db.exec(
      'PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;'+
      'CREATE TABLE IF NOT EXISTS tori_scene_artifact ('+
        'id TEXT PRIMARY KEY, actor_id TEXT NOT NULL, workspace_id TEXT NOT NULL, session_id TEXT NOT NULL,'+
        'origin_run_id TEXT NOT NULL, turn_id TEXT NOT NULL, head INTEGER NOT NULL,'+
        'UNIQUE(actor_id,workspace_id,session_id,turn_id));'+
      'CREATE INDEX IF NOT EXISTS tori_scene_artifact_by_run ON tori_scene_artifact(actor_id,workspace_id,session_id,origin_run_id);'+
      'CREATE TABLE IF NOT EXISTS tori_scene_artifact_revision ('+
        'artifact_id TEXT NOT NULL REFERENCES tori_scene_artifact(id), revision INTEGER NOT NULL, parent INTEGER,'+
        'body BLOB NOT NULL, hash TEXT NOT NULL, schema_version INTEGER NOT NULL CHECK(schema_version=1),'+
        'created_at TEXT NOT NULL, receipt_id TEXT NOT NULL, author TEXT NOT NULL,'+
        'PRIMARY KEY(artifact_id,revision),FOREIGN KEY(artifact_id,parent) REFERENCES tori_scene_artifact_revision(artifact_id,revision));'+
      'CREATE TABLE IF NOT EXISTS tori_scene_artifact_event ('+
        'artifact_id TEXT NOT NULL, revision INTEGER NOT NULL, event_id TEXT UNIQUE NOT NULL,'+
        'PRIMARY KEY(artifact_id,revision),FOREIGN KEY(artifact_id,revision) REFERENCES tori_scene_artifact_revision(artifact_id,revision));'+
      'CREATE TABLE IF NOT EXISTS tori_scene_artifact_watch ('+
        'artifact_id TEXT PRIMARY KEY REFERENCES tori_scene_artifact(id), enabled INTEGER NOT NULL CHECK(enabled IN(0,1)), floor INTEGER NOT NULL);'+
      'CREATE TABLE IF NOT EXISTS tori_scene_artifact_command ('+
        'artifact_id TEXT NOT NULL REFERENCES tori_scene_artifact(id), request_id TEXT NOT NULL, fingerprint TEXT NOT NULL,'+
        'revision INTEGER NOT NULL, PRIMARY KEY(artifact_id,request_id));'+
      'CREATE TABLE IF NOT EXISTS tori_scene_artifact_watch_command ('+
        'artifact_id TEXT NOT NULL REFERENCES tori_scene_artifact(id), request_id TEXT NOT NULL, enabled INTEGER NOT NULL,'+
        'cursor INTEGER NOT NULL, PRIMARY KEY(artifact_id,request_id));'
    );
  } catch(error){db.close();throw error;}
  function tx<T>(operation:()=>T):T {
    db.exec('BEGIN IMMEDIATE');
    try {const result=operation();db.exec('COMMIT');return result;}
    catch(error){try{db.exec('ROLLBACK');}catch{/* original error wins */}throw error;}
  }
  function find(scope:SceneArtifactScope,id:string){
    return db.prepare('SELECT id,head,turn_id,origin_run_id FROM tori_scene_artifact WHERE actor_id=? AND workspace_id=? AND session_id=? AND id=?')
      .get(...scopeArgs(scope),id) as ArtifactRow|undefined;
  }
  function revision(artifactId:string,n:number){
    return db.prepare('SELECT revision,parent,body,hash,created_at,receipt_id,author FROM tori_scene_artifact_revision WHERE artifact_id=? AND revision=?')
      .get(artifactId,n) as RevisionRow|undefined;
  }
  function watch(artifactId:string){
    return db.prepare('SELECT enabled,floor FROM tori_scene_artifact_watch WHERE artifact_id=?').get(artifactId) as WatchRow|undefined;
  }
  function record(artifactId:string,number:number,parent:number|null,content:string,receiptId:string,author:string){
    db.prepare('INSERT INTO tori_scene_artifact_revision VALUES(?,?,?,?,?,1,?,?,?)')
      .run(artifactId,number,parent,Buffer.from(content,'utf8'),hash(content),new Date(now()).toISOString(),receiptId,author);
    db.prepare('INSERT INTO tori_scene_artifact_event VALUES(?,?,?)').run(artifactId,number,randomUUID());
  }
  function commitDraft(input:SceneArtifactDraft):SceneArtifactWrite|SceneArtifactRefusal {
    if(![input.originRunId,input.agentTurnId,input.receiptId].every(validSceneArtifactId)||
       !validSceneArtifactContent(input.text))return invalid;
    return tx(()=>{
      const old=db.prepare('SELECT id,head,turn_id,origin_run_id FROM tori_scene_artifact WHERE actor_id=? AND workspace_id=? AND session_id=? AND turn_id=?')
        .get(...scopeArgs(input),input.agentTurnId) as ArtifactRow|undefined;
      if(old){
        const first=revision(old.id,1);
        if(!first||old.origin_run_id!==input.originRunId||first.receipt_id!==input.receiptId||decode(first.body)!==input.text)return requestConflict;
        return {ok:true,artifactId:old.id,revision:1};
      }
      const id=randomUUID();
      db.prepare('INSERT INTO tori_scene_artifact VALUES(?,?,?,?,?,?,1)')
        .run(id,...scopeArgs(input),input.originRunId,input.agentTurnId);
      record(id,1,null,input.text,input.receiptId,'agent:'+input.agentTurnId);
      return {ok:true,artifactId:id,revision:1};
    });
  }
  function read(scope:SceneArtifactScope,id:string,at?:number):{ok:true;artifact:SceneArtifactView}|SceneArtifactRefusal{
    if(!validSceneArtifactId(id)||(at!==undefined&&!validSceneArtifactRevision(at)))return invalid;
    // One snapshot for read + head + history; other connections may write independently.
    db.exec('BEGIN');
    try{
      const artifact=find(scope,id);
      const row=artifact&&revision(id,at??artifact.head);
      if(!artifact||!row){db.exec('COMMIT');return denied;}
      const history=(db.prepare('SELECT revision,created_at FROM tori_scene_artifact_revision WHERE artifact_id=? ORDER BY revision DESC')
        .all(id) as {revision:number;created_at:string}[]).map(r=>({revision:r.revision,savedAt:r.created_at}));
      const preference=watch(id);
      const answer={ok:true,artifact:{id,title:'Scene brief',type:'tori.scene-brief',revision:row.revision,headRevision:artifact.head,
        parentRevision:row.parent,content:decode(row.body),sha256:row.hash,savedAt:row.created_at,history,
        observing:preference?.enabled===1,observationCursor:preference?.floor??artifact.head}} as const;
      db.exec('COMMIT');return answer;
    }catch(error){try{db.exec('ROLLBACK');}catch{/* original error wins */}throw error;}
  }
  function findForRun(scope:SceneArtifactScope,originRunId:string):SceneArtifactWrite|SceneArtifactRefusal {
    if(!validSceneArtifactId(originRunId))return invalid;
    const row=db.prepare('SELECT id,head FROM tori_scene_artifact WHERE actor_id=? AND workspace_id=? AND session_id=? AND origin_run_id=? ORDER BY rowid DESC LIMIT 1')
      .get(...scopeArgs(scope),originRunId) as {id:string;head:number}|undefined;
    return row ? {ok:true,artifactId:row.id,revision:row.head}:denied;
  }
  function save(scope:SceneArtifactScope,input:{artifactId:string;baseRevision:number;content:string;requestId:string},receiptId:string):
    SceneArtifactWrite|SceneArtifactRefusal {
    const {artifactId:id,baseRevision:base,content,requestId}=input;
    if(!validSceneArtifactId(id)||!validSceneArtifactId(requestId)||!validSceneArtifactId(receiptId)||
       !validSceneArtifactRevision(base)||!validSceneArtifactRevision(base+1)||!validSceneArtifactContent(content))return invalid;
    return tx(()=>{
      const artifact=find(scope,id);
      if(!artifact)return denied;
      const fingerprint=hash(JSON.stringify([base,content]));
      const replay=db.prepare('SELECT fingerprint,revision FROM tori_scene_artifact_command WHERE artifact_id=? AND request_id=?')
        .get(id,requestId) as {fingerprint:string;revision:number}|undefined;
      if(replay)return replay.fingerprint===fingerprint ? {ok:true,artifactId:id,revision:replay.revision}:requestConflict;
      if(artifact.head!==base)return conflict;
      const changed=db.prepare('UPDATE tori_scene_artifact SET head=? WHERE id=? AND actor_id=? AND workspace_id=? AND session_id=? AND head=?')
        .run(base+1,id,...scopeArgs(scope),base);
      if(changed.changes!==1)return conflict;
      record(id,base+1,base,content,receiptId,'actor:'+scope.actorId);
      db.prepare('INSERT INTO tori_scene_artifact_command VALUES(?,?,?,?)').run(id,requestId,fingerprint,base+1);
      return {ok:true,artifactId:id,revision:base+1};
    });
  }
  function observe(scope:SceneArtifactScope,id:string,enabled:boolean,requestId:string):SceneArtifactObservation|SceneArtifactRefusal {
    if(!validSceneArtifactId(id)||typeof enabled!=='boolean'||!validSceneArtifactId(requestId))return invalid;
    return tx(()=>{
      const artifact=find(scope,id);
      if(!artifact)return denied;
      const key=enabled?1:0;
      const replay=db.prepare('SELECT enabled,cursor FROM tori_scene_artifact_watch_command WHERE artifact_id=? AND request_id=?')
        .get(id,requestId) as {enabled:number;cursor:number}|undefined;
      if(replay)return replay.enabled===key?{ok:true,enabled,cursor:replay.cursor}:requestConflict;
      const prior=watch(id);
      const cursor=prior?.enabled===key?prior.floor:artifact.head;
      if(prior?.enabled!==key)db.prepare('INSERT INTO tori_scene_artifact_watch VALUES(?,?,?) ON CONFLICT(artifact_id) DO UPDATE SET enabled=excluded.enabled,floor=excluded.floor')
        .run(id,key,cursor);
      db.prepare('INSERT INTO tori_scene_artifact_watch_command VALUES(?,?,?,?)').run(id,requestId,key,cursor);
      return {ok:true,enabled,cursor};
    });
  }
  function changes(scope:SceneArtifactScope,id:string,cursor:number):SceneArtifactChanges|SceneArtifactRefusal{
    if(!validSceneArtifactId(id)||!Number.isSafeInteger(cursor)||cursor<0)return invalid;
    // A single statement checks scope and opt-in and sees only committed state.
    const row=db.prepare('SELECT a.head,w.floor,e.event_id,e.revision FROM tori_scene_artifact a '+
      'JOIN tori_scene_artifact_watch w ON w.artifact_id=a.id AND w.enabled=1 '+
      'LEFT JOIN tori_scene_artifact_event e ON e.artifact_id=a.id AND e.revision=a.head AND e.revision>MAX(?,w.floor) '+
      'WHERE a.actor_id=? AND a.workspace_id=? AND a.session_id=? AND a.id=?')
      .get(cursor,...scopeArgs(scope),id) as {head:number;floor:number;event_id:string|null;revision:number|null}|undefined;
    if(!row)return denied;
    if(cursor>row.head)return invalid;
    return {ok:true,cursor:row.head,...(row.event_id&&row.revision?{event:{eventId:row.event_id,artifactId:id,revision:row.revision}}:{})};
  }
  function latest(scope:SceneArtifactScope):SceneArtifactWrite|SceneArtifactRefusal {
    const row=db.prepare('SELECT id,head FROM tori_scene_artifact WHERE actor_id=? AND workspace_id=? AND session_id=? ORDER BY rowid DESC LIMIT 1')
      .get(...scopeArgs(scope)) as {id:string;head:number}|undefined;
    return row?{ok:true,artifactId:row.id,revision:row.head}:denied;
  }
  return Object.freeze({commitDraft,read,findForRun,latest,save,observe,changes,close(){db.close();}});
}
