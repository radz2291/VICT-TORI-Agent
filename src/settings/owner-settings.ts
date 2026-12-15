import { randomUUID } from 'node:crypto';

type Thinking = 'off' | 'on' | 'low' | 'medium' | 'high';
type Capability = Readonly<{ capabilityId: string; capabilityRevision: string }>;
type Route = Readonly<{
  id: string;
  label?: string;
  probesWithModel?: boolean;
  customEndpoint?: boolean;
  nativeRegistry?: boolean;
  models: readonly Readonly<{ id: string; purpose?: 'embedding'|'unknown'; admission?: 'unsupported-id'; thinking?: readonly Thinking[] }>[];
}>;
type Mode = Readonly<{ id: string; capabilities: readonly Capability[] }>;
export type SettingsCatalog = Readonly<{ routes: readonly Route[]; modes: readonly Mode[] }>;
export type Selection = Readonly<{
  connectionId: string; modelId: string; modeId: string;
  thinking?: Thinking; tools: readonly Capability[];
}>;
type Connection = Readonly<{
  id: string; revision: number; label: string; routeId: string;
  enabled: boolean; modelIds: readonly string[]; credentialRef: string; endpoint?: string;
}>;
export type AppliedInstructions = Readonly<{ revision: number; text: string }>;
export type SettingsRecord = Readonly<{
  revision: number; instructions: string; connections: readonly Connection[];
  defaultSelection?: Selection;
  appliedInstructionsRevision?: number;
}>;

/** The host scopes this port to the owner/workspace and performs an atomic compare-and-set. */
export interface SettingsRepository {
  load(): Promise<SettingsRecord | undefined>;
  compareAndSet(revision: number, next: SettingsRecord, apply?: AppliedInstructions): Promise<boolean>;
  loadAppliedInstructions?(revision: number): Promise<AppliedInstructions | undefined>;
}
export interface ProtectedCredentials {
  put(ref: string, value: string): Promise<void>;
  /** Idempotent protected retirement; never stores values in the metadata repository. */
  retire(ref: string): Promise<void>;
}

type SettingsErrorCode = 'TORI_SETTINGS_INVALID' | 'TORI_SETTINGS_STALE' | 'TORI_SELECTION_UNAVAILABLE'
  | 'TORI_SETTINGS_STORE_UNAVAILABLE' | 'TORI_CREDENTIAL_UNAVAILABLE';
export class SettingsError extends Error {
  readonly code: SettingsErrorCode;
  constructor(code: SettingsErrorCode) {
    super(code);
    this.name = 'SettingsError';
    this.code = code;
  }
}
function fail(code: SettingsErrorCode): never { throw new SettingsError(code); }
const base: SettingsRecord = Object.freeze({ revision: 0, instructions: '', connections: Object.freeze([]) });
export const isOwnerSettingsIdentifier = (s: unknown): s is string => typeof s === 'string' && /^[A-Za-z0-9][A-Za-z0-9./:_-]{0,127}$/.test(s);
const validId = isOwnerSettingsIdentifier;
/** Model ids are not resource identifiers. The native turn admission grammar
 * allows @ and +, and this field is still checked against the exact route. */
export const isOwnerModelIdentifier=(s:unknown):s is string=>
  typeof s==='string'&&/^[A-Za-z0-9@][A-Za-z0-9./:@_+-]{0,127}$/.test(s);
/** Wire shape only. A tilde-bearing ID still requires exact membership of a trusted installed registry route. */
export const isNativeRegistryModelIdentifier=(s:unknown):s is string=>
  typeof s==='string'&&/^[A-Za-z0-9@~][A-Za-z0-9./:@_+~-]{0,127}$/.test(s);
const key = (c: Capability) => JSON.stringify([c.capabilityId, c.capabilityRevision]);
const known = new Set(['off', 'on', 'low', 'medium', 'high']);
function strict(raw: unknown, allowed: string[]): asserts raw is Record<string, unknown> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw) ||
    Object.keys(raw).some(k => !allowed.includes(k))) fail('TORI_SETTINGS_INVALID');
}
function selectionInput(raw: unknown): Selection {
  strict(raw, ['connectionId', 'modelId', 'modeId', 'thinking', 'tools']);
  const { connectionId, modelId, modeId, thinking, tools } = raw;
  if (!validId(connectionId) || !isNativeRegistryModelIdentifier(modelId) || !validId(modeId) ||
    (thinking !== undefined && (typeof thinking !== 'string' || !known.has(thinking))) ||
    !Array.isArray(tools) || tools.length > 256) fail('TORI_SETTINGS_INVALID');
  const normalized = tools.map((tool: unknown) => {
    strict(tool, ['capabilityId', 'capabilityRevision']);
    if (!validId(tool.capabilityId) || !validId(tool.capabilityRevision)) fail('TORI_SETTINGS_INVALID');
    return { capabilityId: tool.capabilityId, capabilityRevision: tool.capabilityRevision };
  });
  if (new Set(normalized.map(key)).size !== normalized.length) fail('TORI_SETTINGS_INVALID');
  return { connectionId, modelId, modeId, tools: normalized, ...(thinking === undefined ? {} : { thinking: thinking as Thinking }) };
}
const bounded = (v: unknown, max: number) => typeof v === 'string' && v.trim().length > 0 && v.length <= max;
const sensitive = (v: unknown): v is string => bounded(v, 32_768) && typeof v === 'string' && !/[\u0000\r\n]/.test(v);

function publicConnection(connection: Connection) {
  const { id, revision, label, routeId, enabled, modelIds, endpoint } = connection;
  return { id, revision, label, routeId, enabled, modelIds: [...modelIds], ...(endpoint?{endpoint}:{}) };
}
function publicSettings(record: SettingsRecord) {
  return {
    revision: record.revision,
    instructions: record.instructions,
    ...(record.appliedInstructionsRevision === undefined ? {} : { appliedInstructionsRevision: record.appliedInstructionsRevision }),
    connections: record.connections.map(publicConnection),
    ...(record.defaultSelection === undefined ? {} : { defaultSelection: selectionInput(record.defaultSelection) }),
  };
}
export type OwnerSettingsView = ReturnType<typeof publicSettings>;
export type CredentialCheck = 'passed' | 'invalid-credential' | 'unsupported' | 'unavailable';

type Options = Readonly<{
  repository: SettingsRepository; credentials: ProtectedCredentials; catalog: SettingsCatalog;
  normalizeEndpoint?: (routeId:string, input:string) => string;
  /** Trusted adapter probe; uses only a saved, validated endpoint. */
  probe?: (input: Readonly<{ routeId: string; modelId: string; credentialRef: string; endpoint?:string }>) => Promise<CredentialCheck>;
  /** Trusted governor may cancel exact affected runs on connection removal. */
  onRemove?: (input: Readonly<{ connectionId: string; credentialRef: string }>) => Promise<void>;
}>;

/** Invoke behind VICT's authenticated owner action/host boundary, never as an HTTP router. */
export function createOwnerSettings({ repository, credentials, catalog, probe, normalizeEndpoint, onRemove }: Options) {
  const stableCatalog = structuredClone(catalog);
  let writeFence=Symbol(),writesPending=0;
  const route = (id: string) => stableCatalog.routes.find(r => r.id === id);
  function candidateModel(connection:Connection, id:string):Route['models'][number]|undefined {
    const config=route(connection.routeId);
    if(config?.customEndpoint)
      return validId(id) && connection.endpoint && connection.modelIds.includes(id)? {id} : undefined;
    if(!config || !(config.nativeRegistry?isNativeRegistryModelIdentifier(id):isOwnerModelIdentifier(id))) return undefined;
    return config.models.find(model=>model.id===id);
  }
  async function read() {
    try { return (await repository.load()) ?? base; }
    catch { return fail('TORI_SETTINGS_STORE_UNAVAILABLE'); }
  }
  function assertRevision(expected: number, state: SettingsRecord) {
    if (!Number.isSafeInteger(expected) || expected !== state.revision) fail('TORI_SETTINGS_STALE');
  }
  function connection(state: SettingsRecord, id: unknown): Connection {
    const found = state.connections.find(c => c.id === id);
    if (!found) fail('TORI_SELECTION_UNAVAILABLE');
    return found;
  }
  function checked(state: SettingsRecord, value: unknown) {
    const choice = selectionInput(value);
    const chosen = connection(state, choice.connectionId);
    const model = candidateModel(chosen, choice.modelId);
    const mode = stableCatalog.modes.find(m => m.id === choice.modeId);
    if (!chosen.enabled || !chosen.modelIds.includes(choice.modelId) || !model || model.admission==='unsupported-id' || model.purpose==='embedding' || !mode ||
        (choice.thinking !== undefined && !model.thinking?.includes(choice.thinking)) ||
        choice.tools.some(t => !mode.capabilities.some(c => key(c) === key(t)))) {
      fail('TORI_SELECTION_UNAVAILABLE');
    }
    return { choice, chosen };
  }
  async function save(state: SettingsRecord, next: Omit<SettingsRecord, 'revision'>, apply?: AppliedInstructions) {
    const revision = state.revision + 1;
    if (!Number.isSafeInteger(revision)) fail('TORI_SETTINGS_STORE_UNAVAILABLE');
    const candidate = { ...next, revision };
    let ok: boolean;
    writeFence=Symbol();writesPending++;
    try { ok = await repository.compareAndSet(state.revision, candidate, apply); }
    catch { return fail('TORI_SETTINGS_STORE_UNAVAILABLE'); }
    finally { writesPending--; }
    if (!ok) fail('TORI_SETTINGS_STALE');
    return publicSettings(candidate);
  }
  function clearDefault(state: SettingsRecord, id: string) {
    const { defaultSelection, ...rest } = state;
    return defaultSelection?.connectionId === id || defaultSelection === undefined ? rest : { ...rest, defaultSelection };
  }
  async function installSecret(ref: string, value: string) {
    try { await credentials.put(ref, value); }
    catch { fail('TORI_CREDENTIAL_UNAVAILABLE'); }
  }
  async function cleanRejectedWrite(ref: string, err: unknown): Promise<never> {
    // Discard only when CAS explicitly rejected: an ambiguous store error may
    // have committed. The host reconciles unreferenced credential slots.
    if (err instanceof SettingsError && err.code === 'TORI_SETTINGS_STALE') {
      try { await credentials.retire(ref); } catch { fail('TORI_CREDENTIAL_UNAVAILABLE'); }
    }
    if (err instanceof SettingsError) throw err;
    return fail('TORI_SETTINGS_STORE_UNAVAILABLE');
  }
  const newRef = () => 'tori_provider_' + randomUUID().replaceAll('-', '');
  return {
    async view() { return publicSettings(await read()); },
    /** Local per-host guard for already-authorized short-lived model egress. */
    currentWriteFence() { return writesPending ? undefined : writeFence; },
    catalog() { return structuredClone(stableCatalog); },
    async add(expected: number, input: unknown, secret: unknown) {
      strict(input, ['label', 'routeId', 'modelIds', 'endpoint']);
      const { label, routeId, modelIds, endpoint: rawEndpoint } = input;
      if (!bounded(label, 100) || typeof label !== 'string' || !validId(routeId) ||
          !sensitive(secret) || !Array.isArray(modelIds) || !modelIds.length ||
          modelIds.length > 128 || !modelIds.every(isNativeRegistryModelIdentifier) || new Set(modelIds).size !== modelIds.length ||
          !route(routeId)) fail('TORI_SETTINGS_INVALID');
      const config=route(routeId)!;
      let endpoint:string|undefined;
      if(config.customEndpoint){
        if(typeof rawEndpoint!=='string'||!normalizeEndpoint||modelIds.length!==1||!modelIds.every(validId)) fail('TORI_SETTINGS_INVALID');
        try { endpoint=normalizeEndpoint(routeId,rawEndpoint); } catch { fail('TORI_SETTINGS_INVALID'); }
      } else if(rawEndpoint!==undefined||modelIds.some(id=>
        !(config.nativeRegistry?isNativeRegistryModelIdentifier(id):isOwnerModelIdentifier(id)) ||
        !config.models.some(m=>m.id===id&&m.admission!=='unsupported-id'))) {
        fail('TORI_SETTINGS_INVALID');
      }
      const state = await read();
      assertRevision(expected, state);
      const next: Connection = {
        id: randomUUID(), revision: 1, label: label.trim(), routeId, modelIds: [...modelIds],
        credentialRef: newRef(), enabled: false, ...(endpoint?{endpoint}:{}),
      };
      await installSecret(next.credentialRef, secret);
      try { return await save(state, { ...state, connections: [...state.connections, next] }); }
      catch (err) { return cleanRejectedWrite(next.credentialRef, err); }
    },
    async setEnabled(expected: number, id: string, enabled: boolean) {
      if (typeof enabled !== 'boolean') fail('TORI_SETTINGS_INVALID');
      const state = await read();
      assertRevision(expected, state);
      const current = connection(state, id);
      if (enabled === current.enabled) return publicSettings(state);
      return save(state, {
        ...(enabled ? state : clearDefault(state, id)),
        connections: state.connections.map(c => c.id === id ? { ...c, enabled, revision: c.revision + 1 } : c),
      });
    },
    async setModels(expected: number, id: string, modelIds: unknown) {
      if (!Array.isArray(modelIds) || modelIds.length === 0 || modelIds.length > 128 ||
          !modelIds.every(isNativeRegistryModelIdentifier) || new Set(modelIds).size !== modelIds.length) fail('TORI_SETTINGS_INVALID');
      const state = await read();
      assertRevision(expected, state);
      const current = connection(state, id);
      if (route(current.routeId)?.customEndpoint || modelIds.some(modelId => {const model=candidateModel(current,modelId);return !model||model.admission==='unsupported-id';})) fail('TORI_SETTINGS_INVALID');
      const fallback = state.defaultSelection?.connectionId === id && !modelIds.includes(state.defaultSelection.modelId)
        ? clearDefault(state, id) : state;
      return save(state, {
        ...fallback,
        connections: state.connections.map(c => c.id === id ? { ...c, modelIds: [...modelIds], revision: c.revision + 1 } : c),
      });
    },

    async rotate(expected: number, id: string, secret: unknown) {
      if (!sensitive(secret)) fail('TORI_SETTINGS_INVALID');
      const state = await read();
      assertRevision(expected, state);
      const current = connection(state, id);
      const pending: Connection = { ...current, revision: current.revision + 1, credentialRef: newRef() };
      await installSecret(pending.credentialRef, secret);
      try { return await save(state, { ...state, connections: state.connections.map(c => c.id === id ? pending : c) }); }
      catch (err) { return cleanRejectedWrite(pending.credentialRef, err); }
      // Previous protected slots stay available only to already admitted
      // bindings until the host's run-retention policy retires them.
    },
    async remove(expected: number, id: string) {
      const state = await read();
      assertRevision(expected, state);
      const current = connection(state, id);
      const settings = await save(state, { ...clearDefault(state, id), connections: state.connections.filter(c => c.id !== id) });
      // Admission can't find the removed connection even if retirement fails.
      // The host's removal callback governs cancellation/effects; it is not a
      // claim that an already-dispatched provider request can be recalled.
      let cleanup: 'completed' | 'pending' = 'completed';
      try { await onRemove?.({ connectionId: id, credentialRef: current.credentialRef }); } catch { cleanup = 'pending'; }
      try { await credentials.retire(current.credentialRef); } catch { cleanup = 'pending'; }
      return { settings, cleanup };
    },
    async test(expected: number, id: string, modelId: string): Promise<CredentialCheck> {
      const state = await read();
      assertRevision(expected, state);
      const current = connection(state, id);
      const model=candidateModel(current,modelId);
      if (!current.modelIds.includes(modelId) || !model || model.admission==='unsupported-id' || model.purpose==='embedding') return 'unsupported';
      if (!probe) return 'unsupported';
      let outcome: CredentialCheck;
      try {
        const result = await probe({ routeId: current.routeId, modelId, credentialRef: current.credentialRef, ...(current.endpoint?{endpoint:current.endpoint}:{}) });
        outcome = result === 'passed' || result === 'invalid-credential' || result === 'unsupported' ? result : 'unavailable';
      } catch { outcome = 'unavailable'; }
      assertRevision(expected, await read());
      return outcome;
    },
    async setInstructions(expected: number, instructions: unknown) {
      if (typeof instructions !== 'string' || instructions.length > 32_768 || instructions.includes('\0')) fail('TORI_SETTINGS_INVALID');
      const state = await read();
      assertRevision(expected, state);
      return save(state, { ...state, instructions });
    },
    /** Explicit owner action. A saved draft never changes an execution binding. */
    async applyInstructions(expected: number) {
      const state = await read();
      assertRevision(expected, state);
      if (!repository.loadAppliedInstructions) fail('TORI_SETTINGS_STORE_UNAVAILABLE');
      const revision = state.revision + 1;
      return save(state, { ...state, appliedInstructionsRevision: revision }, { revision, text: state.instructions });
    },
    /** Protected host lookup. Historical text never belongs in a public projection. */
    async readAppliedInstructions(revision: number) {
      if (!Number.isSafeInteger(revision) || revision <= 0 || !repository.loadAppliedInstructions) {
        fail('TORI_SETTINGS_STORE_UNAVAILABLE');
      }
      let snapshot: AppliedInstructions | undefined;
      try { snapshot = await repository.loadAppliedInstructions(revision); }
      catch { return fail('TORI_SETTINGS_STORE_UNAVAILABLE'); }
      if (!snapshot || snapshot.revision !== revision) fail('TORI_SELECTION_UNAVAILABLE');
      return Object.freeze({ ...snapshot });
    },
    async setDefault(expected: number, selection: unknown) {
      const state = await read();
      assertRevision(expected, state);
      return save(state, { ...state, defaultSelection: checked(state, selection).choice });
    },
    /** Trusted host only. An execution choice carries the applied snapshot, never the draft. */
    async resolveAppliedSelection(expected: number, requested?: unknown, sessionDefault?: unknown) {
      const state = await read();
      assertRevision(expected, state);
      const value = requested ?? sessionDefault ?? state.defaultSelection;
      if (value === undefined) fail('TORI_SELECTION_UNAVAILABLE');
      const { choice, chosen } = checked(state, value);
      const revision = state.appliedInstructionsRevision;
      let applied: AppliedInstructions | undefined;
      if (revision !== undefined) {
        if (!repository.loadAppliedInstructions) fail('TORI_SETTINGS_STORE_UNAVAILABLE');
        try { applied = await repository.loadAppliedInstructions(revision); }
        catch { return fail('TORI_SETTINGS_STORE_UNAVAILABLE'); }
        if (!applied || applied.revision !== revision) fail('TORI_SETTINGS_STORE_UNAVAILABLE');
        assertRevision(expected, await read());
      }
      // Undefined means retain the mounted declaration's instruction artifact.
      return Object.freeze({ settingsRevision: state.revision, connectionRevision: chosen.revision,
        routeId: chosen.routeId, credentialRef: chosen.credentialRef, endpoint:chosen.endpoint,
        selection: Object.freeze({ ...choice, tools: Object.freeze(choice.tools.map(tool => Object.freeze(tool))) }),
        appliedInstructions: applied === undefined ? undefined : Object.freeze({ ...applied }),
      });
    },
  };
}
