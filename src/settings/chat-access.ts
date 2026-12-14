import type {DatabaseSync} from 'node:sqlite';
import type {ChatAccessChange,ChatAccessKind} from '../browser/chat-access-port.ts';

export function openChatAccess(db:DatabaseSync,workspaceId:string,actorId:string) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS tori_chat_access (
      workspace TEXT NOT NULL, actor TEXT NOT NULL, revision INTEGER NOT NULL,
      PRIMARY KEY(workspace,actor)
    ) STRICT;
    CREATE TABLE IF NOT EXISTS tori_chat_access_assignment (
      workspace TEXT NOT NULL, actor TEXT NOT NULL, agent TEXT NOT NULL,
      kind TEXT NOT NULL CHECK(kind IN ('tool','skill')), id TEXT NOT NULL,
      enabled INTEGER NOT NULL CHECK(enabled IN (0,1)),
      PRIMARY KEY(workspace,actor,agent,kind,id)
    ) STRICT
  `);
  const head=db.prepare('SELECT revision FROM tori_chat_access WHERE workspace=? AND actor=?');
  const read=db.prepare(`SELECT enabled FROM tori_chat_access_assignment
    WHERE workspace=? AND actor=? AND agent=? AND kind=? AND id=?`);
  const assign=db.prepare(`INSERT INTO tori_chat_access_assignment VALUES (?,?,?,?,?,?)
    ON CONFLICT(workspace,actor,agent,kind,id) DO UPDATE SET enabled=excluded.enabled`);
  const advance=db.prepare(`INSERT INTO tori_chat_access VALUES (?,?,1)
    ON CONFLICT(workspace,actor) DO UPDATE SET revision=revision+1`);
  const revision=()=>Number(head.get(workspaceId,actorId)?.revision??0);
  return {
    revision,
    permits(kind:ChatAccessKind,agentId:string,id:string,defaultAssigned:boolean){
      const entry=read.get(workspaceId,actorId,agentId,kind,id);
      return entry ? entry.enabled===1 : defaultAssigned;
    },
    set(command:ChatAccessChange){
      db.exec('BEGIN IMMEDIATE');
      try{
        if(command.revision!==revision()) {
          db.exec('ROLLBACK');
          return false;
        }
        assign.run(workspaceId,actorId,command.agentId,command.kind,command.id,Number(command.enabled));
        advance.run(workspaceId,actorId);
        db.exec('COMMIT');
        return true;
      }catch(error){
        if(db.isTransaction)db.exec('ROLLBACK');
        throw error;
      }
    },
  };
}
