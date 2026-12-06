import assert from 'node:assert/strict';
import { mkdtemp, rm, rmdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createSqliteSettingsRepository } from '../../src/settings/sqlite-settings-repository.ts';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { createOwnerSettings, type SettingsRepository, type SettingsRecord } from '../../src/settings/owner-settings.ts';
const cat = {
  routes: [
    { id: 'fixture-a', models: [{ id: 'model-a', thinking: ['high'] as const }] },
    { id: 'fixture-b', models: [{ id: 'model-b' }] },
  ],
  modes: [{ id: 'plan', capabilities: [{ capabilityId: 'read', capabilityRevision: '1' }] }],
};
const a = { label: 'A', routeId: 'fixture-a', modelIds: ['model-a'] };
const privateText = 'fixture-private-credential';
const trap = { label: 'A', routeId: 'fixture-a', modelIds: ['model-a'], baseUrl: 'https://example.invalid/' };
const read = { capabilityId: 'read', capabilityRevision: '1' };
const choice = (id: string) => ({ connectionId: id, modelId: 'model-a', modeId: 'plan', tools: [read] });
function fixture(repo?: SettingsRepository) {
  let state: SettingsRecord | undefined;
  const repository = repo ?? {
    async load() { return structuredClone(state); },
    async compareAndSet(revision: number, next: SettingsRecord) {
      if ((state?.revision ?? 0) !== revision) return false;
      state = structuredClone(next);
      return true;
    },
  };
  const secrets = new Map<string, string>();
  const credentials = {
    async put(ref: string, value: string) { secrets.set(ref, value); },
    async retire(ref: string) { secrets.delete(ref); },
  };
  return { repository, secrets, credentials, catalog: cat };
}

test('add, test, enable, select, rotate, disable and remove; view hides secret and opaque slot', async () => {
  const f = fixture();
  let checks = 0;
  const service = createOwnerSettings({
    ...f,
    async probe({ routeId, modelId, credentialRef }) {
      checks++;
      assert.equal(routeId, 'fixture-a');
      assert.equal(modelId, 'model-a');
      assert.equal(f.secrets.get(credentialRef), privateText);
      return 'passed';
    },
  });
  const created = await service.add(0, a, privateText);
  const id = created.connections[0]!.id;
  assert.equal(created.connections[0]!.enabled, false);
  assert.equal(await service.test(1, id, 'model-a'), 'passed');
  assert.equal(checks, 1);
  await assert.rejects(service.setDefault(1, choice(id)), { code: 'TORI_SELECTION_UNAVAILABLE' });
  await service.setEnabled(1, id, true);
  await service.setDefault(2, choice(id));
  const pinned = await service.resolveSelection(3);
  assert.equal(f.secrets.get(pinned.credentialRef), privateText);
  await service.rotate(3, id, 'fixture-replacement');
  await assert.rejects(service.resolveSelection(3), { code: 'TORI_SETTINGS_STALE' });
  const next = await service.resolveSelection(4);
  assert.notEqual(next.credentialRef, pinned.credentialRef);
  assert.equal(f.secrets.get(next.credentialRef), 'fixture-replacement');
  assert.equal(f.secrets.get(pinned.credentialRef), privateText);
  assert.equal(next.connectionRevision, 3);
  const serialized = JSON.stringify(await service.view());
  for (const forbidden of [privateText, 'fixture-replacement', pinned.credentialRef, next.credentialRef, 'credentialRef']) {
    assert.ok(!serialized.includes(forbidden));
  }
  await service.setEnabled(4, id, false);
  await assert.rejects(service.resolveSelection(5, choice(id)), { code: 'TORI_SELECTION_UNAVAILABLE' });
  const removed = await service.remove(5, id);
  assert.equal(removed.cleanup, 'completed');
  assert.deepEqual(removed.settings.connections, []);
  assert.equal(f.secrets.has(next.credentialRef), false);
});

test('rejects unknown destinations, stale writes, unsanctioned mode/tool/thinking, and redacts probe errors', async () => {
  const f = fixture();
  const service = createOwnerSettings({ ...f, async probe() { throw new Error(privateText); } });
  await assert.rejects(service.add(0, trap, privateText), { code: 'TORI_SETTINGS_INVALID' });
  assert.equal(f.secrets.size, 0);
  const r = await service.add(0, a, privateText);
  const id = r.connections[0]!.id;
  await service.setEnabled(1, id, true);
  await assert.rejects(service.rotate(1, id, 'stale'), { code: 'TORI_SETTINGS_STALE' });
  for (const bad of [
    { ...choice(id), thinking: 'off' }, { ...choice(id), modelId: 'unknown' },
    { ...choice(id), modeId: 'unknown' },
    { ...choice(id), tools: [{ capabilityId: 'write', capabilityRevision: '2' }] },
  ]) await assert.rejects(service.resolveSelection(2, bad), { code: 'TORI_SELECTION_UNAVAILABLE' });
  assert.equal(await service.test(2, id, 'model-a'), 'unavailable');
  assert.equal(await service.test(2, id, 'model-b'), 'unsupported');
  assert.equal(f.secrets.size, 1);
});

test('preserves explicit settings across a real repository reopen and chooses request then session then default', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'tori-settings-test-'));
  const path = join(dir, 'fixture.sqlite');
  let db = new DatabaseSync(path);
  try {
    const dep = fixture(createSqliteSettingsRepository(db, 'workspace-fixture'));
    const one = createOwnerSettings(dep);
    const state = await one.add(0, a, privateText);
    const id = state.connections[0]!.id;
    await one.setEnabled(1, id, true);
    await one.setInstructions(2, 'First-agent guidance.');
    await one.setDefault(3, { ...choice(id), thinking: 'high' });
    db.close();
    db = new DatabaseSync(path);
    const reopened = createOwnerSettings({ ...dep, repository: createSqliteSettingsRepository(db, 'workspace-fixture') });
    const untouched = createOwnerSettings({ ...dep, repository: createSqliteSettingsRepository(db, 'other-fixture') });
    assert.equal((await untouched.view()).revision, 0);
    assert.ok(!JSON.stringify(db.prepare('SELECT settings_json FROM tori_owner_settings').all()).includes(privateText));
    const start = await reopened.resolveSelection(4);
    assert.equal(start.instructions, 'First-agent guidance.');
    assert.equal(start.selection.thinking, 'high');
    assert.deepEqual((await reopened.resolveSelection(4, undefined, { ...choice(id), tools: [] })).selection.tools, []);
    assert.deepEqual((await reopened.resolveSelection(4, choice(id), { ...choice(id), tools: [] })).selection.tools, [read]);
  } finally {
    db.close();
    await rm(path, { force: true });
    await rmdir(dir);
  }
});

test('one competing update wins and the explicit CAS loser retires its unreferenced credential', async () => {
  const f = fixture();
  const service = createOwnerSettings(f);
  const race = await Promise.allSettled([service.add(0, a, privateText), service.add(0, a, 'other-fixture')]);
  assert.equal(race.filter(r => r.status === 'fulfilled').length, 1);
  assert.equal(race.filter(r => r.status === 'rejected' && r.reason.code === 'TORI_SETTINGS_STALE').length, 1);
  assert.equal((await service.view()).connections.length, 1);
  assert.equal(f.secrets.size, 1);
});

test('model eligibility edits affect only future admissions and clear a default pointing at a removed model', async () => {
  const f = fixture();
  const service = createOwnerSettings({
    ...f, catalog: {
      ...cat, routes: [
        { id: 'fixture-a', models: [{ id: 'model-a' }, { id: 'model-other' }] },
        cat.routes[1]!,
      ],
    },
  });
  const created = await service.add(0, a, privateText);
  const id = created.connections[0]!.id;
  await service.setEnabled(1, id, true);
  await service.setDefault(2, choice(id));
  const before = await service.resolveSelection(3);
  await assert.rejects(service.setModels(3, id, ['model-b']), { code: 'TORI_SETTINGS_INVALID' });
  const changed = await service.setModels(3, id, ['model-other']);
  assert.equal(changed.defaultSelection, undefined);
  await assert.rejects(service.resolveSelection(4, choice(id)), { code: 'TORI_SELECTION_UNAVAILABLE' });
  assert.equal(before.selection.modelId, 'model-a');
  assert.equal((await service.resolveSelection(4, { ...choice(id), modelId: 'model-other' })).selection.modelId, 'model-other');
});
