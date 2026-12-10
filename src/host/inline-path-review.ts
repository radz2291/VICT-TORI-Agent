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
  if(!db.prepare('PRAGMA table_info(intent)').all().some(column=>column.name==='physical_parent_id'))
    db.exec('ALTER TABLE intent ADD COLUMN physical_parent_id TEXT');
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
        const intents=db.prepare('SELECT source_id,child_id,COALESCE(physical_parent_id,source_id) as parent_id FROM intent WHERE session_id=?').all(sessionId);
        const checked=new Set(memberIds), children=new Map<string,string>();
        if(!checked.has(rootId)||!selected||!checked.has(selected))throw denied();
        for(const {source_id,child_id,parent_id} of intents){
          if(typeof source_id!=='string'||typeof child_id!=='string'||!checked.has(source_id)||!checked.has(child_id)||
            typeof parent_id!=="string"||!checked.has(parent_id)||child_id===rootId||child_id===source_id||child_id===parent_id||children.has(child_id))throw denied();
          children.set(child_id,parent_id);
        }
        if(children.size!==checked.size-1)throw denied();
        db.exec('COMMIT');
        return Object.freeze(memberIds.map(id=>Object.freeze({id,parentId:id===rootId?null:children.get(id)!})));
      }catch(error){db.exec('ROLLBACK');throw error;}
    },
    /** Qualifying owner command only: this removes app locators/intent digests, never native history. */
    eraseArchivedMembership(scope:{sessionId:string;rootConversationId:string;expectedConversationIds:readonly string[]},verifyFence:()=>boolean){
      const sessionId=key(scope.sessionId),root=key(scope.rootConversationId);
      const expected=[...scope.expectedConversationIds].map(key).sort();
      if(!expected.includes(root)||new Set(expected).size!==expected.length)throw denied();
      db.exec('BEGIN IMMEDIATE');
      try{
        if(verifyFence()!==true)throw denied();
        const actual=db.prepare('SELECT id FROM path WHERE session_id=? ORDER BY id').all(sessionId).map(row=>String(row.id));
        const selected=active(sessionId);
        const intents=db.prepare('SELECT source_id,child_id,COALESCE(physical_parent_id,source_id) AS parent_id FROM intent WHERE session_id=?').all(sessionId);
        if(actual.length===0){
          if(selected||intents.length||expected.some(id=>sessionFor(id)!==undefined))throw denied();
          db.exec('COMMIT');return {deleted:false};
        }
        if(actual.length!==expected.length||actual.some((id,i)=>id!==expected[i])||!selected||!expected.includes(selected))throw denied();
        const parents=new Map<string,string>();
        for(const row of intents){
          if(typeof row.source_id!=='string'||typeof row.child_id!=='string'||!expected.includes(row.source_id)||
            typeof row.parent_id!=='string'||!expected.includes(row.parent_id)||!expected.includes(row.child_id)||row.child_id===root||row.child_id===row.source_id||row.child_id===row.parent_id||parents.has(row.child_id))throw denied();
          parents.set(row.child_id,row.parent_id);
        }
        if(parents.size!==expected.length-1)throw denied();
        for(const id of expected){
          const seen=new Set<string>();
          let at=id;
          while(at!==root){
            const parent=parents.get(at);
            if(!parent||seen.has(at))throw denied();
            seen.add(at);at=parent;
          }
        }
        // Detect unowned references rather than erasing records that another live app session depends on.
        if(expected.some(id=>db.prepare('SELECT 1 FROM active WHERE path_id=? AND session_id<>?').get(id,sessionId)||
          db.prepare('SELECT 1 FROM intent WHERE (source_id=? OR child_id=? OR physical_parent_id=?) AND session_id<>?').get(id,id,id,sessionId)))throw denied();
        db.prepare('DELETE FROM intent WHERE session_id=?').run(sessionId);
        db.prepare('DELETE FROM active WHERE session_id=?').run(sessionId);
        if(db.prepare('DELETE FROM path WHERE session_id=?').run(sessionId).changes!==expected.length)throw denied();
        db.exec('COMMIT');return {deleted:true};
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
    editOrigin(sessionId:string,pathId:string){
      if(!own(sessionId,pathId))throw denied();
      const row=db.prepare('SELECT source_id,anchor_id FROM intent WHERE session_id=? AND child_id=?').get(sessionId,pathId);
      if(!row)return undefined;
      if(typeof row.source_id!=='string'||typeof row.anchor_id!=='string'||!own(sessionId,row.source_id))throw denied();
      return Object.freeze({sourceId:row.source_id,anchorId:row.anchor_id});
    },
    finish(sessionId:string,requestId:string,pathId:string,physicalParent?:string){
      db.exec('BEGIN IMMEDIATE');
      try{
        if(physicalParent!==undefined&&(!own(sessionId,physicalParent)||physicalParent===pathId))throw denied();
        attach(sessionId,pathId);
        if(db.prepare('UPDATE intent SET child_id=?,physical_parent_id=COALESCE(physical_parent_id,?) WHERE session_id=? AND request_id=? AND (child_id IS NULL OR child_id=?) AND (physical_parent_id IS NULL OR physical_parent_id=?)')
          .run(pathId,physicalParent??null,sessionId,requestId,pathId,physicalParent??null).changes!==1)throw denied();
        select(sessionId,pathId);
        db.exec('COMMIT');
      }catch(error){db.exec('ROLLBACK');throw error;}
    },
    close(){db.close();},
  };
}
