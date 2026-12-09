import type {DatabaseSync} from 'node:sqlite';

// Structural host port for the opt-in VICT Control candidate. Keeping this in
// Tori lets the default app continue to use the unchanged package lock.
type Target=Readonly<{actorId:string;workspaceId:string;chatId:string;conversationId:string;
  archiveRevision:number;releaseVersion:string;lineageRevision:string}>;
type Grant=Readonly<{receiptId:string;expiresAt:number;target:Target}>;
type Fence=Readonly<{receiptId:string;target:Target;state:'deleting'|'deleted'}>;
export type ConversationDeletionQualification=Readonly<{
  /** Host-only authority. No record requests these values from the browser. */
  capture(scope:Readonly<{actorId:string;workspaceId:string;chatId:string;threadId:string}>):
    Readonly<{releaseVersion:string;lineageRevision:string;status:'leaf'|'unknown'|'referenced';busy:boolean}>|undefined;
  /** Verify exclusive native branch authority against the already fenced target. */
  hasExclusiveLeaf(fence:Fence):boolean;
  /** Whether actual control and memory deletion facilities are installed. */
  canErase(target:Target):boolean;
}>;

const noTarget=()=>new Error('TORI_CONVERSATION_ERASURE_SCOPE_DENIED');

export function hasConversationDeletionFence(db:DatabaseSync,sessionId:string):boolean {
  return !!db.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name='tori_conversation_deletion_fence'").get()
    &&!!db.prepare('SELECT 1 FROM tori_conversation_deletion_fence WHERE chat_id=?').get(sessionId);
}

/** Qualification-only factory. The ordinary product does not call this. */
export function createConversationDeletionAuthority(db:DatabaseSync,owner:string,host:ConversationDeletionQualification) {
  db.exec(`PRAGMA journal_mode=WAL; PRAGMA secure_delete=ON;
    CREATE TABLE IF NOT EXISTS tori_conversation_deletion_grant (
      receipt TEXT PRIMARY KEY, expires INTEGER NOT NULL, data TEXT NOT NULL
    ) STRICT;
    CREATE TABLE IF NOT EXISTS tori_conversation_deletion_fence (
      receipt TEXT PRIMARY KEY, chat_id TEXT NOT NULL UNIQUE, conversation_id TEXT NOT NULL UNIQUE,
      state TEXT NOT NULL CHECK (state IN ('deleting','deleted')), target TEXT NOT NULL
    ) STRICT;`);
  function transaction<T>(fn:()=>T):T {
    db.exec('BEGIN IMMEDIATE');
    try {const result=fn();db.exec('COMMIT');return result;}
    catch(error){db.exec('ROLLBACK');throw error;}
  }
  function fromRow(row:Record<string,unknown>|undefined):Fence|undefined{
    return row ? {receiptId:String(row.receipt),state:row.state==='deleted'?'deleted':'deleting',
      target:JSON.parse(String(row.target)) as Target}:undefined;
  }
  const readFence=(receiptId:string)=>fromRow(db.prepare('SELECT * FROM tori_conversation_deletion_fence WHERE receipt=?').get(receiptId));
  function readTargetFence(target:Target) {
    return fromRow(db.prepare('SELECT * FROM tori_conversation_deletion_fence WHERE chat_id=? OR conversation_id=?')
      .get(target.chatId,target.conversationId));
  }
  function same(a:Target,b:Target){
    return a.actorId===b.actorId&&a.workspaceId===b.workspaceId&&a.chatId===b.chatId&&a.conversationId===b.conversationId&&
      a.archiveRevision===b.archiveRevision&&a.releaseVersion===b.releaseVersion&&a.lineageRevision===b.lineageRevision;
  }
  function hasExclusiveLeafFence(f:Fence){
    const durable=readFence(f.receiptId);
    return durable?.state==='deleting'&&same(durable.target,f.target)&&host.hasExclusiveLeaf(durable)===true;
  }
  const tx={
    readCurrent(actorId:string,workspaceId:string,chatId:string){
      if(actorId!==owner)return;
      const row=db.prepare(`SELECT s.title,s.thread_id,c.archived,c.revision,
          EXISTS(SELECT 1 FROM tori_owner_created_chat p WHERE p.session_id=s.id) AS owner_created
        FROM tori_work_session s JOIN tori_workspace w ON w.id=s.workspace_id
        JOIN tori_chat_lifecycle c ON c.session_id=s.id
        WHERE s.id=? AND w.id=? AND w.owner_actor_id=?`).get(chatId,workspaceId,owner);
      if(!row||row.archived!==1||row.owner_created!==1)return;
      const threadId=String(row.thread_id);
      const match=/^vict-conv-([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})$/i.exec(threadId);
      if(!match?.[1])return;
      const snapshot=host.capture({actorId,workspaceId,chatId,threadId});
      if(!snapshot)return;
      const target:Target={actorId,workspaceId,chatId,conversationId:match[1],archiveRevision:Number(row.revision),
        releaseVersion:snapshot.releaseVersion,lineageRevision:snapshot.lineageRevision};
      return {target,title:String(row.title),userCreated:true,archived:true,busy:snapshot.busy,lineage:snapshot.status};
    },
    readGrant(receiptId:string):Grant|undefined{
      const row=db.prepare('SELECT data,expires FROM tori_conversation_deletion_grant WHERE receipt=?').get(receiptId);
      return row?{receiptId,expiresAt:Number(row.expires),target:JSON.parse(String(row.data)) as Target}:undefined;
    },
    readFence,readTargetFence,hasExclusiveLeafFence,
    putGrant(grant:Grant){
      db.prepare('INSERT INTO tori_conversation_deletion_grant VALUES (?,?,?)')
        .run(grant.receiptId,grant.expiresAt,JSON.stringify(grant.target));
    },
    revokeGrant(receiptId:string){
      db.prepare('DELETE FROM tori_conversation_deletion_grant WHERE receipt=?').run(receiptId);
    },
    consumeAndFence(grant:Grant){
      if(db.prepare('DELETE FROM tori_conversation_deletion_grant WHERE receipt=?').run(grant.receiptId).changes!==1)throw noTarget();
      const x=grant.target;
      db.prepare("INSERT INTO tori_conversation_deletion_fence VALUES (?,?,?,'deleting',?)")
        .run(grant.receiptId,x.chatId,x.conversationId,JSON.stringify(x));
    },
    finish(fence:Fence){
      if(db.prepare("SELECT 1 FROM tori_work_session WHERE id=?").get(fence.target.chatId))throw noTarget();
      db.prepare("UPDATE tori_conversation_deletion_fence SET state='deleted' WHERE receipt=? AND state='deleting'").run(fence.receiptId);
    },
  };
  return Object.freeze({
    transaction:<T>(fn:(t:typeof tx)=>T)=>transaction(()=>fn(tx)),
    listDeleting:()=>db.prepare("SELECT * FROM tori_conversation_deletion_fence WHERE state='deleting' ORDER BY chat_id")
      .all().flatMap(row=>{const current=fromRow(row);return current?[current]:[];}),
    canErase:(target:Target)=>target.actorId===owner&&host.canErase(target)===true,
    verifyControlFence(scope:Readonly<{actorId:string;threadId:string;fenceId:string}>){
      const f=readFence(scope.fenceId);
      return !!f&&f.target.actorId===scope.actorId&&scope.actorId===owner&&
        scope.threadId==='vict-conv-'+f.target.conversationId&&hasExclusiveLeafFence(f);
    },
    /** Metadata only. The caller must prove Control and Mastra separately. */
    eraseWorkspaceMetadata(fence:Fence){
      const deleted=transaction(()=>{
        if(fence.target.actorId!==owner||!hasExclusiveLeafFence(fence))throw noTarget();
        const {workspaceId,chatId,conversationId,archiveRevision}=fence.target;
        const row=db.prepare(`SELECT s.thread_id,s.workspace_id,c.archived,c.revision FROM tori_work_session s
          JOIN tori_chat_lifecycle c ON c.session_id=s.id
          JOIN tori_owner_created_chat p ON p.session_id=s.id
          JOIN tori_workspace w ON w.id=s.workspace_id AND w.owner_actor_id=? WHERE s.id=?`).get(owner,chatId);
        if(!row){
          if(db.prepare('SELECT 1 FROM tori_work_session WHERE id=?').get(chatId))throw noTarget();
          return false;
        }
        if(row.thread_id!=='vict-conv-'+conversationId||row.workspace_id!==workspaceId||row.archived!==1||row.revision!==archiveRevision)throw noTarget();
        db.prepare('DELETE FROM tori_session_responder WHERE session_id=?').run(chatId);
        db.prepare('DELETE FROM tori_chat_lifecycle WHERE session_id=?').run(chatId);
        db.prepare('DELETE FROM tori_owner_created_chat WHERE session_id=?').run(chatId);
        if(db.prepare('DELETE FROM tori_work_session WHERE id=?').run(chatId).changes!==1)throw noTarget();
        return true;
      });
      const check=db.prepare('PRAGMA wal_checkpoint(TRUNCATE)').get();
      if(check?.busy!==0||check.log!==0||check.checkpointed!==0)throw new Error('TORI_CONVERSATION_ERASURE_CHECKPOINT_PENDING');
      return {deleted};
    },
  });
}
