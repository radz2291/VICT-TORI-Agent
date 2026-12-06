import type { DatabaseSync } from 'node:sqlite';
import type { SettingsRecord, SettingsRepository } from './owner-settings.ts';

/** Tori-only operator metadata. The host owns database location, keys, lifecycle, and workspace checks. */
export function createSqliteSettingsRepository(db: DatabaseSync, workspaceId: string): SettingsRepository {
  if (!/^[A-Za-z0-9][A-Za-z0-9./:_-]{0,127}$/.test(workspaceId)) throw new Error('TORI_SETTINGS_SCOPE_INVALID');
  db.exec('CREATE TABLE IF NOT EXISTS tori_owner_settings (workspace_id TEXT PRIMARY KEY, revision INTEGER NOT NULL CHECK (revision > 0), settings_json TEXT NOT NULL)');
  const fetch = db.prepare('SELECT revision, settings_json FROM tori_owner_settings WHERE workspace_id = ?');
  const insert = db.prepare('INSERT INTO tori_owner_settings (workspace_id, revision, settings_json) VALUES (?, ?, ?) ON CONFLICT(workspace_id) DO NOTHING');
  const update = db.prepare('UPDATE tori_owner_settings SET revision = ?, settings_json = ? WHERE workspace_id = ? AND revision = ?');
  return {
    async load() {
      const row = fetch.get(workspaceId);
      if (!row) return undefined;
      const revision = row.revision;
      if (typeof revision !== 'number' || typeof row.settings_json !== 'string') throw new Error('TORI_SETTINGS_CORRUPT');
      const state = JSON.parse(row.settings_json) as SettingsRecord;
      if (!state || state.revision !== revision || typeof state.instructions !== 'string' || !Array.isArray(state.connections)) {
        throw new Error('TORI_SETTINGS_CORRUPT');
      }
      return state;
    },
    async compareAndSet(expected, next) {
      if (!Number.isSafeInteger(expected) || expected < 0 || next.revision !== expected + 1 ||
          !Number.isSafeInteger(next.revision)) throw new Error('TORI_SETTINGS_CAS_INVALID');
      const value = JSON.stringify(next);
      const result = expected === 0 ? insert.run(workspaceId, next.revision, value) : update.run(next.revision, value, workspaceId, expected);
      return result.changes === 1;
    },
  };
}
