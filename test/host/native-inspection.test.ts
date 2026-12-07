import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import test from 'node:test';
import {
  createInMemoryApplicationData, createNativeApplicationHost, prepareNativeAgentApplicationAssembly,
  type ApplicationRenderer, type NativeApplicationMount,
} from '@victframework/application';
import { MASTRA_ADAPTER_COMPATIBILITY } from '@victframework/mastra';
import { AgentProfileRegistry } from '@victframework/runtime';
import { checked, scaffold } from '@victframework/scaffolder/composite';
import { AGENT_PROFILE_SCHEMA, APPLICATION_RELEASE_SCHEMA } from '@victframework/sdk';
import { inspectNativeQualification, type NativeInspectionInput } from '../../src/host/native-inspection.ts';

test('inspects only the current source-matched installed native qualification release', async t => {
  const base = resolve(process.cwd(), '.local-vict');
  mkdirSync(base, { recursive: true });
  const directory = mkdtempSync(join(base, 'tori-native-inspection-'));
  t.after(() => {
    if (dirname(resolve(directory)) !== base) throw new Error('Unexpected fixture directory.');
    rmSync(directory, { recursive: true });
  });

  const appId = 'tori.inspection-proof';
  const appName = 'local-file-source-canary';
  const refs = [{ id: 'tori', revision: '1' }, { id: 'tori.reviewer', revision: '1' }];
  const modules = ['declarations/tori.yaml', 'declarations/reviewer.yaml'];
  const instructions = { id: 'tori.synthetic.instructions', revision: '1' };
  const memoryPolicy = { id: 'tori.synthetic.memory', revision: '1' };
  scaffold(directory, {
    app: { format: 'vict-composite@1', app: { id: appId, revision: '1', name: appName, composition: {} }, modules },
    fragments: refs.map((profile, n) => [modules[n]!, {
      id: n === 0 ? 'tori' : 'reviewer',
      ...(n === 0 ? {
        routes: [{ id: 'home', path: '/', screenId: 'fixture' }],
        screens: [{ id: 'fixture', title: 'Headless qualification fixture', layout: [] }],
      } : {}),
      agents: [{
        schema: AGENT_PROFILE_SCHEMA, ...profile, instructions, memoryPolicy,
        modelProfile: { id: 'fixture-model', revision: '1', provider: 'offline-fixture', routerModel: 'offline-fixture/model' },
        generation: {}, turnPolicy: { maxSteps: 1, maxToolCalls: 0, onLimit: 'fail-closed' },
        adapter: MASTRA_ADAPTER_COMPATIBILITY,
      }],
    }]),
  }, {});
  const { candidate, plan, sourceEvidence } = checked(directory, {});
  const registry = new AgentProfileRegistry();
  registry.installArtifacts([
    { kind: 'instructions', ...instructions, text: 'private-instructions-canary' },
    { kind: 'memory-policy', ...memoryPolicy, config: { lastMessages: 4, workingMemory: { enabled: false }, semanticRecall: false } },
  ]);
  const activations = candidate.assembly.agents.map(profile => {
    registry.registerProfile(profile);
    return registry.activateAgentProfile({ id: profile.id, revision: profile.revision });
  });
  const alias = 'tori-local-inspection-proof';
  const renderer: ApplicationRenderer = {
    id: 'tori.headless-fixture', revision: '1', supportedSurfaceRoles: [],
    render() { throw new Error('Inspection must not render the workspace.'); },
  };
  const dataAdapter = createInMemoryApplicationData([]);
  const deny = async () => { throw new Error('Inspection must not read workflow runtime.'); };
  const mount: NativeApplicationMount = {
    deploymentRef: alias, plan, renderer, dataAdapter, contracts: [], workflows: [],
    releaseManifest: {
      schema: APPLICATION_RELEASE_SCHEMA, applicationId: appId, applicationRevision: '1',
      applicationVersion: plan.applicationVersion, renderer: { id: renderer.id, revision: renderer.revision },
      dataAdapter: { id: dataAdapter.id, revision: dataAdapter.revision }, victCompatibility: '^0.1.0',
      activation: { kind: 'policy', selection: 'latest' },
    },
    runtime: { readSelection: deny, readActivationIdentity: deny },
  };
  const host = createNativeApplicationHost({ appId, alias, graphIds: [], authorize: () => undefined });
  const selection = await host.publish(prepareNativeAgentApplicationAssembly({
    mount, declaredAgentProfiles: refs, agentActivations: activations, contractRefs: [], capabilityRefs: [],
  }), null);
  const expected = { appId, appVersion: plan.applicationVersion, ...selection };
  const permittedFiles = new Set(sourceEvidence.files.map(file => file.file));
  const input: NativeInspectionInput = {
    host, expected,
    source: {
      state: 'saved', evidence: sourceEvidence,
      readFile(path) {
        assert.ok(permittedFiles.has(path));
        return readFileSync(join(directory, path), 'utf8');
      },
    },
    isOpen: () => true,
  };

  const proof = await inspectNativeQualification(input);
  assert.equal(proof.state, 'available');
  if (proof.state !== 'available') throw new Error('Exact installed proof unavailable.');
  assert.equal(proof.selection.releaseVersion, selection.releaseVersion);
  assert.equal(proof.selection.generation, selection.generation);
  assert.equal(proof.selection.appVersion, plan.applicationVersion);
  assert.deepEqual(proof.profiles.map(row => [row.id, row.activationVersion]),
    activations.map(row => [row.profile.profile.id, row.activationVersion]));
  assert.equal(proof.coverage.find(row => row.area === 'agents')?.count, 2);
  assert.deepEqual(proof.limits, { browserUi: 'not-observed', executedTurns: 'not-inspected' });
  assert.doesNotMatch(JSON.stringify(proof), /canary|\.yaml|headless-fixture/);

  assert.deepEqual(await inspectNativeQualification({
    ...input, expected: { ...expected, releaseVersion: 'wrong-release' },
  }), { state: 'stale' });
  assert.deepEqual(await inspectNativeQualification({
    ...input, source: { ...input.source, readFile: path => path === modules[1] ? 'modified' : input.source.readFile(path) },
  }), { state: 'stale' });

  let reads = 0;
  assert.deepEqual(await inspectNativeQualification({
    ...input,
    host: {
      current() { return ++reads === 1 ? host.current() : undefined; },
      inspect: host.inspect,
    },
  }), { state: 'stale' });

  assert.deepEqual(await inspectNativeQualification({
    ...input, isOpen: () => false,
    host: {
      current() { assert.fail('A closed workspace must not read the selected release.'); },
      inspect() { assert.fail('A closed workspace must not inspect.'); },
    },
  }), { state: 'unavailable' });
  let unsafeRead = false;
  assert.deepEqual(await inspectNativeQualification({
    ...input, source: {
      ...input.source,
      evidence: {
        ...sourceEvidence,
        files: [{ file: '../private.yaml', sha256: 'f'.repeat(64) }],
      },
      readFile() { unsafeRead = true; return undefined; },
    },
  }), { state: 'stale' });
  assert.equal(unsafeRead, false);
});
