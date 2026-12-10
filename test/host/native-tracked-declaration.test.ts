import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import { mkdtempSync, readFileSync, readdirSync, realpathSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { AgentProfileRegistry } from '@victframework/runtime';
import { checked } from '@victframework/scaffolder/composite';
import { openNativeFixture } from '../../src/host/native-fixture.ts';

test('the offline native host executes both tracked Foundry profiles without generating a shadow declaration', async () => {
  const root = fileURLToPath(new URL('../../declaration/', import.meta.url));
  const { candidate, plan, sourceEvidence } = checked(root, {});
  const profiles = candidate.assembly.agents;
  assert.deepEqual(profiles.map(profile => profile.id), ['tori', 'tori.reviewer']);
  assert.deepEqual(candidate.assembly.triggers, []);
  assert.deepEqual(candidate.assembly.workflows, []);
  assert.deepEqual(sourceEvidence.files.map(file => file.file).sort(), [
    'app.yaml', 'declarations/reviewer.yaml', 'declarations/tori.yaml',
  ]);
  for (const file of sourceEvidence.files) {
    assert.equal(createHash('sha256').update(readFileSync(join(root, file.file))).digest('hex'), file.sha256);
  }
  const registry = new AgentProfileRegistry();
  registry.installArtifacts([
    { kind: 'instructions', id: 'tori.fixture.instructions', revision: '1', text: 'Synthetic qualification only. No live provider or external tools.' },
    { kind: 'instructions', id: 'tori.reviewer.instructions', revision: '1', text: 'Review the user-visible conversation. Identify gaps and suggest improvements.' },
    { kind: 'memory-policy', id: 'tori.fixture.memory', revision: '1',
      config: { lastMessages: 4, workingMemory: { enabled: false }, semanticRecall: false } },
  ]);
  const base = realpathSync(fileURLToPath(new URL('../../.local-vict/', import.meta.url)));
  const directory = mkdtempSync(join(base, 'tracked-declaration-proof-'));
  try {
    const runtime = await openNativeFixture({ directory, vaultKey: randomBytes(32) });
    try {
      const sessions = runtime.sessions();
      assert.deepEqual(sessions.map(session => session.profileId), profiles.map(profile => profile.id));
      const inspection = await runtime.inspectNative?.();
      assert.equal(inspection?.state, 'available');
      if (inspection?.state !== 'available') throw new Error('Same-host inspection unavailable');
      assert.equal(inspection.selection.appId, candidate.declaration.id);
      assert.equal(inspection.selection.appVersion, plan.applicationVersion);
      assert.deepEqual(inspection.profiles.map(profile => profile.id), profiles.map(profile => profile.id));
      assert.deepEqual(inspection.limits, { browserUi: 'not-observed', executedTurns: 'not-inspected' });
      for (const profile of profiles) {
        const evidence = sourceEvidence.entries.find(entry => entry.key === 'agent:' + profile.id + '@' + profile.revision);
        assert.ok(evidence?.purpose?.text);
        const session = sessions.find(session => session.profileId === profile.id);
        assert.ok(session);
        const definition = registry.registerProfile(profile);
        const activation = registry.activateAgentProfile({ id: profile.id, revision: profile.revision });
        const prompt = 'Verify the offline profile. ' + 'A'.repeat(8_100);
        assert.deepEqual(profile.turnPolicy, { schema: 'vict.agent-turn-policy@2', mode: 'until-completion-or-cancel' });
        const started = await runtime.start(session.id, prompt);
        const settled = await started.outcomePromise;
        assert.equal(settled.status, 'completed');
        assert.equal((await runtime.history(session.id)).find(row => row.role === 'user')?.text, prompt);
        const binding = settled.admission;
        assert.ok(binding);
        assert.equal(binding.applicationId, candidate.declaration.id);
        assert.equal(binding.agentProfileVersion, definition.agentProfileVersion);
        assert.equal(binding.activationVersion, activation.activationVersion);
        assert.equal(binding.providerId, profile.modelProfile.provider);
        assert.deepEqual(binding.allowedTools, []);
        assert.equal(binding.applicationReleaseVersion, inspection.selection.releaseVersion);
        const inspected = inspection.profiles.find(row => row.id === profile.id);
        assert.equal(binding.agentProfileVersion, inspected?.profileVersion);
        assert.equal(binding.activationVersion, inspected?.activationVersion);
      }

      assert.ok(!readdirSync(directory).some(name => name.startsWith('native-release-')));
    } finally {
      await runtime.close();
      assert.deepEqual(await runtime.inspectNative?.(), { state: 'unavailable' });
    }
  } finally {
    const resolved = realpathSync(directory);
    if (resolved !== directory || dirname(resolved) !== base) throw new Error('Unexpected test workspace path');
    await rm(resolved, { recursive: true, maxRetries: 5, retryDelay: 100 }).catch(error => {
      // Windows may keep the native SQLite directory open until the test process exits.
      if (process.platform !== 'win32' || !['EPERM', 'EBUSY'].includes(error?.code)) throw error;
    });
  }
});
