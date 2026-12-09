import { createHash } from 'node:crypto';
import { lstatSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const denied=()=>new Error('TORI_VERSION_SCOPE_DENIED');
function key(value:string){if(typeof value!=='string'||!value||/[\u0000-\u001f\u007f]/u.test(value))throw denied();return value;}
/** Review-only membership, selected cursor and replay intent. No transcript, no
 * parent graph and no run authority: those remain with Mastra/VICT. */
export function openInlinePaths(directory:string){
  const path=join(directory,'inline-native-paths.review.sqlite');
  const file=lstatSync(path,{throwIfNoEntry:false});
  if(file&&(!file.isFile()||file.isSymbolicLink()))throw denied();
  const db=new DatabaseSync(path);
  db.exec(`CREATE TABLE IF NOT EXISTS path(id TEXT PRIMARY KEY,session_id TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS active(session_id TEXT PRIMARY KEY,path_id TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS intent(session_id TEXT NOT NULL,request_id TEXT NOT NULL,
      source_id TEXT NOT NULL,anchor_id TEXT NOT NULL, digest TEXT NOT NULL,child_id TEXT,
      PRIMARY KEY(session_id,request_id));`);
  const sessionFor=(pathId:string)=>(db.prepare('SELECT session_id AS sessionId FROM path WHERE id=?')
    .get(key(pathId)) as {sessionId?:string}|undefined)?.sessionId;
  const active=(sessionId:string)=>(db.prepare('SELECT path_id AS id FROM active WHERE session_id=?')
    .get(key(sessionId)) as {id?:string}|undefined)?.id;
  const own=(sessionId:string,pathId:string)=>sessionFor(pathId)===sessionId;
  function attach(sessionId:string,pathId:string){
    db.prepare('INSERT OR IGNORE INTO path VALUES (?,?)').run(key(pathId),key(sessionId));
    if(!own(sessionId,pathId))throw denied();
  }
  function select(sessionId:string,pathId:string){
    if(!own(sessionId,pathId))throw denied();
    db.prepare('INSERT INTO active VALUES (?,?) ON CONFLICT(session_id) DO UPDATE SET path_id=excluded.path_id')
      .run(sessionId,pathId);
  }
  const digest=(text:string)=>createHash('sha256').update(text).digest('hex');
  return {
    root(sessionId:string,pathId:string){attach(sessionId,pathId);if(!active(sessionId))select(sessionId,pathId);},
    sessionFor,active,select,own,
    list(sessionId:string){return db.prepare('SELECT id FROM path WHERE session_id=? ORDER BY rowid').all(key(sessionId)).map(row=>String(row.id));},
    archivedMembership(sessionId:string,rootId:string){
      db.exec('BEGIN');
      try{
        key(sessionId); key(rootId);
        const memberIds=db.prepare('SELECT id FROM path WHERE session_id=? ORDER BY id').all(sessionId).map(row=>String(row.id));
        const selected=active(sessionId);
        const intents=db.prepare('SELECT source_id,child_id FROM intent WHERE session_id=?').all(sessionId);
        const checked=new Set(memberIds), children=new Map<string,string>();
        if(!checked.has(rootId)||!selected||!checked.has(selected))throw denied();
        for(const {source_id,child_id} of intents){
          if(typeof source_id!=='string'||typeof child_id!=='string'||!checked.has(source_id)||!checked.has(child_id)||
            child_id===rootId||child_id===source_id||children.has(child_id))throw denied();
          children.set(child_id,source_id);
        }
        if(children.size!==checked.size-1)throw denied();
        db.exec('COMMIT');
        return Object.freeze(memberIds.map(id=>Object.freeze({id,parentId:id===rootId?null:children.get(id)!})));
      }catch(error){db.exec('ROLLBACK');throw error;}
    },
    begin(sessionId:string,input:{requestId:string;sourceId:string;anchorId:string;text:string}){
      if(!own(sessionId,input.sourceId)||!input.text.trim())throw denied();
      const requested=digest(input.text), requestId=key(input.requestId), anchorId=key(input.anchorId);
      const existing=db.prepare('SELECT source_id,anchor_id,digest,child_id FROM intent WHERE session_id=? AND request_id=?')
        .get(sessionId,requestId);
      if(existing){
        if(existing.source_id!==input.sourceId||existing.anchor_id!==anchorId||existing.digest!==requested)throw denied();
        const selected=active(sessionId);
        if(selected!==input.sourceId&&selected!==existing.child_id)throw denied();
        return {childId:typeof existing.child_id==='string'?existing.child_id:undefined};
      }
      if(active(sessionId)!==input.sourceId)throw denied();
      db.prepare('INSERT INTO intent(session_id,request_id,source_id,anchor_id,digest) VALUES(?,?,?,?,?)')
        .run(sessionId,requestId,input.sourceId,anchorId,requested);
      return {};
    },
    finish(sessionId:string,requestId:string,pathId:string){
      db.exec('BEGIN IMMEDIATE');
      try{
        attach(sessionId,pathId);
        if(db.prepare('UPDATE intent SET child_id=? WHERE session_id=? AND request_id=? AND (child_id IS NULL OR child_id=?)')
          .run(pathId,sessionId,requestId,pathId).changes!==1)throw denied();
        select(sessionId,pathId);
        db.exec('COMMIT');
      }catch(error){db.exec('ROLLBACK');throw error;}
    },
    close(){db.close();},
  };
}
