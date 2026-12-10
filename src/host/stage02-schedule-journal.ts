import { createHash } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import {
  currentNativeScheduleTick,
  validateNativeScheduleDeclaration,
  type NativeScheduleClaimStore,
  type NativeScheduleDeclaration,
  type NativeScheduleResult,
  type NativeScheduleTick,
} from '@victframework/application';

export interface Stage02ScheduleScope {
  readonly workspaceId: string;
  readonly appId: string;
  readonly scheduleId: string;
}
export interface Stage02SchedulePolicy {
  readonly effectiveAt: string;
  readonly state: 'enabled' | 'paused';
}
export interface Stage02ScheduleRunEvidence {
  readonly actionId: string;
  readonly releaseVersion: string;
  readonly generation: string;
  readonly runId: string;
  readonly activationVersion: string;
  readonly effect: 'acknowledged' | 'uncertain';
}
type SettledOutcome =
  | { readonly state: 'completed' | 'not-completed'; readonly receipt: Stage02ScheduleRunEvidence }
  | { readonly state: 'not-dispatched'; readonly code:
      'NATIVE_SCHEDULE_DENIED' | 'NATIVE_SCHEDULE_STALE' | 'NATIVE_SCHEDULE_WINDOW' };
export type Stage02OccurrenceObservation =
  | { readonly state: 'paused' | 'missed' | 'window-open' | 'upcoming' | 'policy-unknown' }
  | { readonly state: 'claimed-uncertain'; readonly occurrenceKey: string }
  | (SettledOutcome & { readonly occurrenceKey: string });

const refused = (): never => { throw new Error('TORI_SCHEDULE_EVIDENCE_INVALID'); };
function token(value: unknown): string {
  if (typeof value !== 'string' || !/^[A-Za-z0-9_:@.-]{1,192}$/u.test(value)
      || value === '.' || value === '..') return refused();
  return value;
}
function utc(value: string, occurrence = false): string {
  if (typeof value !== 'string' || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d\d\dZ$/u.test(value)
      || (occurrence && !value.endsWith('.000Z'))) return refused();
  const millis = Date.parse(value);
  if (!Number.isSafeInteger(millis) || millis < 0 || new Date(millis).toISOString() !== value)
    return refused();
  return value;
}
function occurrenceKey(value: unknown): string {
  return typeof value === 'string' && /^ns1_[a-f0-9]{64}$/u.test(value) ? value : refused();
}
function exactScope(scope: Stage02ScheduleScope): readonly [string, string, string] {
  return [token(scope.workspaceId), token(scope.appId), token(scope.scheduleId)];
}
function scheduleDefinition(raw: NativeScheduleDeclaration, scheduleId: string) {
  const schedule = validateNativeScheduleDeclaration(raw);
  sameValue(schedule.id, scheduleId);
  const digest = createHash('sha256').update(JSON.stringify(schedule)).digest('hex');
  return { schedule, digest };
}
function sameValue(actual: unknown, expected: string): void {
  if (actual !== expected) refused();
}

/**
 * Metadata-only journal for a trusted local host's already admitted VICT runner.
 * It records policy observations, VICT's atomic claims and the exact run callback;
 * it owns no clock, selection, grant, retry, workflow or dispatch authority.
 * Never give the journal or its write methods to a browser/model/tool.
 */
export function openStage02ScheduleJournal(path: string) {
  const db = new DatabaseSync(path);
  try {
    db.exec(`
      PRAGMA busy_timeout=2500;
      CREATE TABLE IF NOT EXISTS stage02_schedule_policy (
        workspace TEXT NOT NULL, app TEXT NOT NULL, schedule TEXT NOT NULL,
        effective_at TEXT NOT NULL, definition TEXT NOT NULL,
        state TEXT NOT NULL CHECK(state IN ('enabled','paused')),
        PRIMARY KEY(workspace, app, schedule, effective_at)
      ) STRICT;
      CREATE TABLE IF NOT EXISTS stage02_schedule_claim (
        occurrence_key TEXT PRIMARY KEY NOT NULL, workspace TEXT NOT NULL, app TEXT NOT NULL,
        schedule TEXT NOT NULL, scheduled_at TEXT NOT NULL, outcome TEXT,
        UNIQUE(workspace, app, schedule, scheduled_at)
      ) STRICT;
    `);
  } catch (error) {
    db.close();
    throw error;
  }
  const insertPolicy = db.prepare(`INSERT INTO stage02_schedule_policy VALUES (?, ?, ?, ?, ?, ?)
    ON CONFLICT(workspace,app,schedule,effective_at) DO NOTHING`);
  const exactPolicy = db.prepare(`SELECT state,definition FROM stage02_schedule_policy
    WHERE workspace=? AND app=? AND schedule=? AND effective_at=?`);
  const asOfPolicy = db.prepare(`SELECT state,definition FROM stage02_schedule_policy
    WHERE workspace=? AND app=? AND schedule=? AND effective_at<=?
    ORDER BY effective_at DESC LIMIT 1`);
  const insertClaim = db.prepare(`INSERT INTO stage02_schedule_claim VALUES (?, ?, ?, ?, ?, NULL)
    ON CONFLICT(occurrence_key) DO NOTHING`);
  const findKey = db.prepare(`SELECT workspace,app,schedule,scheduled_at,outcome
    FROM stage02_schedule_claim WHERE occurrence_key=?`);
  const findOccurrence = db.prepare(`SELECT occurrence_key,outcome FROM stage02_schedule_claim
    WHERE workspace=? AND app=? AND schedule=? AND scheduled_at=?`);
  const settle = db.prepare(`UPDATE stage02_schedule_claim SET outcome=?
    WHERE occurrence_key=? AND outcome IS NULL`);

  function recordPolicy(
    scope: Stage02ScheduleScope,
    rawSchedule: NativeScheduleDeclaration,
    policy: Stage02SchedulePolicy,
  ): void {
    const key = exactScope(scope);
    const { digest } = scheduleDefinition(rawSchedule, key[2]);
    const event = [...key, utc(policy.effectiveAt)] as const;
    if (policy.state !== 'enabled' && policy.state !== 'paused') return refused();
    const stored = insertPolicy.run(...event, digest, policy.state);
    if (stored.changes === 0) {
      const existing = exactPolicy.get(...event);
      sameValue(existing?.state, policy.state);
      sameValue(existing?.definition, digest);
    }
  }

  function policyAt(
    scope: Stage02ScheduleScope,
    rawSchedule: NativeScheduleDeclaration,
    observedAt: string,
  ): 'enabled' | 'paused' | 'unknown' {
    const key = exactScope(scope);
    const { digest } = scheduleDefinition(rawSchedule, key[2]);
    const stored = asOfPolicy.get(...key, utc(observedAt));
    if (stored?.definition !== digest || (stored.state !== 'paused' && stored.state !== 'enabled'))
      return 'unknown';
    return stored.state;
  }

  function claimStore(scope: Stage02ScheduleScope): NativeScheduleClaimStore {
    const key = exactScope(scope);
    return Object.freeze<NativeScheduleClaimStore>({
      async claim(input) {
        sameValue(input.appId, key[1]);
        sameValue(input.scheduleId, key[2]);
        const id = occurrenceKey(input.occurrenceKey);
        const due = utc(input.scheduledAt, true);
        const inserted = insertClaim.run(id, ...key, due);
        if (inserted.changes !== 0) return true;
        const old = findKey.get(id);
        sameValue(old?.workspace, key[0]);
        sameValue(old?.app, key[1]);
        sameValue(old?.schedule, key[2]);
        sameValue(old?.scheduled_at, due);
        return false;
      },
    });
  }

  function recordOutcome(
    scope: Stage02ScheduleScope,
    rawSchedule: NativeScheduleDeclaration,
    tick: NativeScheduleTick,
    result: NativeScheduleResult,
  ): void {
    const key = exactScope(scope);
    const schedule = validateNativeScheduleDeclaration(rawSchedule);
    sameValue(schedule.id, key[2]);
    sameValue(tick.scheduleId, schedule.id);
    sameValue(tick.scheduleRevision, schedule.revision);
    const due = utc(tick.scheduledAt, true);
    if (currentNativeScheduleTick(tick.generation, schedule, new Date(due))?.scheduledAt !== due) return refused();
    // A non-claim, replay, store failure, or dispatch with no receipt gives no
    // new settlement evidence. Do not manufacture a fresh claim here.
    if (!result.occurrenceKey ||
        (!result.ok && (result.code === 'NATIVE_SCHEDULE_REPLAY' || result.code === 'NATIVE_SCHEDULE_STORE')))
      return;
    const id = occurrenceKey(result.occurrenceKey);
    const old = findKey.get(id);
    sameValue(old?.workspace, key[0]);
    sameValue(old?.app, key[1]);
    sameValue(old?.schedule, key[2]);
    sameValue(old?.scheduled_at, due);
    let outcome: SettledOutcome | undefined;
    if (!result.ok && (result.code === 'NATIVE_SCHEDULE_DENIED' || result.code === 'NATIVE_SCHEDULE_STALE'
        || result.code === 'NATIVE_SCHEDULE_WINDOW')) {
      outcome = { state: 'not-dispatched', code: result.code };
    } else {
      const receipt = result.result?.receipt;
      if (receipt?.runId && receipt.activationVersion &&
          (receipt.runStatus === 'completed' || receipt.runStatus === 'not-completed')) {
        sameValue(receipt.actionId, schedule.actionId);
        sameValue(receipt.generation, token(tick.generation));
        if (result.ok) {
          sameValue(result.selection.generation, receipt.generation);
          sameValue(result.selection.releaseVersion, receipt.releaseVersion);
        }
        if (receipt.effect !== 'acknowledged' && receipt.effect !== 'uncertain') return refused();
        outcome = {
          state: receipt.runStatus,
          receipt: {
            actionId: token(receipt.actionId), releaseVersion: token(receipt.releaseVersion),
            generation: token(receipt.generation), runId: token(receipt.runId),
            activationVersion: token(receipt.activationVersion), effect: receipt.effect,
          },
        };
      }
    }
    if (!outcome) return;
    const sanitized = JSON.stringify(outcome);
    if (settle.run(sanitized, id).changes === 0) sameValue(findKey.get(id)?.outcome, sanitized);
  }

  function inspectOccurrence(
    scope: Stage02ScheduleScope,
    rawSchedule: NativeScheduleDeclaration,
    scheduledAt: string,
    now: Date,
  ): Stage02OccurrenceObservation {
    const key = exactScope(scope);
    const schedule = validateNativeScheduleDeclaration(rawSchedule);
    sameValue(schedule.id, key[2]);
    const due = utc(scheduledAt, true);
    if (currentNativeScheduleTick('schedule-journal', schedule, new Date(due))?.scheduledAt !== due) return refused();
    const clock = now.getTime();
    if (!Number.isFinite(clock)) return refused();
    const claimed = findOccurrence.get(...key, due);
    if (claimed) {
      const id = occurrenceKey(claimed.occurrence_key);
      return typeof claimed.outcome === 'string'
        ? { ...(JSON.parse(claimed.outcome) as SettledOutcome), occurrenceKey: id }
        : { state: 'claimed-uncertain', occurrenceKey: id };
    }
    if (clock < Date.parse(due)) return { state: 'upcoming' };
    const policy = policyAt(scope, schedule, due);
    if (policy === 'paused') return { state: 'paused' };
    if (policy !== 'enabled') return { state: 'policy-unknown' };
    if (clock - Date.parse(due) < schedule.windowSeconds * 1000) return { state: 'window-open' };
    return { state: 'missed' };
  }
  // Carry an owner's pause to a newly selected definition with the same scoped
  // identity. This is a preference only, not evidence of prior due/claim status.
  function wasPaused(scope:Stage02ScheduleScope,at:string):boolean{
    return asOfPolicy.get(...exactScope(scope),utc(at))?.state==='paused';
  }
  return Object.freeze({ recordPolicy, policyAt, wasPaused, claimStore, recordOutcome, inspectOccurrence, close: () => db.close() });
}
