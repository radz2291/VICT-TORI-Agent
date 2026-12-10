import { createHash, randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';

export const SCENE_REVIEW_OPTIONS = Object.freeze([
  Object.freeze({ id: 'keep', label: 'Keep the current shot' }),
  Object.freeze({ id: 'new-angle', label: 'Propose a new angle' }),
] as const);
export type SceneReviewOptionId = typeof SCENE_REVIEW_OPTIONS[number]['id'];
export type SceneReviewIntent =
  | { action: 'start'; requestId: string; sessionId: string; note: string }
  | { action: 'answer'; requestId: string; sessionId: string; questionId: string; questionRevision: number; optionId: SceneReviewOptionId };

export type SceneReviewScope = Readonly<{
  actorId: string; workspaceId: string; sessionId: string; threadId: string;
  applicationId: string; releaseVersion: string; occurrence: number;
}>;

export type SceneReviewErrorCode = 'INVALID_INPUT' | 'DENIED' | 'UNAVAILABLE' | 'BUSY'
  | 'STALE_QUESTION' | 'EXPIRED' | 'QUESTION_CLOSED' | 'NOT_FOUND' | 'REQUEST_CONFLICT';

export type SceneReviewOutcome =
  | { ok: true; runId: string; nativeRunId: string; replay: boolean }
  | { ok: false; code: SceneReviewErrorCode };

export type SceneReviewProjection = Readonly<{
  sessionId: string;
  canStart: boolean;
  canStop: false;
  submittedNote?: string;
  run?: Readonly<{id: string; state: 'waiting' | 'completed' | 'expired' | 'unavailable'}>;
  question?: Readonly<{id: string; revision: number; title: string; options: typeof SCENE_REVIEW_OPTIONS; expiresAt: string}>;
  choice?: SceneReviewOptionId;
}>;

type QuestionRow = {
  question_id: string; revision: number; expires_at: number; note: string;
  origin_run_id: string; answer_run_id: string | null;
  selected_option: SceneReviewOptionId | null;
  thread_id: string; application_id: string; release_version: string; occurrence: number;
};
type CommandRow = { body_digest: string; origin_run_id: string; native_run_id: string };

const liveBinding = (row: QuestionRow, scope: SceneReviewScope) =>
  row.thread_id === scope.threadId && row.application_id === scope.applicationId &&
  row.release_version === scope.releaseVersion && row.occurrence === scope.occurrence;
const subject = (s: SceneReviewScope) => [s.actorId, s.workspaceId, s.sessionId] as const;
const digest = (intent: SceneReviewIntent) => createHash('sha256').update(JSON.stringify(intent.action === 'start'
  ? [intent.action, intent.note]
  : [intent.action, intent.questionId, intent.questionRevision, intent.optionId])).digest('hex');
const projectionQuery = 'SELECT * FROM tori_scene_question WHERE actor_id=? AND workspace_id=? AND session_id=? ORDER BY rowid DESC LIMIT 1';
const commandQuery = 'SELECT body_digest, origin_run_id, native_run_id FROM tori_scene_command WHERE actor_id=? AND workspace_id=? AND session_id=? AND thread_id=? AND application_id=? AND release_version=? AND occurrence=? AND action=? AND request_id=?';

export function openSceneReviewStore(path: string, options: {
  now?: () => number;
  // Product-owned question expiry, separate from provider/transport limits.
  questionLifetimeMs: number;
}) {
  if (!Number.isSafeInteger(options.questionLifetimeMs) || options.questionLifetimeMs <= 0)
    throw new TypeError('Scene Review needs a positive question expiry.');
  const db = new DatabaseSync(path);
  const now = options.now ?? Date.now;
  try {
    db.exec(`
      CREATE TABLE IF NOT EXISTS tori_scene_question (
        actor_id TEXT NOT NULL, workspace_id TEXT NOT NULL, session_id TEXT NOT NULL,
        thread_id TEXT NOT NULL, application_id TEXT NOT NULL, release_version TEXT NOT NULL,
        occurrence INTEGER NOT NULL,
        question_id TEXT NOT NULL UNIQUE, origin_run_id TEXT NOT NULL UNIQUE,
        note TEXT NOT NULL, revision INTEGER NOT NULL, expires_at INTEGER NOT NULL,
        answer_run_id TEXT, selected_option TEXT CHECK (selected_option IN ('keep','new-angle')),
        CHECK ((answer_run_id IS NULL) = (selected_option IS NULL))
      );
      CREATE INDEX IF NOT EXISTS tori_scene_question_scope ON tori_scene_question(actor_id,workspace_id,session_id);
      CREATE TABLE IF NOT EXISTS tori_scene_command (
        actor_id TEXT NOT NULL, workspace_id TEXT NOT NULL, session_id TEXT NOT NULL,
        thread_id TEXT NOT NULL, application_id TEXT NOT NULL, release_version TEXT NOT NULL,
        occurrence INTEGER NOT NULL, action TEXT NOT NULL, request_id TEXT NOT NULL,
        body_digest TEXT NOT NULL, origin_run_id TEXT NOT NULL, native_run_id TEXT NOT NULL,
        PRIMARY KEY(actor_id,workspace_id,session_id,thread_id,application_id,release_version,occurrence,action,request_id)
      );
    `);
  } catch (error) { db.close(); throw error; }
  const commandScope = (scope: SceneReviewScope, intent: SceneReviewIntent) =>
    [...subject(scope), scope.threadId, scope.applicationId, scope.releaseVersion, scope.occurrence, intent.action, intent.requestId] as const;
  const denied = (code: SceneReviewErrorCode): SceneReviewOutcome => ({ok:false, code});
  function replay(scope: SceneReviewScope, intent: SceneReviewIntent): SceneReviewOutcome | undefined {
    const old = db.prepare(commandQuery).get(...commandScope(scope, intent)) as CommandRow | undefined;
    if (!old) return;
    return old.body_digest === digest(intent)
      ? {ok:true, runId:old.origin_run_id, nativeRunId:old.native_run_id, replay:true}
      : denied('REQUEST_CONFLICT');
  }
  function commit(scope: SceneReviewScope, intent: SceneReviewIntent, nativeRunId: string): SceneReviewOutcome {
    // One transaction owns the typed choice, command key, and native-run correlation.
    // If the process dies after commit but before transport acknowledgment, replay
    // returns that committed result, not a second domain effect.
    db.exec('BEGIN IMMEDIATE');
    try {
      const result = perform();
      db.exec('COMMIT');
      return result;
    } catch(error) { db.exec('ROLLBACK'); throw error; }
    function perform(): SceneReviewOutcome {
      const prior = replay(scope, intent);
      if (prior) return prior;
      let origin = nativeRunId;
      if (intent.action === 'start') {
        const old = db.prepare(projectionQuery).get(...subject(scope)) as QuestionRow | undefined;
        if (old && liveBinding(old, scope) && !old.selected_option && old.expires_at > now()) return denied('BUSY');
        const expires = now() + options.questionLifetimeMs;
        if (!Number.isSafeInteger(expires) || expires > 8.64e15) return denied('UNAVAILABLE');
        db.prepare(`INSERT INTO tori_scene_question
          (actor_id,workspace_id,session_id,thread_id,application_id,release_version,occurrence,
           question_id,origin_run_id,note,revision,expires_at) VALUES (?,?,?,?,?,?,?,?,?,?,1,?)`)
          .run(...subject(scope),scope.threadId,scope.applicationId,scope.releaseVersion,scope.occurrence,
            randomUUID(),nativeRunId,intent.note,expires);
      } else {
        const question = db.prepare(`SELECT * FROM tori_scene_question WHERE actor_id=? AND workspace_id=? AND session_id=? AND question_id=?`)
          .get(...subject(scope),intent.questionId) as QuestionRow | undefined;
        if (!question || !liveBinding(question, scope)) return denied('NOT_FOUND');
        if (question.selected_option) return denied('QUESTION_CLOSED');
        if (question.expires_at <= now()) return denied('EXPIRED');
        if (intent.questionRevision !== question.revision) return denied('STALE_QUESTION');
        origin = question.origin_run_id;
        db.prepare(`UPDATE tori_scene_question SET revision=revision+1,answer_run_id=?,selected_option=?
          WHERE question_id=? AND revision=? AND answer_run_id IS NULL`).run(nativeRunId,intent.optionId,intent.questionId,intent.questionRevision);
      }
      db.prepare('INSERT INTO tori_scene_command VALUES (?,?,?,?,?,?,?,?,?,?,?,?)')
        .run(...commandScope(scope,intent),digest(intent),origin,nativeRunId);
      return {ok:true, runId:origin, nativeRunId, replay:false};
    }
  }
  function read(scope: SceneReviewScope): SceneReviewProjection {
    const row = db.prepare(projectionQuery).get(...subject(scope)) as QuestionRow | undefined;
    if (!row) return {sessionId:scope.sessionId, canStart:true, canStop:false};
    const empty = {sessionId:scope.sessionId, canStart:true, canStop:false as const};
    if (!liveBinding(row,scope)) return empty;
    const base = {...empty, submittedNote:row.note};
    if (row.selected_option) return {...base, run:{id:row.origin_run_id,state:'completed'}, choice:row.selected_option};
    if (row.expires_at <= now()) return {...base, run:{id:row.origin_run_id,state:'expired'}};
    return {...base,canStart:false,run:{id:row.origin_run_id,state:'waiting'}, question:{
      id:row.question_id,revision:row.revision,title:'Keep the current shot or propose a new angle?',
      options:SCENE_REVIEW_OPTIONS,expiresAt:new Date(row.expires_at).toISOString(),
    }};
  }
  function readAnswered(scope:SceneReviewScope, originRunId:string) {
    const row=db.prepare('SELECT * FROM tori_scene_question WHERE actor_id=? AND workspace_id=? AND session_id=? AND origin_run_id=?')
      .get(...subject(scope),originRunId) as (QuestionRow & {note:string}) | undefined;
    if(!row?.selected_option||!row.answer_run_id||!liveBinding(row,scope))return;
    return Object.freeze({note:row.note,choice:row.selected_option,answerRunId:row.answer_run_id});
  }
  return Object.freeze({close:()=>db.close(),commit,read,replay,readAnswered});
}
