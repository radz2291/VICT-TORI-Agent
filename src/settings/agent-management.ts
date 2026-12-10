import {randomUUID} from 'node:crypto';
import type {DatabaseSync} from 'node:sqlite';
import {SettingsError} from './owner-settings.ts';

export type CustomAgent = {id:string;title:string;revision:number;status:'active'|'archived';builtin:false};
export type AgentMutation =
  | {action:'create';title:string;instructions:string;requestId:string}
  | {action:'rename';id:string;revision:number;title:string}
  | {action:'archive'|'restore';id:string;revision:number}
  | {action:'delete';id:string;revision:number;confirmation:string};
const invalid=()=>new SettingsError('TORI_SETTINGS_INVALID');
const stale=()=>new SettingsError('TORI_SETTINGS_STALE');
function name(value:string){
  if(typeof value!=='string'||!value.trim()||value.length>120||/[\u0000-\u001f\u007f]/u.test(value))throw invalid();
  return value.trim();
}
function text(value:string){
  if(typeof value!=='string'||value.includes('\0')||value.length>32768)throw invalid();
  return value;
}
export function openAgentManagement(db:DatabaseSync,scope:string){
  db.exec(`
    PRAGMA secure_delete=ON;
    CREATE TABLE IF NOT EXISTS tori_custom_agent (
      scope TEXT NOT NULL,id TEXT NOT NULL,title TEXT NOT NULL,revision INTEGER NOT NULL,
      status TEXT NOT NULL CHECK(status IN ('active','archived')),draft TEXT NOT NULL,applied INTEGER NOT NULL,
      PRIMARY KEY(scope,id)
    ) STRICT;
    CREATE TABLE IF NOT EXISTS tori_custom_agent_instruction (
      scope TEXT NOT NULL,id TEXT NOT NULL,revision INTEGER NOT NULL,instructions TEXT NOT NULL,
      PRIMARY KEY(scope,id,revision)
    ) STRICT;
    CREATE TABLE IF NOT EXISTS tori_custom_agent_creation (
      scope TEXT NOT NULL,request_id TEXT NOT NULL,PRIMARY KEY(scope,request_id)
    ) STRICT;
    CREATE TABLE IF NOT EXISTS tori_custom_agent_tombstone (
      scope TEXT NOT NULL,id TEXT NOT NULL,PRIMARY KEY(scope,id)
    ) STRICT;
    CREATE TABLE IF NOT EXISTS tori_custom_agent_attribution (
      scope TEXT NOT NULL,id TEXT NOT NULL,activation TEXT NOT NULL,profile_version TEXT NOT NULL,title TEXT NOT NULL,
      PRIMARY KEY(scope,id,activation,profile_version)
    ) STRICT;
  `);
  function tx<T>(work:()=>T){
    db.exec('BEGIN IMMEDIATE');
    try{const outcome=work();db.exec('COMMIT');return outcome;}
    catch(error){db.exec('ROLLBACK');throw error;}
  }
  const get=(id:string)=>db.prepare('SELECT id,title,revision,status,draft,applied FROM tori_custom_agent WHERE scope=? AND id=?')
    .get(scope,id) as unknown as (Omit<CustomAgent,'builtin'>&{draft:string;applied:number})|undefined;
  function metadata({id,title,revision,status}:NonNullable<ReturnType<typeof get>>):CustomAgent{
    return {id,title,revision,status,builtin:false};
  }
  const read=(id:string)=>{const row=get(id);return row&&metadata(row);};
  function current(id:string,revision?:number){
    const row=get(id);
    if(!row)throw invalid();
    if(revision!==undefined&&row.revision!==revision)throw stale();
    return row;
  }
  return {
    read,
    list:()=>db.prepare('SELECT id,title,revision,status FROM tori_custom_agent WHERE scope=? ORDER BY title,id')
      .all(scope).map(row=>metadata(row as unknown as NonNullable<ReturnType<typeof get>>)),
    mutate(command:AgentMutation){
      return tx(()=>{
        if(command.action==='create'){
          if(!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/u.test(command.requestId))throw invalid();
          if(!db.prepare('INSERT INTO tori_custom_agent_creation VALUES (?,?) ON CONFLICT DO NOTHING')
            .run(scope,command.requestId).changes)return;
          let id:string;
          do{id='tori.custom.'+randomUUID();}
          while(get(id)||db.prepare('SELECT 1 FROM tori_custom_agent_tombstone WHERE scope=? AND id=?').get(scope,id));
          const title=name(command.title), instructions=text(command.instructions);
          db.prepare("INSERT INTO tori_custom_agent VALUES(?,?,?,1,'active',?,1)").run(scope,id,title,instructions);
          db.prepare('INSERT INTO tori_custom_agent_instruction VALUES(?,?,1,?)').run(scope,id,instructions);
          return;
        }
        const row=current(command.id,command.revision);
        if(command.action==='rename'){
          db.prepare('UPDATE tori_custom_agent SET title=?,revision=revision+1 WHERE scope=? AND id=?').run(name(command.title),scope,row.id);
        }else if(command.action==='archive'||command.action==='restore'){
          if(row.status===(command.action==='archive'?'archived':'active'))throw invalid();
          db.prepare('UPDATE tori_custom_agent SET status=?,revision=revision+1 WHERE scope=? AND id=?')
            .run(command.action==='archive'?'archived':'active',scope,row.id);
        }else if(command.action==='delete'){
          if(row.status!=='archived'||command.confirmation!==row.title)throw invalid();
          db.prepare('INSERT INTO tori_custom_agent_tombstone VALUES (?,?)').run(scope,row.id);
          db.prepare('DELETE FROM tori_custom_agent_instruction WHERE scope=? AND id=?').run(scope,row.id);
          db.prepare('DELETE FROM tori_custom_agent WHERE scope=? AND id=?').run(scope,row.id);
        }
      });
    },
    instructions(id:string,guard:()=>void){
      function view(){
        const row=current(id);
        const applied=db.prepare('SELECT instructions FROM tori_custom_agent_instruction WHERE scope=? AND id=? AND revision=?')
          .get(scope,id,row.applied);
        return {revision:row.revision,instructions:row.draft,appliedInstructionsRevision:row.applied,
          draftApplied:applied?.instructions===row.draft};
      }
      return {
        async view(){return view();},
        async setInstructions(revision:number,instructions:string){
          return tx(()=>{guard();current(id,revision);
            db.prepare('UPDATE tori_custom_agent SET draft=?,revision=revision+1 WHERE scope=? AND id=?')
              .run(text(instructions),scope,id);
            return view();
          });
        },
        async applyInstructions(revision:number){
          return tx(()=>{guard();const row=current(id,revision);const next=revision+1;
            db.prepare('INSERT INTO tori_custom_agent_instruction VALUES(?,?,?,?)').run(scope,id,next,row.draft);
            db.prepare('UPDATE tori_custom_agent SET applied=?,revision=? WHERE scope=? AND id=?').run(next,next,scope,id);
            return view();
          });
        },
        async readAppliedInstructions(revision:number){
          const head=current(id);
          if(head.applied!==revision)throw stale();
          const row=db.prepare('SELECT instructions FROM tori_custom_agent_instruction WHERE scope=? AND id=? AND revision=?')
            .get(scope,id,revision);
          if(typeof row?.instructions!=='string')throw invalid();
          return {revision,text:row.instructions};
        },
      };
    },
    rememberAuthor(id:string,activation:string,version:string,title:string){
      db.prepare('INSERT INTO tori_custom_agent_attribution VALUES (?,?,?,?,?) ON CONFLICT DO NOTHING')
        .run(scope,id,activation,version,title);
      if(this.author(id,activation,version)!==title)throw invalid();
    },
    executionAuthor(activation:string,version:string){
      const row=db.prepare('SELECT title FROM tori_custom_agent_attribution WHERE scope=? AND activation=? AND profile_version=?')
        .get(scope,activation,version);
      return typeof row?.title==='string'?row.title:undefined;
    },
    author(id:string,activation:string,version:string){
      const row=db.prepare('SELECT title FROM tori_custom_agent_attribution WHERE scope=? AND id=? AND activation=? AND profile_version=?')
        .get(scope,id,activation,version);
      return typeof row?.title==='string'?row.title:undefined;
    },
  };
}
