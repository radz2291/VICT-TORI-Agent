import assert from 'node:assert/strict';
import test from 'node:test';
import { createToriAdmissionResolver, type MountBinding, type OwnerSelection } from '../../src/host/admission.ts';

const actor = { actorId:'owner', roles:['owner'] };
const settings: OwnerSelection = {
  selectionId:'main',settingsRevision:'r1',policyRevision:'p1',profileId:'tori',
  targetActivationVersion:'a1',providerConnectionId:'connection',providerId:'provider',
  modelId:'model',behaviorMode:'normal',requestedTools:[{capabilityId:'read',capabilityRevision:'1'}],
  permittedTools:[{capabilityId:'read',capabilityRevision:'1'}],
};
const mounted: MountBinding = {
  applicationId:'tori',applicationReleaseVersion:'release1',releaseSelectionRevision:3,
  agentActivations:[{id:'tori',profileVersion:'v1',activationVersion:'a1'}],
};
const session={id:'session',workspaceId:'private',threadId:'thread',profileId:'tori'};
const request={actor,threadId:'thread',selectors:{applicationReleaseVersion:'release1',
  expectedReleaseSelectionRevision:3,expectedSettingsRevision:'r1',selectionId:'main'}} as
  Parameters<ReturnType<typeof createToriAdmissionResolver>>[0];

function fixture() {
  const current={mount:mounted,selection:settings,session:session as typeof session|undefined,
    calls:0,onPrepare:()=>{}};
  const resolve=createToriAdmissionResolver({
    readMount:()=>current.mount,
    authorizeSession:(_actor,id)=>current.session?.threadId===id ? current.session : undefined,
    readSelection:()=>current.selection,
    prepareExecutor: binding => {
      current.calls++;
      current.onPrepare();
      return {agentProfileVersion:binding.agentProfileVersion,activationVersion:binding.activationVersion,
        executeTurn: async () => ({status:'completed'})};
    },
  });
  return { current, resolve };
}

test('exact private session resolves one mounted activation and a frozen tool grant', async()=>{
  const {current,resolve}=fixture();
  const actual=await resolve(request);
  assert.equal(current.calls,1);
  assert.equal(actual?.binding.applicationReleaseVersion,'release1');
  assert.equal(actual?.binding.activationVersion,'a1');
  assert.equal(actual?.binding.modelId,'model');
  assert.ok(Object.isFrozen(actual?.binding.allowedTools[0]));
});

test('foreign thread and stale selectors never prepare an executor', async()=>{
  const {current,resolve}=fixture();
  assert.equal(await resolve({...request,threadId:'other-thread'}),undefined);
  assert.equal(await resolve({...request,selectors:{...request.selectors,expectedSettingsRevision:'stale'}}),undefined);
  assert.equal(await resolve({...request,selectors:{...request.selectors,expectedReleaseSelectionRevision:2}}),undefined);
  assert.equal(current.calls,0);
});

test('denies unmounted or ambiguous activation and rejects a widened tool set before credentials', async()=>{
  const {current,resolve}=fixture();
  current.mount={...mounted,agentActivations:[]};
  assert.equal(await resolve(request),undefined);
  current.mount={...mounted,agentActivations:[...mounted.agentActivations,...mounted.agentActivations]};
  assert.equal(await resolve(request),undefined);
  current.mount=mounted;
  current.selection={...settings,requestedTools:[{capabilityId:'write',capabilityRevision:'1'}]};
  assert.equal(await resolve(request),undefined);
  assert.equal(current.calls,0);
});

test('release, settings, policy and session changes during preparation fail closed', async()=>{
  for(const affect of ['release','settings','policy','session'] as const){
    const {current,resolve}=fixture();
    current.onPrepare=()=>{
      if(affect==='release') current.mount={...mounted,releaseSelectionRevision:4};
      if(affect==='settings') current.selection={...settings,settingsRevision:'r2'};
      if(affect==='policy') current.selection={...settings,policyRevision:'p2',permittedTools:[]};
      if(affect==='session') current.session=undefined;
    };
    assert.equal(await resolve(request),undefined);
    assert.equal(current.calls,1);
  }
});


test('trusted next-turn variants keep the parent selection and fail closed before dispatch', async()=>{
  let selection:OwnerSelection={...settings,executionVariant:true};
  let variant={agentProfileVersion:'v1-new',activationVersion:'a1-new'};
  let changeDuringPreparation=false;
  let prepares=0;
  const resolve=createToriAdmissionResolver({
    readMount:()=>mounted,
    authorizeSession:()=>session,
    readSelection:()=>selection,
    resolveVariant: request=>{
      assert.equal(request.parent.activationVersion,'a1');
      assert.equal(request.parent.profileVersion,'v1');
      assert.equal(request.mount.releaseSelectionRevision,3);
      assert.ok(Object.isFrozen(request.choice.requestedTools));
      return variant;
    },
    prepareExecutor:binding=>{
      prepares++;
      if(changeDuringPreparation) selection={...selection,settingsRevision:'r2'};
      return {agentProfileVersion:binding.agentProfileVersion,activationVersion:binding.activationVersion,
        executeTurn:async()=>({status:'completed'})};
    },
  });
  const first=await resolve(request);
  assert.equal(first?.binding.activationVersion,'a1-new');
  assert.equal(first?.binding.agentProfileVersion,'v1-new');
  assert.equal(first?.binding.applicationReleaseVersion,'release1');
  assert.equal(mounted.agentActivations[0]?.activationVersion,'a1');
  variant={agentProfileVersion:'v1',activationVersion:'a1'};
  assert.equal(await resolve(request),undefined);
  assert.equal(prepares,1);
  variant={agentProfileVersion:'v1-new',activationVersion:'a1-new'};
  changeDuringPreparation=true;
  assert.equal(await resolve(request),undefined);
  assert.equal(prepares,2);
});
