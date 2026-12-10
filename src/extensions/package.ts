import { closeSync, constants, fstatSync, lstatSync, openSync, readSync, realpathSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { TextDecoder } from 'node:util';
import { parseConfigSchema, type ConfigSchema } from './config.ts';
import { constraint, version } from './compatibility.ts';
import {
  array, digest, digestData, distinct, ExtensionResolutionError, grant, exact, freeze, identifier,
  order, parseData, reference, refuse, record, revision, shape, token,
} from './data.ts';

export const EXTENSION_MANIFEST_FILE = 'extension.yaml';
/** Resource-exhaustion protections for untrusted package input, not product or execution budgets. */
export const DEFAULT_PACKAGE_READ_LIMITS = Object.freeze({
  fileBytes: 2 * 1024 * 1024,
  packageBytes: 32 * 1024 * 1024,
});
export type PackageReadLimits = Readonly<{fileBytes: number; packageBytes: number}>;

export const contributionKinds = [
  'agentProfile', 'workflow', 'schedule', 'action', 'capability', 'artifactType', 'ui',
  'route', 'contract', 'resource', 'connector', 'skill',
] as const;
export type ContributionKind = typeof contributionKinds[number];

export type ManifestContribution = Readonly<{
  kind: ContributionKind;
  id: string;
  revision: string;
  contract: string;
  implementation: string;
  effect: string;
  scope: 'workspace' | 'release';
  module: string;
  whenDependency?: string;
}>;
export type ExtensionDependency = Readonly<{id: string; constraint: string; optional: boolean}>;

export type ExtensionManifest = Readonly<{
  format: 'tori.extension@1';
  id: string;
  version: string;
  requires: Readonly<{
    extensionApi: string;
    vict: string;
    renderer?: string;
    extensions: readonly ExtensionDependency[];
  }>;
  configSchema?: string;
  modules: readonly string[];
  contributions: readonly ManifestContribution[];
  grants: readonly string[];
  secretSlots: readonly string[];
  dataSchema?: Readonly<{id: string; revision: string; change: 'additive'}>;
}>;

export type ExtensionModule = Readonly<{path: string; source: string; digest: string}>;
export type ExtensionSnapshot = Readonly<{
  manifest: ExtensionManifest;
  digest: string;
  configSchema?: ConfigSchema;
  configSchemaDigest?: string;
  modules: readonly ExtensionModule[];
}>;

const loadedSnapshots = new WeakSet<object>();
const readLimits = (limits: Partial<PackageReadLimits> | undefined): PackageReadLimits => {
  const merged = { ...DEFAULT_PACKAGE_READ_LIMITS, ...limits };
  if (!Number.isSafeInteger(merged.packageBytes) || !Number.isSafeInteger(merged.fileBytes) ||
      merged.fileBytes < 1 || merged.packageBytes < merged.fileBytes) refuse('EXTENSION_INVALID_READ_LIMIT', 'package intake');
  return merged;
};

const windowsDevice = /^(?:con|prn|aux|nul|com[0-9]|lpt[0-9])(?:[.]|$)/iu;
function localPath(value: unknown, filetype: 'yaml' | 'json', target: string): string {
  const path = exact(value, /^[a-z0-9][a-z0-9._/-]*$/u, target);
  if (!path.endsWith('.' + filetype) || path.split('/').some(part =>
    !/^[a-z0-9](?:[a-z0-9._-]*[a-z0-9_-])?$/u.test(part) || windowsDevice.test(part))) {
    refuse('EXTENSION_UNSAFE_PATH', target);
  }
  if (path === EXTENSION_MANIFEST_FILE) refuse('EXTENSION_UNSAFE_PATH', target);
  return path;
}

function ownerId(value: unknown, owner: string, target: string): string {
  const id = identifier(value, target);
  if (!id.startsWith(owner + '.')) refuse('EXTENSION_NAMESPACE', target);
  return id;
}

function parseManifest(raw: unknown): ExtensionManifest {
  const o = shape(raw, ['format', 'id', 'version', 'requires', 'configSchema', 'modules', 'contributions', 'grants',
    'secretSlots', 'dataSchema'], 'manifest');
  if (o.format !== 'tori.extension@1') refuse('EXTENSION_FORMAT', 'manifest');
  const id = identifier(o.id, 'extension id');
  const requires = shape(o.requires, ['extensionApi', 'vict', 'renderer', 'extensions'], id);
  const deps = Object.entries(requires.extensions === undefined ? {} : record(requires.extensions, 'dependencies')).map(([key, spec]) => {
    const target = identifier(key, 'dependency id');
    if (typeof spec === 'string') return { id: target, constraint: constraint(spec, target), optional: false };
    const d = shape(spec, ['version', 'optional'], target);
    if (d.optional !== undefined && typeof d.optional !== 'boolean') refuse('EXTENSION_INVALID_DEPENDENCY', target);
    return { id: target, constraint: constraint(d.version, target), optional: d.optional === true };
  }).sort((a, b) => order(a.id, b.id));
  const modules = array(o.modules, 'modules').map(p => localPath(p, 'yaml', 'module path'));
  distinct(modules, p => p, 'modules');
  const moduleSet = new Set(modules);
  const optionalIds = new Set(deps.filter(d => d.optional).map(d => d.id));
  const conditionByModule = new Map<string, string | undefined>();
  const contributions = array(o.contributions, 'contributions').map(rawContribution => {
    const c = shape(rawContribution, ['kind', 'id', 'revision', 'contract', 'implementation', 'effect', 'scope',
      'module', 'whenDependency'], 'contribution');
    const cid = ownerId(c.id, id, 'contribution id');
    const kind = c.kind as ContributionKind;
    if (!contributionKinds.includes(kind)) refuse('EXTENSION_CONTRIBUTION_KIND', cid);
    if (c.scope !== 'workspace' && c.scope !== 'release') refuse('EXTENSION_CONTRIBUTION_SCOPE', cid);
    const module = localPath(c.module, 'yaml', cid);
    if (!moduleSet.has(module)) refuse('EXTENSION_MISSING_DECLARATION', cid);
    const whenDependency = c.whenDependency === undefined ? undefined : identifier(c.whenDependency, 'conditional dependency');
    if (whenDependency && !optionalIds.has(whenDependency)) {
      refuse('EXTENSION_INVALID_CONDITION', cid);
    }
    // A VICT source file is indivisible. Conditional declarations must use separate files.
    if (conditionByModule.has(module) && conditionByModule.get(module) !== whenDependency) {
      refuse('EXTENSION_MIXED_CONDITION', module);
    }
    conditionByModule.set(module, whenDependency);
    return {
      kind, id: cid, revision: revision(c.revision, cid), contract: reference(c.contract, cid),
      implementation: reference(c.implementation, cid), effect: token(c.effect, cid), scope: c.scope as 'workspace' | 'release',
      module, ...(whenDependency ? { whenDependency } : {}),
    };
  }).sort((a, b) => order(a.id, b.id));
  distinct(contributions, c => c.id, 'contribution ids');
  const grants = array(o.grants === undefined ? [] : o.grants, 'grants').map(g => grant(g, 'grant ref')).sort(order);
  distinct(grants, g => g, 'grant refs');
  const secretSlots = array(o.secretSlots === undefined ? [] : o.secretSlots, 'secret slots')
    .map(s => token(s, 'secret slot')).sort(order);
  distinct(secretSlots, s => s, 'secret slots');
  const configSchema = o.configSchema === undefined ? undefined : localPath(o.configSchema, 'json', 'config schema path');
  let dataSchema: ExtensionManifest['dataSchema'];
  if (o.dataSchema !== undefined) {
    const s = shape(o.dataSchema, ['id', 'revision', 'change'], 'data schema metadata');
    if (s.change !== 'additive') refuse('EXTENSION_DATA_SCHEMA_CHANGE', id);
    dataSchema = { id: ownerId(s.id, id, 'data schema id'), revision: revision(s.revision, 'data schema'), change: 'additive' };
  }
  return {
    format: 'tori.extension@1', id, version: version(o.version, id),
    requires: {
      extensionApi: constraint(requires.extensionApi, 'extension api'),
      vict: constraint(requires.vict, 'VICT compatibility'),
      ...(requires.renderer === undefined ? {} : { renderer: constraint(requires.renderer, 'renderer compatibility') }),
      extensions: deps,
    },
    ...(configSchema === undefined ? {} : { configSchema }),
    modules, contributions, grants, secretSlots, ...(dataSchema ? { dataSchema } : {}),
  };
}

const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
export function loadExtensionPackage(
  directory: string, options: { limits?: Partial<PackageReadLimits> } = {},
): ExtensionSnapshot {
  const limits = readLimits(options.limits);
  let root: string;
  try {
    const input = resolve(directory);
    if (!lstatSync(input).isDirectory()) refuse('EXTENSION_UNSAFE_ROOT', 'package root');
    root = realpathSync(input);
  } catch (error) {
    if (error instanceof ExtensionResolutionError) throw error;
    refuse('EXTENSION_UNSAFE_ROOT', 'package root');
  }

  let total = 0;
  const files: {path: string; digest: string}[] = [];
  const read = (path: string): ExtensionModule => {
    let descriptor: number | undefined;
    try {
      let current = root;
      let initial: ReturnType<typeof lstatSync> | undefined;
      const parts = path.split('/');
      for (const [index, part] of parts.entries()) {
        current = join(current, part);
        const info = lstatSync(current);
        if (index < parts.length - 1) {
          if (!info.isDirectory()) refuse('EXTENSION_UNSAFE_PATH', path);
        } else {
          if (!info.isFile()) refuse('EXTENSION_UNSAFE_PATH', path);
          initial = info;
        }
      }
      if (realpathSync(current) !== current) refuse('EXTENSION_UNSAFE_PATH', path);
      const available = Math.min(limits.fileBytes, limits.packageBytes - total);
      descriptor = openSync(current, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0));
      const before = fstatSync(descriptor);
      if (!before.isFile() || !initial || before.dev !== initial.dev || before.ino !== initial.ino ||
          realpathSync(current) !== current) refuse('EXTENSION_UNSAFE_PATH', path);
      if (before.size > available) refuse('EXTENSION_PACKAGE_READ_LIMIT', path);
      const content = Buffer.alloc(before.size);
      let offset = 0;
      while (offset < content.length) {
        const read = readSync(descriptor, content, offset, content.length - offset, offset);
        if (!read) refuse('EXTENSION_FILE_CHANGED', path);
        offset += read;
      }
      const after = fstatSync(descriptor);
      if (before.size !== after.size || before.mtimeMs !== after.mtimeMs || before.ctimeMs !== after.ctimeMs ||
          readSync(descriptor, Buffer.alloc(1), 0, 1, offset) !== 0) refuse('EXTENSION_FILE_CHANGED', path);
      total += content.length;
      const hash = digest(content);
      files.push({ path, digest: hash });
      return { path, digest: hash, source: decoder.decode(content) };
    } catch (error) {
      if (error instanceof ExtensionResolutionError) throw error;
      // Do not emit raw source snippets, paths outside the package or OS errors.
      refuse('EXTENSION_FILE_UNREADABLE', path);
    } finally {
      if (descriptor !== undefined) closeSync(descriptor);
    }
  };

  const manifest = parseManifest(parseData(read(EXTENSION_MANIFEST_FILE).source, 'manifest'));
  const configFile = manifest.configSchema ? read(manifest.configSchema) : undefined;
  const schema = configFile ? parseConfigSchema(parseData(configFile.source, 'config schema', true), manifest.secretSlots) : undefined;
  const modules = manifest.modules.map(path => {
    const module = read(path);
    record(parseData(module.source, path), path);
    return module;
  });
  const snapshot = freeze({
    manifest, modules,
    digest: digestData({ format: 'tori.extension-snapshot@1', files: files.sort((a, b) => order(a.path, b.path)) }),
    ...(schema && configFile ? { configSchema: schema, configSchemaDigest: configFile.digest } : {}),
  });
  loadedSnapshots.add(snapshot);
  return snapshot;
}

export function assertLoadedExtensionPackage(value: unknown): asserts value is ExtensionSnapshot {
  if (typeof value !== 'object' || value === null || !loadedSnapshots.has(value)) refuse('EXTENSION_INVALID_SNAPSHOT', 'package intake');
}
