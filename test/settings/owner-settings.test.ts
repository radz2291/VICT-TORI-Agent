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
  const pinned = await service.resolveAppliedSelection(3);
  assert.equal(f.secrets.get(pinned.credentialRef), privateText);
  await service.rotate(3, id, 'fixture-replacement');
  await assert.rejects(service.resolveAppliedSelection(3), { code: 'TORI_SETTINGS_STALE' });
  const next = await service.resolveAppliedSelection(4);
  assert.notEqual(next.credentialRef, pinned.credentialRef);
  assert.equal(f.secrets.get(next.credentialRef), 'fixture-replacement');
  assert.equal(f.secrets.get(pinned.credentialRef), privateText);
  assert.equal(next.connectionRevision, 3);
  const serialized = JSON.stringify(await service.view());
  for (const forbidden of [privateText, 'fixture-replacement', pinned.credentialRef, next.credentialRef, 'credentialRef']) {
    assert.ok(!serialized.includes(forbidden));
  }
  await service.setEnabled(4, id, false);
  await assert.rejects(service.resolveAppliedSelection(5, choice(id)), { code: 'TORI_SELECTION_UNAVAILABLE' });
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
  ]) await assert.rejects(service.resolveAppliedSelection(2, bad), { code: 'TORI_SELECTION_UNAVAILABLE' });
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
    const start = await reopened.resolveAppliedSelection(4);
    assert.equal(start.appliedInstructions, undefined);
    assert.equal(start.selection.thinking, 'high');
    assert.ok(Object.isFrozen(start.selection));
    assert.ok(Object.isFrozen(start.selection.tools));
    assert.ok(Object.isFrozen(start.selection.tools[0]));
    assert.deepEqual((await reopened.resolveAppliedSelection(4, undefined, { ...choice(id), tools: [] })).selection.tools, []);
    assert.deepEqual((await reopened.resolveAppliedSelection(4, choice(id), { ...choice(id), tools: [] })).selection.tools, [read]);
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
  const before = await service.resolveAppliedSelection(3);
  await assert.rejects(service.setModels(3, id, ['model-b']), { code: 'TORI_SETTINGS_INVALID' });
  const changed = await service.setModels(3, id, ['model-other']);
  assert.equal(changed.defaultSelection, undefined);
  await assert.rejects(service.resolveAppliedSelection(4, choice(id)), { code: 'TORI_SELECTION_UNAVAILABLE' });
  assert.equal(before.selection.modelId, 'model-a');
  assert.equal((await service.resolveAppliedSelection(4, { ...choice(id), modelId: 'model-other' })).selection.modelId, 'model-other');
});


test('only explicit Apply makes a draft available to the next turn; exact private revisions survive reopen', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'tori-applied-instructions-'));
  const path = join(dir, 'fixture.sqlite');
  let db = new DatabaseSync(path);
  try {
    const dep = fixture(createSqliteSettingsRepository(db, 'workspace-fixture'));
    let owner = createOwnerSettings(dep);
    const id = (await owner.add(0, a, privateText)).connections[0]!.id;
    await owner.setEnabled(1, id, true);
    await owner.setDefault(2, choice(id));
    await owner.setInstructions(3, 'Private revision A.');
    const beforeApply = await owner.resolveAppliedSelection(4);
    assert.equal(beforeApply.appliedInstructions, undefined);
    assert.doesNotMatch(JSON.stringify(beforeApply), /Private revision A/);
    const race = await Promise.allSettled([owner.applyInstructions(4), owner.applyInstructions(4)]);
    assert.equal(race.filter(r => r.status === 'fulfilled').length, 1);
    assert.equal(race.filter(r => r.status === 'rejected' && r.reason.code === 'TORI_SETTINGS_STALE').length, 1);
    const running = await owner.resolveAppliedSelection(5);
    assert.deepEqual(running.appliedInstructions, { revision: 5, text: 'Private revision A.' });
    await owner.setInstructions(5, 'Private revision B.');
    assert.deepEqual((await owner.resolveAppliedSelection(6)).appliedInstructions, running.appliedInstructions);
    assert.ok(!JSON.stringify(await owner.view()).includes('Private revision A.'));
    await owner.applyInstructions(6);
    const next = await owner.resolveAppliedSelection(7);
    assert.deepEqual(next.appliedInstructions, { revision: 7, text: 'Private revision B.' });
    assert.equal(running.appliedInstructions?.text, 'Private revision A.');
    await assert.rejects(owner.resolveAppliedSelection(6), { code: 'TORI_SETTINGS_STALE' });

    db.close();
    db = new DatabaseSync(path);
    owner = createOwnerSettings({ ...dep, repository: createSqliteSettingsRepository(db, 'workspace-fixture') });
    const foreign = createOwnerSettings({ ...dep, repository: createSqliteSettingsRepository(db, 'second-workspace') });
    assert.deepEqual((await owner.resolveAppliedSelection(7)).appliedInstructions, next.appliedInstructions);
    assert.deepEqual(await owner.readAppliedInstructions(5), running.appliedInstructions);
    await assert.rejects(foreign.readAppliedInstructions(5), { code: 'TORI_SELECTION_UNAVAILABLE' });
    db.prepare('UPDATE tori_applied_agent_instructions SET instructions = ? WHERE workspace_id = ? AND revision = ?')
      .run('Tampered material.', 'workspace-fixture', 5);
    await assert.rejects(owner.readAppliedInstructions(5), { code: 'TORI_SETTINGS_STORE_UNAVAILABLE' });
    assert.equal((await owner.resolveAppliedSelection(7)).appliedInstructions?.text,'Private revision B.');
  } finally {
    db.close();
    await rm(path, { force: true });
    await rmdir(dir);
  }
});

test('tilde-bearing model requires exact installed registry membership, not a custom or other registered route', async()=>{
  const f=fixture();
  const exact='~anthropic/claude-sonnet-latest';
  const api=createOwnerSettings({...f,catalog:{modes:[{id:'plain',capabilities:[]}],routes:[
    {id:'installed',nativeRegistry:true,models:[{id:'normal'},{id:exact}]},
    {id:'other-installed',nativeRegistry:true,models:[{id:'normal'}]},
    {id:'not-native',models:[{id:exact}]},
    {id:'custom',customEndpoint:true,models:[]},
  ]},normalizeEndpoint(_route,input){assert.match(input,/^https:\/\//);return input;}});
  const aliasFor=(routeId:string)=>({routeId,label:'Fixture account',modelIds:[exact]});
  for(const routeId of ['not-native','other-installed']){
    await assert.rejects(api.add(0,aliasFor(routeId),privateText),{code:'TORI_SETTINGS_INVALID'});
  }
  await assert.rejects(api.add(0,{...aliasFor('custom'),endpoint:'https://example.invalid/v1'},privateText),
    {code:'TORI_SETTINGS_INVALID'});
  assert.equal(f.secrets.size,0);
  const created=await api.add(0,{...aliasFor('installed'),modelIds:['normal']},privateText);
  const id=created.connections[0]!.id;
  await assert.rejects(api.setModels(1,id,[exact+'-unregistered']),{code:'TORI_SETTINGS_INVALID'});
  await api.setModels(1,id,[exact]);
  await api.setEnabled(2,id,true);
  const selection={connectionId:id,modelId:exact,modeId:'plain',tools:[]};
  assert.deepEqual((await api.setDefault(3,selection)).defaultSelection,selection);
  assert.equal((await api.resolveAppliedSelection(4)).selection.modelId,exact);
});
