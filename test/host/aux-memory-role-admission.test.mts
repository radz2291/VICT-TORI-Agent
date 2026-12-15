import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createAuxMemoryRoleAdmission, AuxMemoryRoleUnavailable,
  type AuxMemoryRole, type AuxMemoryRoleAuthority, type AuxMemoryRolePin, type AuxMemoryRoleRequest,
} from '../../src/host/aux-memory-role-admission.ts';

const signal = () => new AbortController().signal;
const requested = (role: AuxMemoryRole = 'observer'): AuxMemoryRoleRequest => ({
  role, sourceRevision: 'public-history-v3',
  scope: { ownerId: 'fixture-owner', workspaceId: 'fixture-space', agentId: 'fixture-agent', branchId: 'fixture-branch' },
});
function authority(role: AuxMemoryRole = 'observer'): AuxMemoryRoleAuthority {
  return {
    request: requested(role), consent: 'explicit-owner-opt-in', status: 'qualified', consentRevision: 'consent-1',
    selection: { connectionId: 'fixture-'+role, modelId: role+'-v1', routeId: role+'-route',
      credentialRevision: 'cred-1', routeRevision: 'route-config-1' },
  };
}
function fixture() {
  let now: AuxMemoryRoleAuthority | undefined = authority();
  let lookups = 0;
  let hook = async (p: AuxMemoryRolePin) => ({
    connectionId: p.selection.connectionId, revision: p.selection.credentialRevision, value: 'fictional-local-only',
  });
  const gate = createAuxMemoryRoleAdmission({
    async readExactAuthority() { lookups++; return now; },
    readExactCredential: p => hook(p),
  });
  return { gate, set(a?:AuxMemoryRoleAuthority) { now=a; }, lookups:()=>lookups,
    hook(h:typeof hook) { hook=h; } };
}

test('default-off and foreign scope, source or role refuse without fallback', async () => {
  const f=fixture();
  for (const request of [
    requested('reflector'),
    { ...requested(), sourceRevision: 'different-version' },
    ...(['ownerId','workspaceId','branchId','agentId'] as const).map(key => {
      const req=requested();
      return { ...req, scope:{ ...req.scope, [key]:'foreign' } };
    }),
  ]) await assert.rejects(f.gate.prepare(request,signal()),AuxMemoryRoleUnavailable);
  f.set();
  await assert.rejects(f.gate.prepare(requested(),signal()),AuxMemoryRoleUnavailable);
});

test('each role carries its own immutable exact route; permit cannot be reused or cross host', async () => {
  const f=fixture(), other=fixture();
  for (const role of ['observer','reflector','embedding'] as const) {
    f.set(authority(role));
    const s=signal();
    const permit=await f.gate.prepare(requested(role),s);
    assert.equal(JSON.stringify(permit),'{}');
    await assert.rejects(other.gate.dispatch(permit,s,async()=> assert.fail('foreign permit')),AuxMemoryRoleUnavailable);
    const selected=await f.gate.dispatch(permit,s,async(pin,credential,actualSignal)=>{
      assert.equal(pin.request.role,role);
      assert.equal(pin.selection.connectionId,'fixture-'+role);
      assert.equal(pin.selection.modelId,role+'-v1');
      assert.equal(credential,'fictional-local-only');
      assert.equal(actualSignal,s);
      assert(Object.isFrozen(pin)&&Object.isFrozen(pin.request.scope)&&Object.isFrozen(pin.selection));
      return { operation: 'fictional-'+role };
    });
    assert.equal(selected.value.operation,'fictional-'+role);
    assert(!JSON.stringify(selected).includes('fictional-local-only'));
    await assert.rejects(f.gate.dispatch(permit,s,async()=>assert.fail('replay')),AuxMemoryRoleUnavailable);
  }
});

test('a stale credential, exact route change, or opt-out during credential resolution prevents dispatch', async () => {
  for(const alteration of ['wrong-reference','wrong-revision','route-change','opt-out'] as const) {
    const f=fixture(),s=signal();
    const permit=await f.gate.prepare(requested(),s);
    f.hook(async pin=>{
      if(alteration==='route-change') {
        const next=authority();
        f.set({...next, selection:{...next.selection,routeRevision:'changed'}});
      } else if(alteration==='opt-out') f.set();
      return {connectionId:alteration==='wrong-reference'?'other':pin.selection.connectionId,
        revision:alteration==='wrong-revision'?'rotated':pin.selection.credentialRevision,value:'fictional-local-only'};
    });
    await assert.rejects(f.gate.dispatch(permit,s,async ()=>assert.fail(alteration)),AuxMemoryRoleUnavailable);
  }
});

test('result is refused after in-flight revoke, abort or consent change; errors do not reveal provider secrets', async () => {
  for(const mode of ['revoked','aborted','consent-changed','route-error'] as const){
    const f=fixture(),cancel=new AbortController();
    const permit=await f.gate.prepare(requested(),cancel.signal);
    await assert.rejects(
      f.gate.dispatch(permit,cancel.signal,async()=>{
        if(mode==='revoked')f.set();
        if(mode==='aborted')cancel.abort();
        if(mode==='consent-changed')f.set({...authority(),consentRevision:'consent-2'});
        if(mode==='route-error')throw Error('Sensitive upstream details');
        return 'unpublished fixture result';
      }),
      (error:unknown)=>error instanceof AuxMemoryRoleUnavailable && !error.message.includes('Sensitive'),
    );
  }
});
