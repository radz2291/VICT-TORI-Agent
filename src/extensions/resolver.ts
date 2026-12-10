import {
  assertLoadedExtensionPackage, contributionKinds, type ExtensionModule, type ExtensionSnapshot,
  type ManifestContribution,
} from './package.ts';
import { resolveConfig, type ExtensionConfig } from './config.ts';
import { compatible, version } from './compatibility.ts';
import {
  canonical, digest, digestData, distinct, exact, freeze, grant, identifier, order, pin, reference,
  refuse, revision, shape, token,
} from './data.ts';

export type ExtensionKit = Readonly<{extensionApi: string; vict: string; renderer: string; packageSetDigest: string}>;
export type RegisteredContribution = Omit<ManifestContribution, 'module' | 'whenDependency'> & Readonly<{
  extensionId: string;
  implementationDigest: string;
}>;
export type ExtensionRegistry = Readonly<{
  contributions: readonly RegisteredContribution[];
  grants: readonly string[];
}>;
export type SelectionExpectation = Readonly<{release: string | null; occurrence: number | string}>;
export type ExtensionDiagnostic = Readonly<{
  extensionId: string;
  dependencyId: string;
  code: 'OPTIONAL_EXTENSION_MISSING' | 'OPTIONAL_EXTENSION_INCOMPATIBLE';
  disabledContributions: readonly string[];
}>;
export type CandidatePackage = Readonly<{
  snapshot: ExtensionSnapshot;
  /** Trusted nonsecret config only. The host binds declared secret slots outside this API. */
  installation?: ExtensionConfig;
  workspace?: ExtensionConfig;
}>;
export type PackageIdentity = Readonly<{id: string; version: string; digest: string}>;
type ResolvedDependency = Readonly<{
  id: string;
  constraint: string;
  optional: boolean;
  resolved: {version: string; digest: string} | null;
}>;
export type ResolvedContribution = ManifestContribution & Readonly<{extensionId: string; implementationDigest: string}>;
export type LockedPackage = PackageIdentity & Readonly<{
  requires: Omit<ExtensionSnapshot['manifest']['requires'], 'extensions'>;
  configDigest: string;
  configSchemaDigest: string | null;
  dependencies: readonly ResolvedDependency[];
  modules: readonly {path: string; digest: string}[];
  contributions: readonly ResolvedContribution[];
  requestedGrants: readonly string[];
  secretSlots: readonly string[];
  dataSchema: NonNullable<ExtensionSnapshot['manifest']['dataSchema']> | null;
}>;
export type ExtensionLock = Readonly<{
  format: 'tori.extension-lock@1';
  compatibility: ExtensionKit;
  dependencyOrder: readonly string[];
  packages: readonly LockedPackage[];
}>;
export type ResolvedExtensionCandidate = Readonly<{
  lock: ExtensionLock;
  /** Canonical UTF-8 string, suitable for hashing/loading as a read-only candidate artifact. */
  lockJson: string;
  lockDigest: string;
  candidateDigest: string;
  expected: {release: string | null; occurrence: string};
  modules: readonly (ExtensionModule & {extensionId: string})[];
  contributions: readonly ResolvedContribution[];
  /** Host-side transient values; only digests enter review artifacts. Never pass this object wholesale to a UI/model. */
  config: Readonly<Record<string, ExtensionConfig>>;
  diagnostics: readonly ExtensionDiagnostic[];
}>;

const issuedCandidates = new WeakSet<object>();
const versionedKey = (identity: Pick<PackageIdentity, 'id' | 'version'>) => JSON.stringify([identity.id, identity.version]);
const stamp = (input: unknown, target: string) => exact(input, /^[a-zA-Z0-9][a-zA-Z0-9._:-]*$/u, target);

function cleanKit(value: ExtensionKit): ExtensionKit {
  const kit = shape(value, ['extensionApi', 'vict', 'renderer', 'packageSetDigest'], 'release kit');
  return {
    extensionApi: version(kit.extensionApi, 'installed extension api'), vict: version(kit.vict, 'installed VICT'),
    renderer: version(kit.renderer, 'installed renderer'), packageSetDigest: pin(kit.packageSetDigest, 'installed package set'),
  };
}

function cleanExpectation(expected: SelectionExpectation): ResolvedExtensionCandidate['expected'] {
  const p = shape(expected, ['release', 'occurrence'], 'expected selection');
  const release = p.release === null ? null : stamp(p.release, 'expected release');
  const occurrence = typeof p.occurrence === 'number' && Number.isSafeInteger(p.occurrence) ?
    String(p.occurrence) : exact(p.occurrence, /^(?:0|[1-9][0-9]*)$/u, 'selection occurrence');
  if (!/^(?:0|[1-9][0-9]*)$/u.test(occurrence) || ((release === null) !== (occurrence === '0'))) {
    refuse('EXTENSION_INVALID_SELECTION', 'expected selection');
  }
  return { release, occurrence };
}

function registryBindings(registry: ExtensionRegistry) {
  const grants = registry.grants.map(ref => grant(ref, 'registered grant'));
  distinct(grants, ref => ref, 'registered grants');
  const contributions = registry.contributions.map(binding => {
    const b = shape(binding, ['kind', 'id', 'revision', 'contract', 'implementation', 'effect', 'scope',
      'extensionId', 'implementationDigest'], 'registered contribution');
    const extensionId = identifier(b.extensionId, 'registered extension');
    const id = identifier(b.id, 'registered contribution');
    const kind = b.kind as ManifestContribution['kind'];
    if (!contributionKinds.includes(kind) || (b.scope !== 'workspace' && b.scope !== 'release') ||
        !id.startsWith(extensionId + '.')) refuse('EXTENSION_INVALID_REGISTRATION', id);
    return {
      kind, id, extensionId, scope: b.scope as 'workspace' | 'release', effect: token(b.effect, id),
      revision: revision(b.revision, id), contract: reference(b.contract, id),
      implementation: reference(b.implementation, id), implementationDigest: pin(b.implementationDigest, id),
    };
  });
  distinct(contributions, c => c.id + '@' + c.revision, 'registered contributions');
  return {
    grants: new Set(grants),
    contributions: new Map(contributions.map(c => [c.id + '@' + c.revision, c])),
  };
}

export function resolveExtensionCandidate(input: Readonly<{
  packages: readonly CandidatePackage[];
  compatibility: ExtensionKit;
  registry: ExtensionRegistry;
  expected: SelectionExpectation;
  /** Caller may supply previously released ID/version bindings, including versions currently uninstalled. */
  knownVersions?: readonly PackageIdentity[];
  previousLock?: Pick<ExtensionLock, 'packages'>;
}>): ResolvedExtensionCandidate {
  const compatibility = cleanKit(input.compatibility);
  const expected = cleanExpectation(input.expected);
  const registry = registryBindings(input.registry);
  const versionLedger = new Map<string, string>();
  for (const old of [...(input.knownVersions ?? []), ...(input.previousLock?.packages ?? [])]) {
    const previous = {
      id: identifier(old.id, 'known extension'),
      version: version(old.version, 'known extension'),
      digest: pin(old.digest, 'known extension'),
    };
    const key = versionedKey(previous);
    const seen = versionLedger.get(key);
    if (seen && seen !== previous.digest) refuse('EXTENSION_VERSION_CONFLICT', previous.id);
    versionLedger.set(key, previous.digest);
  }

  const installed = new Map<string, CandidatePackage>();
  const ids = new Set<string>();
  for (const pkg of input.packages) {
    assertLoadedExtensionPackage(pkg.snapshot);
    const { manifest, digest: actual } = pkg.snapshot;
    if (installed.has(manifest.id)) refuse('EXTENSION_DUPLICATE_PACKAGE', manifest.id);
    const declared = versionLedger.get(versionedKey(manifest));
    if (declared && declared !== actual) refuse('EXTENSION_VERSION_CONFLICT', manifest.id);
    if (!compatible(compatibility.extensionApi, manifest.requires.extensionApi) ||
        !compatible(compatibility.vict, manifest.requires.vict) ||
        (manifest.requires.renderer && !compatible(compatibility.renderer, manifest.requires.renderer))) {
      refuse('EXTENSION_INCOMPATIBLE_KIT', manifest.id);
    }
    for (const c of manifest.contributions) {
      if (ids.has(c.id)) refuse('EXTENSION_DUPLICATE_CONTRIBUTION', c.id);
      ids.add(c.id);
    }
    if (manifest.grants.some(g => !registry.grants.has(g))) refuse('EXTENSION_UNKNOWN_GRANT', manifest.id);
    installed.set(manifest.id, pkg);
  }

  const packageOrder = [...installed.keys()].sort(order);
  const plan = new Map<string, {
    pkg: LockedPackage; config: ExtensionConfig; modules: readonly ExtensionModule[];
  }>();
  const diagnostics: ExtensionDiagnostic[] = [];
  const dependents = new Map(packageOrder.map(id => [id, [] as string[]]));
  const incoming = new Map<string, number>();

  for (const extensionId of packageOrder) {
    const { snapshot, installation, workspace } = installed.get(extensionId)!;
    const { manifest } = snapshot;
    const disabled = new Set<string>();
    const conditionalIds = new Map<string, string[]>();
    for (const c of manifest.contributions) {
      if (!c.whenDependency) continue;
      let ids = conditionalIds.get(c.whenDependency);
      if (!ids) conditionalIds.set(c.whenDependency, ids = []);
      ids.push(c.id);
    }
    const dependencies = manifest.requires.extensions.map(dep => {
      const wanted = installed.get(dep.id)?.snapshot;
      if (wanted && compatible(wanted.manifest.version, dep.constraint)) {
        dependents.get(dep.id)!.push(extensionId);
        return { ...dep, resolved: { version: wanted.manifest.version, digest: wanted.digest } };
      }
      if (!dep.optional) refuse(wanted ? 'EXTENSION_INCOMPATIBLE_DEPENDENCY' : 'EXTENSION_MISSING_DEPENDENCY', dep.id);
      disabled.add(dep.id);
      diagnostics.push({
        extensionId, dependencyId: dep.id, code: wanted ? 'OPTIONAL_EXTENSION_INCOMPATIBLE' : 'OPTIONAL_EXTENSION_MISSING',
        disabledContributions: conditionalIds.get(dep.id) ?? [],
      });
      return { ...dep, resolved: null };
    });
    incoming.set(extensionId, dependencies.filter(dep => dep.resolved !== null).length);
    const contributions = manifest.contributions.flatMap(c => {
      const reg = registry.contributions.get(c.id + '@' + c.revision);
      if (!reg || reg.extensionId !== extensionId || reg.kind !== c.kind || reg.contract !== c.contract ||
          reg.implementation !== c.implementation || reg.effect !== c.effect || reg.scope !== c.scope) {
        refuse('EXTENSION_UNREGISTERED_CONTRIBUTION', c.id);
      }
      return c.whenDependency && disabled.has(c.whenDependency) ? [] :
        [{ ...c, extensionId, implementationDigest: reg.implementationDigest }];
    });
    const conditionals = new Set(manifest.contributions.filter(c =>
      c.whenDependency && disabled.has(c.whenDependency)).map(c => c.module));
    const modules = snapshot.modules.filter(m => !conditionals.has(m.path));
    const config = resolveConfig(snapshot.configSchema, installation, workspace, extensionId);
    const { extensionApi, vict, renderer } = manifest.requires;
    const requires = { extensionApi, vict, ...(renderer === undefined ? {} : { renderer }) };
    plan.set(extensionId, {
      config, modules,
      pkg: {
        id: extensionId, version: manifest.version, digest: snapshot.digest, requires, configDigest: digestData(config),
        configSchemaDigest: snapshot.configSchemaDigest ?? null, dependencies,
        modules: modules.map(({ path, digest }) => ({ path, digest })), contributions,
        requestedGrants: manifest.grants, secretSlots: manifest.secretSlots, dataSchema: manifest.dataSchema ?? null,
      },
    });
  }

  // Deterministic Kahn order (sorted starting nodes and sorted append order); no recursion on input depth.
  const dependencyOrder = packageOrder.filter(id => incoming.get(id) === 0);
  for (let cursor = 0; cursor < dependencyOrder.length; cursor++) {
    const completed = dependencyOrder[cursor]!;
    for (const id of dependents.get(completed)!) {
      const count = incoming.get(id)! - 1;
      incoming.set(id, count);
      if (!count) dependencyOrder.push(id);
    }
  }
  if (dependencyOrder.length !== packageOrder.length) refuse('EXTENSION_DEPENDENCY_CYCLE', 'selected dependencies');

  const lock = {
    format: 'tori.extension-lock@1' as const, compatibility, dependencyOrder,
    packages: packageOrder.map(id => plan.get(id)!.pkg),
  };
  const lockJson = canonical(lock) + '\n';
  const lockDigest = digest(lockJson);
  const config: Record<string, ExtensionConfig> = Object.create(null);
  for (const id of packageOrder) config[id] = plan.get(id)!.config;
  const out = freeze({
    lock, lockJson, lockDigest, expected,
    candidateDigest: digestData({ format: 'tori.extension-candidate@1', lockDigest, expected }),
    modules: dependencyOrder.flatMap(extensionId => plan.get(extensionId)!.modules.map(m => ({ ...m, extensionId }))),
    contributions: dependencyOrder.flatMap(id => plan.get(id)!.pkg.contributions),
    config, diagnostics,
  });
  issuedCandidates.add(out);
  return out;
}

/** Attest ordinary candidate data after VICT compilation. Never installs, approves or activates a release. */
export function bindCompiledExtensionCandidate(
  resolved: ResolvedExtensionCandidate, compiled: Readonly<{ applicationVersion: string; releaseVersion: string }>,
) {
  if (!issuedCandidates.has(resolved)) refuse('EXTENSION_INVALID_CANDIDATE', 'compiled candidate');
  const s = shape(compiled, ['applicationVersion', 'releaseVersion'], 'VICT compile evidence');
  const binding = {
    format: 'tori.compiled-extension-candidate@1' as const, lockDigest: resolved.lockDigest,
    candidateDigest: resolved.candidateDigest, expected: resolved.expected,
    applicationVersion: stamp(s.applicationVersion, 'VICT application revision'),
    releaseVersion: stamp(s.releaseVersion, 'VICT compiled release'),
  };
  return freeze({ ...binding, approvalTargetDigest: digestData(binding) });
}
