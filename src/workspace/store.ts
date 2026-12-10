import { randomUUID } from 'node:crypto';
import {createThinkingDiagnostics,type ThinkingDiagnostic,type ThinkingReply} from './thinking-diagnostics.ts';
import { DatabaseSync } from 'node:sqlite';
import { createConversationDeletionAuthority,hasConversationDeletionFence,type ConversationDeletionQualification } from './conversation-deletion.ts';

export interface WorkspaceActor {
  readonly actorId: string;
}
export interface Workspace {
  readonly id: string;
  readonly ownerActorId: string;
  readonly title: string;
  readonly createdAt: string;
}
export interface WorkSession {
  readonly id: string;
  readonly workspaceId: string;
  readonly threadId: string;
  readonly profileId: string;
  readonly title: string;
  readonly defaultSelectionId: string | null;
  readonly createdAt: string;
}
export type ChatMetadata = Readonly<{id:string;title:string;revision:number;archived:boolean}>;
export type ChatMetadataMutation = (Readonly<{operation:'rename';title:string}>|Readonly<{operation:'archive'|'restore'}>) &
  Readonly<{sessionId:string;expectedRevision:number}>;

interface SessionScope {
  readonly workspaceId: string;
  readonly sessionId: string;
}

export class WorkspaceError extends Error {
  readonly code: 'SCOPE_DENIED' | 'INVALID_INPUT' | 'STORE_OWNER_MISMATCH';
  constructor(code: WorkspaceError['code']) {
    super(code);
    this.name = 'WorkspaceError';
    this.code = code;
  }
}
function identifier(value: string): string {
  if (typeof value !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/.test(value)) {
    throw new WorkspaceError('INVALID_INPUT');
  }
  return value;
}
function sessionTitle(value: string): string {
  if (typeof value !== 'string' || !value.trim() || value.length > 120 || /[\u0000-\u001f\u007f]/u.test(value)) {
    throw new WorkspaceError('INVALID_INPUT');
  }
  return value.trim();
}

const sessionFields = `id, workspace_id AS workspaceId, thread_id AS threadId,
  profile_id AS profileId, title, default_selection_id AS defaultSelectionId, created_at AS createdAt`;

/**
 * Tori metadata only. No messages, receipts, model authority or scheduling are
 * stored here. The host passes its authenticated actor, not values claimed by a
 * browser, and resolves eligible profiles and selections through VICT.
 */
export function openWorkspaceStore(path: string, options: { ownerActorId: string; sharedConversation?: boolean; deletionQualification?:ConversationDeletionQualification; diagnosticKey?:Uint8Array }) {
  const owner = identifier(options.ownerActorId);
  const sharedConversation = options.sharedConversation === true;
  const db = new DatabaseSync(path);
  try {
    db.exec(`
      PRAGMA foreign_keys = ON;
      PRAGMA busy_timeout = 2500;
      CREATE TABLE IF NOT EXISTS tori_workspace_owner (
        singleton INTEGER PRIMARY KEY CHECK (singleton = 1),
        owner_actor_id TEXT NOT NULL UNIQUE
      ) STRICT;
      CREATE TABLE IF NOT EXISTS tori_workspace (
        id TEXT PRIMARY KEY NOT NULL,
        owner_actor_id TEXT NOT NULL UNIQUE REFERENCES tori_workspace_owner(owner_actor_id),
        title TEXT NOT NULL,
        created_at TEXT NOT NULL
      ) STRICT;
      CREATE TABLE IF NOT EXISTS tori_work_session (
        id TEXT PRIMARY KEY NOT NULL,
        workspace_id TEXT NOT NULL REFERENCES tori_workspace(id),
        thread_id TEXT NOT NULL UNIQUE,
        profile_id TEXT NOT NULL,
        title TEXT NOT NULL,
        default_selection_id TEXT,
        created_at TEXT NOT NULL
      ) STRICT;
      CREATE TABLE IF NOT EXISTS tori_workspace_storage_mode (
        singleton INTEGER PRIMARY KEY CHECK (singleton = 1),
        mode TEXT NOT NULL CHECK (mode = 'shared-conversation')
      ) STRICT;
      CREATE TABLE IF NOT EXISTS tori_session_responder (
        session_id TEXT PRIMARY KEY NOT NULL REFERENCES tori_work_session(id),
        profile_id TEXT NOT NULL,
        revision INTEGER NOT NULL CHECK (revision > 0)
      ) STRICT;
      CREATE TABLE IF NOT EXISTS tori_chat_lifecycle (
        session_id TEXT PRIMARY KEY NOT NULL REFERENCES tori_work_session(id),
        archived INTEGER NOT NULL CHECK (archived IN (0,1)),
        revision INTEGER NOT NULL CHECK (revision > 0)
      ) STRICT;
      CREATE TABLE IF NOT EXISTS tori_owner_created_chat (
        session_id TEXT PRIMARY KEY NOT NULL REFERENCES tori_work_session(id) ON DELETE CASCADE
      ) STRICT;
      CREATE INDEX IF NOT EXISTS tori_work_session_workspace
        ON tori_work_session(workspace_id, created_at, id);
    `);
    // Opt-in requires its own workspace. Do not make unstamped legacy
    // messages look like eligible shared history or misattribute old replies.
    db.exec('BEGIN IMMEDIATE');
    try {
      db.prepare('INSERT INTO tori_workspace_owner VALUES (1, ?) ON CONFLICT(singleton) DO NOTHING').run(owner);
      if (db.prepare('SELECT owner_actor_id FROM tori_workspace_owner WHERE singleton = 1').get()?.owner_actor_id !== owner) {
        throw new WorkspaceError('STORE_OWNER_MISMATCH');
      }
      const mode=db.prepare('SELECT mode FROM tori_workspace_storage_mode WHERE singleton=1').get()?.mode;
      if (sharedConversation) {
        if (!mode && db.prepare('SELECT 1 FROM tori_work_session LIMIT 1').get())
          throw new Error('TORI_SHARED_WORKSPACE_MIGRATION_REQUIRED');
        db.prepare("INSERT INTO tori_workspace_storage_mode VALUES (1, 'shared-conversation') ON CONFLICT(singleton) DO NOTHING").run();
      } else if (mode) throw new Error('TORI_SHARED_WORKSPACE_REQUIRED');
      db.exec('COMMIT');
    } catch(error) {
      db.exec('ROLLBACK');
      throw error;
    }

  } catch (err) {
    db.close();
    throw err;
  }

  if(options.deletionQualification&&!sharedConversation){db.close();throw new WorkspaceError('SCOPE_DENIED');}
  let deletionAuthority:ReturnType<typeof createConversationDeletionAuthority>|undefined;
  let diagnostics:ReturnType<typeof createThinkingDiagnostics>|undefined;
  try {
    if(options.diagnosticKey&&sharedConversation)diagnostics=createThinkingDiagnostics(db,owner,options.diagnosticKey);
    if(options.deletionQualification)deletionAuthority=createConversationDeletionAuthority(db,owner,options.deletionQualification);
  } catch(error){db.close();throw error;}
  function requireOwner(actor: WorkspaceActor) {
    if (actor?.actorId !== owner) throw new WorkspaceError('SCOPE_DENIED');
  }
  function requireWorkspace(actor: WorkspaceActor, workspaceId: string) {
    requireOwner(actor);
    if (typeof workspaceId !== 'string' || workspaceId.length > 128 ||
      !db.prepare('SELECT 1 FROM tori_workspace WHERE id = ? AND owner_actor_id = ?').get(workspaceId, owner)) {
      throw new WorkspaceError('SCOPE_DENIED');
    }
  }
  function resolveSession(actor: WorkspaceActor, scope: SessionScope & { expectedThreadId?: string }): WorkSession {
    requireWorkspace(actor, scope.workspaceId);
    const row = typeof scope.sessionId === 'string' && scope.sessionId.length <= 128
      ? db.prepare(`SELECT ${sessionFields} FROM tori_work_session WHERE workspace_id = ? AND id = ?`)
        .get(scope.workspaceId, scope.sessionId)
      : undefined;
    if (!row || hasConversationDeletionFence(db,String(row.id)) || (scope.expectedThreadId !== undefined && scope.expectedThreadId !== row.threadId)) {
      throw new WorkspaceError('SCOPE_DENIED');
    }
    return Object.freeze(row) as unknown as WorkSession;
  }

  function readChatMetadata(actor:WorkspaceActor,scope:SessionScope):ChatMetadata{
    const session=resolveSession(actor,scope);
    const row=db.prepare('SELECT archived,revision FROM tori_chat_lifecycle WHERE session_id=?').get(session.id);
    return Object.freeze({id:session.id,title:session.title,archived:row?.archived===1,revision:Number(row?.revision??0)});
  }
  type NewSession = { workspaceId: string; profileId: string; title: string };
  function createSession(actor:WorkspaceActor, input:NewSession, ownerCreated:boolean):WorkSession {
    requireWorkspace(actor,input.workspaceId);
    const id=randomUUID();
    db.exec('BEGIN IMMEDIATE');
    try {
      db.prepare(`INSERT INTO tori_work_session
        (id, workspace_id, thread_id, profile_id, title, created_at) VALUES (?, ?, ?, ?, ?, ?)`)
        .run(id,input.workspaceId,'vict-conv-'+randomUUID(),identifier(input.profileId),
          sessionTitle(input.title),new Date().toISOString());
      if(ownerCreated)db.prepare('INSERT INTO tori_owner_created_chat VALUES(?)').run(id);
      const session=resolveSession(actor,{workspaceId:input.workspaceId,sessionId:id});
      db.exec('COMMIT');
      return session;
    } catch(error){db.exec('ROLLBACK');throw error;}
  }

  return {
    readChatMetadata,
    deletionAuthority,
    readChatCreationOrigin(actor:WorkspaceActor,scope:SessionScope):'owner-created'|'unverified' {
      const session=resolveSession(actor,scope);
      return db.prepare('SELECT 1 FROM tori_owner_created_chat WHERE session_id=?').get(session.id)
        ?'owner-created':'unverified';
    },
    createOwnerChat(actor:WorkspaceActor,input:NewSession):WorkSession {
      if(!sharedConversation)throw new WorkspaceError('SCOPE_DENIED');
      return createSession(actor,input,true);
    },
    mutateChatMetadata(actor:WorkspaceActor, input:ChatMetadataMutation & {workspaceId:string}):ChatMetadata|undefined{
      const revision=input.expectedRevision;
      if(!Number.isSafeInteger(revision)||revision<0||revision>=Number.MAX_SAFE_INTEGER)
        throw new WorkspaceError('INVALID_INPUT');
      db.exec('BEGIN IMMEDIATE');
      try{
        const current=readChatMetadata(actor,input);
        const valid=current.revision===revision&&(
          input.operation==='restore'?current.archived:
          input.operation==='archive'||input.operation==='rename'?!current.archived:false);
        if(!valid){db.exec('ROLLBACK');return;}
        const title=input.operation==='rename'?sessionTitle(input.title):current.title;
        const archived=input.operation==='archive';
        db.prepare('INSERT INTO tori_chat_lifecycle VALUES(?,?,?) ON CONFLICT(session_id) DO UPDATE SET archived=excluded.archived,revision=excluded.revision')
          .run(current.id,archived?1:0,revision+1);
        if(input.operation==='rename')db.prepare('UPDATE tori_work_session SET title=? WHERE workspace_id=? AND id=?')
          .run(title,input.workspaceId,current.id);
        db.exec('COMMIT');
        return Object.freeze({id:current.id,title,archived,revision:revision+1});
      }catch(error){db.exec('ROLLBACK');throw error;}
    },
    ensureDefaultWorkspace(actor: WorkspaceActor): Workspace {
      requireOwner(actor);
      db.prepare(`INSERT INTO tori_workspace VALUES (?, ?, 'Personal', ?)
        ON CONFLICT(owner_actor_id) DO NOTHING`).run(randomUUID(), owner, new Date().toISOString());
      return Object.freeze(db.prepare(`SELECT id, owner_actor_id AS ownerActorId, title, created_at AS createdAt
        FROM tori_workspace WHERE owner_actor_id = ?`).get(owner)) as unknown as Workspace;
    },
    createSession(actor:WorkspaceActor,input:NewSession):WorkSession {
      return createSession(actor,input,false);
    },
    listSessions(actor: WorkspaceActor, workspaceId: string): readonly WorkSession[] {
      requireWorkspace(actor, workspaceId);
      return Object.freeze(db.prepare(`SELECT ${sessionFields} FROM tori_work_session
        WHERE workspace_id = ? ORDER BY created_at, id`).all(workspaceId)
        .filter(row=>!hasConversationDeletionFence(db,String(row.id)))
        .map((row) => Object.freeze(row) as unknown as WorkSession));
    },
    resolveSession,
    saveThinking(actor:WorkspaceActor,scope:SessionScope,reply:ThinkingReply,value:ThinkingDiagnostic){
      diagnostics?.save(resolveSession(actor,scope),reply,value);
    },
    readThinking(actor:WorkspaceActor,scope:SessionScope,replies:readonly ThinkingReply[]){
      return diagnostics?.read(resolveSession(actor,scope),replies)??[];
    },
    readResponder(actor: WorkspaceActor, scope: SessionScope) {
      const session = resolveSession(actor, scope);
      const row = db.prepare('SELECT profile_id AS profileId, revision FROM tori_session_responder WHERE session_id = ?').get(session.id);
      return row ? { profileId: String(row.profileId), revision: Number(row.revision) } : { profileId: session.profileId, revision: 0 };
    },
    selectResponder(actor: WorkspaceActor, input: SessionScope & {
      profileId: string; expectedRevision: number;
    }) {
      const session = resolveSession(actor, input);
      if (!Number.isSafeInteger(input.expectedRevision) || input.expectedRevision < 0) {
        throw new WorkspaceError('INVALID_INPUT');
      }
      const next = identifier(input.profileId);
      const result = input.expectedRevision === 0
        ? db.prepare('INSERT INTO tori_session_responder VALUES (?, ?, 1) ON CONFLICT(session_id) DO NOTHING').run(session.id, next)
        : db.prepare('UPDATE tori_session_responder SET profile_id = ?, revision = revision + 1 WHERE session_id = ? AND revision = ?')
            .run(next, session.id, input.expectedRevision);
      return result.changes === 1;
    },
    resolveThread(actor: WorkspaceActor, scope: { workspaceId: string; threadId: string }): WorkSession {
      requireWorkspace(actor, scope.workspaceId);
      const row = typeof scope.threadId === 'string' && scope.threadId.length <= 128
        ? db.prepare(`SELECT ${sessionFields} FROM tori_work_session WHERE workspace_id = ? AND thread_id = ?`)
          .get(scope.workspaceId, scope.threadId)
        : undefined;
      if (!row || hasConversationDeletionFence(db,String(row.id))) throw new WorkspaceError('SCOPE_DENIED');
      return Object.freeze(row) as unknown as WorkSession;
    },
    setDefaultSelection(actor: WorkspaceActor, input: SessionScope & { selectionId: string | null }): WorkSession {
      const current = resolveSession(actor, input);
      db.prepare(`UPDATE tori_work_session SET default_selection_id = ? WHERE workspace_id = ? AND id = ?`)
        .run(input.selectionId === null ? null : identifier(input.selectionId), current.workspaceId, current.id);
      return resolveSession(actor, input);
    },
    close() {
      diagnostics?.close();
      db.close();
    },
  };
}
export type WorkspaceStore = ReturnType<typeof openWorkspaceStore>;
