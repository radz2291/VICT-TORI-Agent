import { createHash } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import type { SettingsRecord, SettingsRepository } from './owner-settings.ts';

/** Tori-only operator metadata. The host owns database location, keys, lifecycle, and workspace checks. */
export function createSqliteSettingsRepository(db: DatabaseSync, workspaceId: string): SettingsRepository & {readRevision():number} {
  if (!/^[A-Za-z0-9][A-Za-z0-9./:_-]{0,127}$/.test(workspaceId)) throw new Error('TORI_SETTINGS_SCOPE_INVALID');
  db.exec('CREATE TABLE IF NOT EXISTS tori_owner_settings (workspace_id TEXT PRIMARY KEY, revision INTEGER NOT NULL CHECK (revision > 0), settings_json TEXT NOT NULL)');
  const fetch = db.prepare('SELECT revision, settings_json FROM tori_owner_settings WHERE workspace_id = ?');
  const fetchRevision = db.prepare('SELECT revision FROM tori_owner_settings WHERE workspace_id = ?');
  const insert = db.prepare('INSERT INTO tori_owner_settings (workspace_id, revision, settings_json) VALUES (?, ?, ?) ON CONFLICT(workspace_id) DO NOTHING');
  const update = db.prepare('UPDATE tori_owner_settings SET revision = ?, settings_json = ? WHERE workspace_id = ? AND revision = ?');
  db.exec('CREATE TABLE IF NOT EXISTS tori_applied_agent_instructions (workspace_id TEXT NOT NULL, revision INTEGER NOT NULL CHECK (revision > 0), instructions TEXT NOT NULL, digest TEXT NOT NULL, PRIMARY KEY (workspace_id, revision))');
  const readApplied = db.prepare('SELECT instructions, digest FROM tori_applied_agent_instructions WHERE workspace_id = ? AND revision = ?');
  const appendApplied = db.prepare('INSERT INTO tori_applied_agent_instructions (workspace_id, revision, instructions, digest) VALUES (?, ?, ?, ?)');
  const digest = (value: string) => createHash('sha256').update(value, 'utf16le').digest('hex');
  const selectApplied = (revision: number) => {
    const row = readApplied.get(workspaceId, revision);
    if (!row) return undefined;
    if (typeof row.instructions !== 'string' || digest(row.instructions) !== row.digest) throw new Error('TORI_SETTINGS_CORRUPT');
    return { revision, text: row.instructions };
  };
  return {
    readRevision(){
      const row=fetchRevision.get(workspaceId);
      if(!row)return 0;
      const revision=row.revision;
      if(typeof revision!=='number'||!Number.isSafeInteger(revision)||revision<1)throw Error('TORI_SETTINGS_CORRUPT');
      return revision;
    },
    async load() {
      const row = fetch.get(workspaceId);
      if (!row) return undefined;
      const revision = row.revision;
      if (typeof revision !== 'number' || typeof row.settings_json !== 'string') throw new Error('TORI_SETTINGS_CORRUPT');
      const state = JSON.parse(row.settings_json) as SettingsRecord;
      if (!state || state.revision !== revision || typeof state.instructions !== 'string' || !Array.isArray(state.connections)) {
        throw new Error('TORI_SETTINGS_CORRUPT');
      }
      if (state.appliedInstructionsRevision !== undefined &&
        (!Number.isSafeInteger(state.appliedInstructionsRevision) || state.appliedInstructionsRevision <= 0 ||
          state.appliedInstructionsRevision > revision || !selectApplied(state.appliedInstructionsRevision))) {
        throw new Error('TORI_SETTINGS_CORRUPT');
      }
      return state;
    },
    async loadAppliedInstructions(revision) { return selectApplied(revision); },
    async compareAndSet(expected, next, apply) {
      if (!Number.isSafeInteger(expected) || expected < 0 || next.revision !== expected + 1 ||
          !Number.isSafeInteger(next.revision)) throw new Error('TORI_SETTINGS_CAS_INVALID');
      if (apply && (apply.revision !== next.revision || apply.revision !== next.appliedInstructionsRevision ||
        apply.text !== next.instructions || apply.text.length > 32_768 || apply.text.includes('\0'))) {
        throw new Error('TORI_SETTINGS_CAS_INVALID');
      }
      const value = JSON.stringify(next);
      db.exec('BEGIN IMMEDIATE');
      try {
        const head = fetch.get(workspaceId);
        if ((head?.revision ?? 0) !== expected) {
          db.exec('ROLLBACK');
          return false;
        }
        const previous = head ? (JSON.parse(String(head.settings_json)) as SettingsRecord).appliedInstructionsRevision : undefined;
        if (apply ? previous === apply.revision : previous !== next.appliedInstructionsRevision) {
          throw new Error('TORI_SETTINGS_CAS_INVALID');
        }
        const result = expected === 0 ? insert.run(workspaceId, next.revision, value) : update.run(next.revision, value, workspaceId, expected);
        if (result.changes !== 1) throw new Error('TORI_SETTINGS_CAS_INVALID');
        if (apply) appendApplied.run(workspaceId, apply.revision, apply.text, digest(apply.text));
        db.exec('COMMIT');
        return true;
      } catch (error) {
        if (db.isTransaction) db.exec('ROLLBACK');
        throw error;
      }
    },
  };
}
