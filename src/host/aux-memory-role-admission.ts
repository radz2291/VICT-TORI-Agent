// A local host execution seam, not a settings toggle or a native memory backend.
export type AuxMemoryRole = 'observer' | 'reflector' | 'embedding';

export type AuxMemoryRoleScope = Readonly<{
  ownerId: string;
  workspaceId: string;
  agentId: string;
  branchId: string;
}>;

export type AuxMemoryRoleRequest = Readonly<{
  scope: AuxMemoryRoleScope;
  role: AuxMemoryRole;
  /** Exact authorized source snapshot. A branch or its visible history changing invalidates it. */
  sourceRevision: string;
}>;

export type AuxMemoryRoleRoute = Readonly<{
  connectionId: string;
  routeId: string;
  modelId: string;
  credentialRevision: string;
  routeRevision: string;
}>;

export type AuxMemoryRolePin = Readonly<{
  request: AuxMemoryRoleRequest;
  selection: AuxMemoryRoleRoute;
  consentRevision: string;
}>;

/** A trusted host must resolve the exact role and scope; do not consult workspace defaults. */
export type AuxMemoryRoleAuthority = Readonly<{
  request: AuxMemoryRoleRequest;
  consent: 'explicit-owner-opt-in';
  consentRevision: string;
  status: 'qualified';
  selection: AuxMemoryRoleRoute;
}>;

/** References come from the trusted credential resolver, never the model or browser. */
export type AuxMemoryRoleCredential<Secret> = Readonly<{
  connectionId: string;
  revision: string;
  value: Secret;
}>;

declare const permitBrand: unique symbol;
export type AuxMemoryRolePermit = { readonly [permitBrand]: never };

const scopeKeys = ['ownerId', 'workspaceId', 'agentId', 'branchId'] as const;
const routeKeys = ['connectionId', 'routeId', 'modelId', 'credentialRevision', 'routeRevision'] as const;
const roles = new Set<AuxMemoryRole>(['observer', 'reflector', 'embedding']);
const named = (v: unknown): v is string => typeof v === 'string' && v.length > 0 && v.trim() === v;
const sameRequest = (a: AuxMemoryRoleRequest, b: AuxMemoryRoleRequest) =>
  a.role === b.role && a.sourceRevision === b.sourceRevision &&
  scopeKeys.every(key => a.scope[key] === b.scope[key]);
const sameRoute = (a: AuxMemoryRoleRoute, b: AuxMemoryRoleRoute) => routeKeys.every(key => a[key] === b[key]);

export class AuxMemoryRoleUnavailable extends Error {
  constructor() {
    super('The approved auxiliary memory role is no longer available.');
    this.name = 'AuxMemoryRoleUnavailable';
  }
}

export function createAuxMemoryRoleAdmission<Secret>(ports: Readonly<{
  readExactAuthority(request: AuxMemoryRoleRequest): Promise<AuxMemoryRoleAuthority | undefined>;
  readExactCredential(pin: AuxMemoryRolePin): Promise<AuxMemoryRoleCredential<Secret> | undefined>;
}>) {
  const pending = new WeakMap<AuxMemoryRolePermit, AuxMemoryRolePin>();
  const deny = (): never => { throw new AuxMemoryRoleUnavailable(); };
  const checkAbort = (signal: AbortSignal) => { if (signal.aborted) deny(); };

  async function readPin(request: AuxMemoryRoleRequest): Promise<AuxMemoryRolePin> {
    let a: AuxMemoryRoleAuthority | undefined;
    try {
      a = await ports.readExactAuthority(request);
      if (a && a.consent === 'explicit-owner-opt-in' && a.status === 'qualified' &&
          sameRequest(request, a.request) && named(a.consentRevision) &&
          routeKeys.every(key => named(a.selection[key]))) {
        const selection = Object.freeze({
          connectionId: a.selection.connectionId,
          routeId: a.selection.routeId,
          modelId: a.selection.modelId,
          credentialRevision: a.selection.credentialRevision,
          routeRevision: a.selection.routeRevision,
        });
        return Object.freeze({ request, selection, consentRevision: a.consentRevision });
      }
    } catch { /* No underlying settings, routing or credential data in an exception. */ }
    return deny();
  }

  async function assertCurrent(pin: AuxMemoryRolePin, signal: AbortSignal) {
    checkAbort(signal);
    const current = await readPin(pin.request);
    checkAbort(signal);
    if (current.consentRevision !== pin.consentRevision || !sameRoute(current.selection, pin.selection)) deny();
  }

  return Object.freeze({
    async prepare(input: AuxMemoryRoleRequest, signal: AbortSignal): Promise<AuxMemoryRolePermit> {
      checkAbort(signal);
      if (!input?.scope || !roles.has(input.role) || !named(input.sourceRevision) ||
          !scopeKeys.every(key => named(input.scope[key]))) return deny();
      const { ownerId, workspaceId, agentId, branchId } = input.scope;
      const request = Object.freeze({
        role: input.role,
        sourceRevision: input.sourceRevision,
        scope: Object.freeze({ ownerId, workspaceId, agentId, branchId }),
      });
      const pin = await readPin(request);
      checkAbort(signal);
      // No authority, identifiers, or secret is returned to an untrusted caller.
      const permit = Object.freeze(Object.create(null)) as AuxMemoryRolePermit;
      pending.set(permit, pin);
      return permit;
    },

    /**
     * Consumes even on failure. No hidden retry or default route. Hand back only
     * a checked result; publishing it still requires an atomic governed write
     * against this exact pin. The caller must not treat this check as a lock.
     */
    async dispatch<Value>(
      permit: AuxMemoryRolePermit,
      signal: AbortSignal,
      invokeExact: (pin: AuxMemoryRolePin, secret: Secret, signal: AbortSignal) => Promise<Value>,
    ): Promise<Readonly<{ pin: AuxMemoryRolePin; value: Value }>> {
      const pin = pending.get(permit);
      if (!pin) return deny();
      pending.delete(permit);
      await assertCurrent(pin, signal);
      let credential: AuxMemoryRoleCredential<Secret> | undefined;
      try { credential = await ports.readExactCredential(pin); }
      catch { return deny(); }
      if (!credential || credential.connectionId !== pin.selection.connectionId ||
          credential.revision !== pin.selection.credentialRevision || credential.value == null) return deny();
      const secret = credential.value;
      await assertCurrent(pin, signal);
      let value: Value;
      try { value = await invokeExact(pin, secret, signal); }
      catch { return deny(); }
      await assertCurrent(pin, signal);
      return Object.freeze({ pin, value });
    },
  });
}
