import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test, { type TestContext } from 'node:test';
import { stringify } from 'yaml';
import {
  bindCompiledExtensionCandidate, ExtensionResolutionError, loadExtensionPackage, resolveExtensionCandidate,
  type CandidatePackage, type RegisteredContribution,
} from '../../src/extensions/index.ts';

const hash = (character: string) => 'sha256:' + character.repeat(64);
const compatibility = { extensionApi: '1.2.4', vict: '0.4.0-rc.1', renderer: '0.4.0-rc.1', packageSetDigest: hash('a') };
const expected = { release: 'rel_8e4b0b', occurrence: 4 };
const planned = { ...expected, occurrence: '4' };
const source = 'capabilities: []\n';
const grant = 'workspace.activity.read:tori.daily-brief';
const daily = 'tori.daily-brief';
const check = 'tori.scheduled-check';
const canary = 'private_config_value_not_visible_in_lock';

const contribution = (id: string, module = 'declaration/main.yaml') => ({
  kind: 'capability' as const, id: id + '.run', revision: '1', scope: 'workspace' as const, effect: 'read',
  contract: id + '.call@1', implementation: id + '.native@1', module,
});
const binding = (value: ReturnType<typeof contribution>, extensionId: string): RegisteredContribution => ({
  kind: value.kind, id: value.id, revision: value.revision, scope: value.scope, effect: value.effect,
  contract: value.contract, implementation: value.implementation, extensionId, implementationDigest: hash('b'),
});
const manifest = (id: string, options: Record<string, unknown> = {}) => ({
  format: 'tori.extension@1',
  id, version: '1.0.0',
  requires: { extensionApi: '^1.0', vict: '0.4.0-rc.1', renderer: '0.4.0-rc.1', extensions: {} },
  modules: ['declaration/main.yaml'],
  contributions: [contribution(id)],
  grants: [],
  ...options,
});
const configSchema = JSON.stringify({
  type: 'object', additionalProperties: false,
  properties: {
    hour: { type: 'string', enum: ['08:30', '09:00'], default: '08:30', workspaceConfigurable: true },
    label: { type: 'string', default: 'Daily Brief' },
    workspaceLabel: { type: 'string' },
  },
  required: ['workspaceLabel'],
});

function make(
  t: TestContext, m: Record<string, unknown> | string, files: Record<string, string> = { 'declaration/main.yaml': source },
) {
  const root = mkdtempSync(join(tmpdir(), 'tori-ext-proof-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  for (const [path, data] of Object.entries(files)) {
    const segments = path.split('/');
    mkdirSync(join(root, ...segments.slice(0, -1)), { recursive: true });
    writeFileSync(join(root, path), data);
  }
  writeFileSync(join(root, 'extension.yaml'), typeof m === 'string' ? m : stringify(m));
  return root;
}
const errorIs = (code: string) => (e: unknown) => e instanceof ExtensionResolutionError && e.code === code;
const resolve = (packages: CandidatePackage[], overrides: Partial<Parameters<typeof resolveExtensionCandidate>[0]> = {}) =>
  resolveExtensionCandidate({
    packages, expected, compatibility,
    registry: { grants: [grant], contributions: [binding(contribution(daily), daily), binding(contribution(check), check)] },
    ...overrides,
  });

test('frozen snapshot composes in dependency order, pins registry, and reproducibly locks exact input', t => {
  const a = { snapshot: loadExtensionPackage(make(t, manifest(daily))) };
  const needsDaily = manifest(check, {
    requires: { extensionApi: '^1.1', vict: '0.4.0-rc.1', extensions: { [daily]: '^1.0' } },
  });
  const b = { snapshot: loadExtensionPackage(make(t, needsDaily)) };
  const candidate = resolve([b, a]);
  const other = resolve([a, b]);
  assert.equal(candidate.lockJson, other.lockJson);
  assert.equal(candidate.lockDigest, other.lockDigest);
  assert.equal(candidate.candidateDigest, other.candidateDigest);
  assert.deepEqual(candidate.lock.dependencyOrder, [daily, check]);
  assert.deepEqual(candidate.modules.map(module => [module.extensionId, module.source]), [[daily, source], [check, source]]);
  assert.deepEqual(candidate.lock.packages[1]?.dependencies[0]?.resolved, { version: '1.0.0', digest: a.snapshot.digest });
  assert.equal(candidate.contributions[0]?.implementationDigest, hash('b'));
  assert.equal(candidate.lock.compatibility.packageSetDigest, hash('a'));
  assert.deepEqual(candidate.expected, planned);
  assert.throws(() => Object.assign(candidate.modules[0]!, { source: 'forged' }), TypeError);
  assert.throws(() => Object.assign(a.snapshot.manifest, { id: 'tori.forged' }), TypeError);
  assert.throws(() => resolve([{ snapshot: { ...a.snapshot } }]), errorIs('EXTENSION_INVALID_SNAPSHOT'));
  const original = bindCompiledExtensionCandidate(candidate, { applicationVersion: 'app_1', releaseVersion: 'rel_2' });
  const changed = bindCompiledExtensionCandidate(candidate, { applicationVersion: 'app_1', releaseVersion: 'rel_3' });
  assert.notEqual(original.approvalTargetDigest, changed.approvalTargetDigest);
  const newBase = resolve([a, b], { expected: { ...expected, occurrence: 6 } });
  assert.equal(newBase.lockDigest, candidate.lockDigest);
  assert.notEqual(newBase.candidateDigest, candidate.candidateDigest);
  assert.throws(() => bindCompiledExtensionCandidate({ ...candidate }, {
    applicationVersion: 'app_1', releaseVersion: 'rel_2',
  }), errorIs('EXTENSION_INVALID_CANDIDATE'));
});

test('keeps authored module order inside one package and locks exact source', t => {
  const files = { 'declaration/z.yaml': 'resources: []\n', 'declaration/main.yaml': source };
  const ordered = ['declaration/z.yaml', 'declaration/main.yaml'];
  const first = loadExtensionPackage(make(t, manifest(daily, { modules: ordered }), files));
  const second = loadExtensionPackage(make(t, manifest(daily, { modules: [...ordered].reverse() }), files));
  assert.deepEqual(resolve([{ snapshot: first }]).modules.map(m => m.path), ordered);
  assert.notEqual(first.digest, second.digest);
});

test('config precedence and required/enum/secret slot protections; receipt contains only config digest', t => {
  const m = manifest(daily, { configSchema: 'config.schema.json', grants: [grant], secretSlots: ['providerKey'] });
  const snapshot = loadExtensionPackage(make(t, m, {
    'declaration/main.yaml': source, 'config.schema.json': configSchema,
  }));
  assert.throws(() => resolve([{ snapshot }]), errorIs('EXTENSION_CONFIG_REQUIRED'));
  const installation = { workspaceLabel: canary, hour: '09:00' };
  const candidate = resolve([{ snapshot, installation, workspace: { hour: '08:30' } }]);
  assert.equal(candidate.config[daily]?.label, 'Daily Brief');
  assert.equal(candidate.config[daily]?.hour, '08:30');
  assert.ok(candidate.lock.packages[0]?.configDigest.startsWith('sha256:'));
  assert.equal(candidate.lockJson.includes(canary), false);
  assert.deepEqual(candidate.lock.packages[0]?.secretSlots, ['providerKey']);
  assert.notEqual(candidate.lockDigest, resolve([{ snapshot, installation }]).lockDigest);
  assert.throws(() => resolve([{ snapshot, installation, workspace: { hour: 'invalid' } }]), errorIs('EXTENSION_CONFIG_ENUM'));
  assert.throws(() => resolve([{ snapshot, installation, workspace: { label: 'other' } }]), errorIs('EXTENSION_CONFIG_NOT_WORKSPACE_SCOPED'));
  assert.throws(() => resolve([{ snapshot, installation: { ...installation, providerKey: canary } }]), errorIs('EXTENSION_UNKNOWN_CONFIG'));
  const rogue = configSchema.replace('workspaceLabel', 'providerKey');
  assert.throws(() => loadExtensionPackage(make(t, m, {
    'declaration/main.yaml': source, 'config.schema.json': rogue,
  })), errorIs('EXTENSION_SECRET_IN_CONFIG'));
});

test('required removal, incompatible kit/dependency, duplicate IDs and cycles fail closed', t => {
  const requires = (id: string, constraint: string) => ({
    extensionApi: '^1.0', vict: '0.4.0-rc.1', extensions: { [id]: constraint },
  });
  const a = { snapshot: loadExtensionPackage(make(t, manifest(daily, { requires: requires(check, '^1.0') }))) };
  const b = { snapshot: loadExtensionPackage(make(t, manifest(check, { requires: requires(daily, '^1.0') }))) };
  assert.throws(() => resolve([a]), errorIs('EXTENSION_MISSING_DEPENDENCY'));
  assert.throws(() => resolve([a, a]), errorIs('EXTENSION_DUPLICATE_PACKAGE'));
  assert.throws(() => resolve([a, b]), errorIs('EXTENSION_DEPENDENCY_CYCLE'));
  assert.throws(() => resolve([a], { compatibility: { ...compatibility, vict: '0.4.0' } }), errorIs('EXTENSION_INCOMPATIBLE_KIT'));
  const upgraded = { snapshot: loadExtensionPackage(make(t, manifest(check, { version: '2.0.0' }))) };
  assert.throws(() => resolve([a, upgraded]), errorIs('EXTENSION_INCOMPATIBLE_DEPENDENCY'));
});

test('optional dependencies may keep an exact VICT fragment out of the candidate', t => {
  const main = contribution(daily);
  const optional = { ...contribution(daily, 'declaration/optional.yaml'), id: daily + '.optional', whenDependency: check };
  const m = (condition: Record<string, unknown>) => manifest(daily, {
    modules: ['declaration/main.yaml', 'declaration/optional.yaml'],
    contributions: [main, optional],
    requires: { extensionApi: '^1.0', vict: '0.4.0-rc.1', extensions: { [check]: condition } },
  });
  const files = { 'declaration/main.yaml': source, 'declaration/optional.yaml': 'workflows: []\n' };
  const a = { snapshot: loadExtensionPackage(make(t, m({ version: '^1.0', optional: true }), files)) };
  const b = { snapshot: loadExtensionPackage(make(t, manifest(check))) };
  const registry = { grants: [], contributions: [binding(main, daily), binding(optional, daily), binding(contribution(check), check)] };
  const missing = resolve([a], { registry });
  assert.deepEqual(missing.modules.map(m => m.path), ['declaration/main.yaml']);
  assert.equal(missing.lock.packages[0]?.dependencies[0]?.resolved, null);
  assert.deepEqual(missing.diagnostics, [{
    extensionId: daily, dependencyId: check, code: 'OPTIONAL_EXTENSION_MISSING', disabledContributions: [optional.id],
  }]);
  const present = resolve([a, b], { registry });
  assert.equal(present.diagnostics.length, 0);
  assert.equal(present.modules.length, 3);
  assert.ok(present.contributions.some(c => c.id === optional.id));
  assert.notEqual(missing.lockDigest, present.lockDigest);
  assert.throws(() => loadExtensionPackage(make(t, m({ version: '^1.0', optional: false }), files)), errorIs('EXTENSION_INVALID_CONDITION'));
  assert.throws(() => loadExtensionPackage(make(t, { ...m({ version: '^1.0', optional: true }),
    contributions: [main, { ...optional, module: main.module }] }, files)), errorIs('EXTENSION_MIXED_CONDITION'));
});

test('no package chooses its binding, contract, effects or grants', t => {
  assert.throws(() => resolve([{ snapshot: loadExtensionPackage(make(t, manifest(daily, {
    contributions: [{ ...contribution(daily), implementation: 'tori.elevated.do@1' }],
  }))) }]), errorIs('EXTENSION_UNREGISTERED_CONTRIBUTION'));
  assert.throws(() => resolve([{ snapshot: loadExtensionPackage(make(t, manifest(daily, {
    contributions: [{ ...contribution(daily), contract: daily + '.call@2', effect: 'write' }],
  }))) }]), errorIs('EXTENSION_UNREGISTERED_CONTRIBUTION'));
  assert.throws(() => resolve([{ snapshot: loadExtensionPackage(make(t, manifest(daily, {
    grants: ['workspace.credential.read'],
  }))) }]), errorIs('EXTENSION_UNKNOWN_GRANT'));
  assert.throws(() => loadExtensionPackage(make(t, manifest(daily, {
    contributions: [{ ...contribution(daily), id: check + '.run' }],
  }))), errorIs('EXTENSION_NAMESPACE'));
  assert.throws(() => loadExtensionPackage(make(t, manifest(daily, {
    contributions: [{ ...contribution(daily), implementation: 'file:../local.js' }],
  }))), errorIs('EXTENSION_INVALID_VALUE'));
});

test('filenames, duplicate YAML/JSON keys, unsupported tags/aliases and symlinks are rejected', t => {
  const base = manifest(daily);
  for (const path of ['../local.yaml', '/private.yaml', 'a//b.yaml', 'c:\\a.yaml', 'https://host/path.yaml', 'a/../b.yaml',
    'a/NUL.yaml', 'a/nul.yaml', 'extension.yaml', 'a.yaml.']) {
    assert.throws(() => loadExtensionPackage(make(t, { ...base, modules: [path] })), { name: 'ExtensionResolutionError' });
  }
  assert.throws(() => loadExtensionPackage(make(t, stringify(base) + 'id: tori.duplicate\n')), errorIs('EXTENSION_INVALID_DATA'));
  assert.throws(() => loadExtensionPackage(make(t, { ...base, modules: [base.modules[0], base.modules[0]] })), errorIs('EXTENSION_DUPLICATE'));
  assert.throws(() => loadExtensionPackage(make(t, stringify(base).replace('tori.daily-brief\n', '!!str tori.daily-brief\n'))),
    errorIs('EXTENSION_UNSAFE_YAML'));
  assert.throws(() => loadExtensionPackage(make(t, stringify(base).replace('tori.daily-brief\n', '*foreign\n'))),
    errorIs('EXTENSION_UNSAFE_YAML'));
  assert.throws(() => loadExtensionPackage(make(t, { ...base, configSchema: 'config.schema.json' }, {
    'declaration/main.yaml': source,
    'config.schema.json': '{"type":"object","type":"object","additionalProperties":false,"properties":{}}',
  })), errorIs('EXTENSION_INVALID_DATA'));
  const fixture = make(t, base, { 'actual/main.yaml': source });
  symlinkSync(join(fixture, 'actual'), join(fixture, 'declaration'), 'junction');
  assert.throws(() => loadExtensionPackage(fixture), errorIs('EXTENSION_UNSAFE_PATH'));
  const leaf = make(t, base, { 'declaration/other.yaml': source });
  symlinkSync(join(leaf, 'declaration/other.yaml'), join(leaf, 'declaration/main.yaml'));
  assert.throws(() => loadExtensionPackage(leaf), errorIs('EXTENSION_UNSAFE_PATH'));
});

test('edited content and same-version replacement invalidate previous review without rereading snapshots', t => {
  const root = make(t, manifest(daily));
  const first = loadExtensionPackage(root);
  const old = resolve([{ snapshot: first }]);
  writeFileSync(join(root, 'declaration/main.yaml'), 'workflows: []\n');
  const second = loadExtensionPackage(root);
  assert.notEqual(first.digest, second.digest);
  assert.equal(first.modules[0]?.source, source);
  assert.notEqual(old.candidateDigest, resolve([{ snapshot: second }]).candidateDigest);
  assert.throws(() => resolve([{ snapshot: second }], { previousLock: old.lock }), errorIs('EXTENSION_VERSION_CONFLICT'));
  assert.throws(() => resolve([{ snapshot: second }], { knownVersions: old.lock.packages }), errorIs('EXTENSION_VERSION_CONFLICT'));
});

test('documented per-file and total reads refuse bytes explicitly instead of truncating source', t => {
  const content = 'description: ' + 'a'.repeat(4096) + '\n';
  const root = make(t, manifest(daily), { 'declaration/main.yaml': content });
  assert.throws(() => loadExtensionPackage(root, { limits: { fileBytes: 1024 } }), errorIs('EXTENSION_PACKAGE_READ_LIMIT'));
  assert.throws(() => loadExtensionPackage(root, { limits: { fileBytes: 4200, packageBytes: 4350 } }), errorIs('EXTENSION_PACKAGE_READ_LIMIT'));
  const ok = loadExtensionPackage(root, { limits: { fileBytes: 8192, packageBytes: 16384 } });
  assert.equal(ok.modules[0]?.source, content);
});
