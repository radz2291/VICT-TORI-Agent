import assert from 'node:assert/strict';
import test from 'node:test';
import { AgentProfileRegistry } from '@victframework/runtime';
import { MASTRA_ADAPTER_COMPATIBILITY } from '@victframework/mastra';
import { AGENT_PROFILE_SCHEMA } from '@victframework/sdk';
import { prepareExecutionVariant, type ExecutionVariantInputs } from '../../src/host/execution-variant.ts';

const read = { capabilityId:'tori.read',capabilityRevision:'1' };
const write = { capabilityId:'tori.write',capabilityRevision:'1' };
function createRegistry(){
  const registry = new AgentProfileRegistry({resolveCapabilityRevision:(id, rev) =>
    rev === '1' && [read.capabilityId,write.capabilityId].includes(id)});
  registry.installArtifacts([
    {kind:'instructions',id:'tori.instructions',revision:'1',text:'Parent instructions'},
    {kind:'memory-policy',id:'tori.memory',revision:'1',config:{lastMessages:false,workingMemory:{enabled:false},semanticRecall:false}},
  ]);
  return registry;
}
function fixture(modelId = 'synthetic-a', connectionRevision = 1): ExecutionVariantInputs {
  const registry = createRegistry();
  registry.registerProfile({schema:AGENT_PROFILE_SCHEMA,id:'tori',revision:'1',
    instructions:{id:'tori.instructions',revision:'1'},memoryPolicy:{id:'tori.memory',revision:'1'},
    modelProfile:{id:'tori.model',revision:'1',provider:'openai',routerModel:'openai/declared'},
    generation:{},turnPolicy:{maxSteps:1,maxToolCalls:0,onLimit:'fail-closed'},adapter:MASTRA_ADAPTER_COMPATIBILITY,
    capabilities:[{id:read.capabilityId,revision:'1'}],
  });
  const parent=registry.activateAgentProfile({id:'tori',revision:'1'});
  const route={routeId:'chosen-route',providerConnectionId:'private-connection',connectionRevision,
    credentialRef:'synthetic-private-ref',providerId:'openai',modelId};
  const session={id:'same-session',threadId:'same-thread',workspaceId:'same-workspace',profileId:'tori'};
  return {session,parent,route,createRegistry,
    mount:{applicationId:'tori',applicationReleaseVersion:'same-release',releaseSelectionRevision:3,
      agentActivations:[{id:'tori',profileVersion:parent.agentProfileVersion,activationVersion:parent.activationVersion}]},
    policy:{revision:'policy-1',settingsRevision:'settings-'+connectionRevision,activeRoute:route,
      behaviorModes:['normal'],permittedTools:[read,write]},
    choice:{...route,selectionId:'owner-selection-'+connectionRevision,settingsRevision:'settings-'+connectionRevision,
      policyRevision:'policy-1',profileId:'tori',targetActivationVersion:parent.activationVersion,behaviorMode:'normal',
      requestedTools:[read],permittedTools:[read,write]},
    appliedInstructions:{revision:connectionRevision,text:'Owner private instruction '+connectionRevision},
  };
}

test('separate registry activations pin two models in one session and reconstruct without provider lookup',()=>{
  const aInput=fixture(), bInput=fixture('synthetic-b',2);
  const a=prepareExecutionVariant(aInput), b=prepareExecutionVariant(bInput);
  assert.ok(a && b);
  assert.deepEqual(aInput.session,bInput.session);
  assert.equal(aInput.parent.activationVersion,bInput.parent.activationVersion);
  assert.equal(a.binding.applicationReleaseVersion,b.binding.applicationReleaseVersion);
  assert.equal(a.binding.releaseSelectionRevision,b.binding.releaseSelectionRevision);
  assert.notEqual(a.binding.activationVersion,b.binding.activationVersion);
  assert.notEqual(a.binding.activationVersion,aInput.parent.activationVersion);
  assert.equal(a.activation.profile.profile.modelProfile.routerModel,'openai/synthetic-a');
  assert.equal(b.activation.profile.profile.modelProfile.routerModel,'openai/synthetic-b');
  assert.equal(a.activation.instructions.artifact.text,'Owner private instruction 1');
  assert.equal(b.activation.instructions.artifact.text,'Owner private instruction 2');
  assert.deepEqual(a.binding.allowedTools,[read]);
  assert.doesNotMatch(JSON.stringify(a.binding),/synthetic-private-ref|Owner private instruction/);
  for(const [model,rev,original] of [['synthetic-a',1,a],['synthetic-b',2,b]] as const){
    const fresh=prepareExecutionVariant({...fixture(model,rev),reopen:JSON.parse(JSON.stringify(original.receipt))});
    assert.ok(fresh);
    assert.deepEqual(fresh.binding,original.binding);
    assert.deepEqual(fresh.receipt,original.receipt);
  }
});

test('wrong mount, stale policy, mismatched route and widened tools fail before registry preparation',()=>{
  const input=fixture();
  const createRegistry=()=>{throw new Error('should not touch registry');};
  const cases: Partial<ExecutionVariantInputs>[]=[
    {mount:{...input.mount,agentActivations:[{ ...input.mount.agentActivations[0]!, activationVersion:'wrong' }]}},
    {choice:{...input.choice,settingsRevision:'stale'}},
    {choice:{...input.choice,behaviorMode:'unapproved'}},
    {choice:{...input.choice,requestedTools:[write]}},
    {choice:{...input.choice,requestedTools:[read,read]}},
    {choice:{...input.choice,requestedTools:[read]},policy:{...input.policy,permittedTools:[]}},
    {route:{...input.route,connectionRevision:2}},
    {route:{...input.route,credentialRef:'tampered-ref'}},
  ];
  for(const overrides of cases) assert.equal(prepareExecutionVariant({...input,...overrides,createRegistry}),undefined);
});

test('historical receipt rejects edited instruction bytes, different session, and credential reference tampering',()=>{
  const input=fixture();
  const prior=prepareExecutionVariant(input);
  assert.ok(prior);
  const createRegistry=()=>{throw new Error('should not touch registry');};
  assert.equal(prepareExecutionVariant({...input,appliedInstructions:{revision:1,text:'tampered'},
    reopen:prior.receipt,createRegistry}),undefined);
  assert.equal(prepareExecutionVariant({...input,session:{...input.session,threadId:'different-thread'},
    reopen:prior.receipt,createRegistry}),undefined);
  const route={...input.route,credentialRef:'changed-at-same-connection-revision'};
  assert.equal(prepareExecutionVariant({...input,route,policy:{...input.policy,activeRoute:route},
    reopen:prior.receipt,createRegistry}),undefined);
});



test('rotation changes activation even with the same model, and an applied reset restores parent instructions',()=>{
  const input=fixture();
  const previous=prepareExecutionVariant(input);
  const newRoute={...input.route,connectionRevision:2,credentialRef:'next-synthetic-ref'};
  const rotated=prepareExecutionVariant({...input,route:newRoute,policy:{...input.policy,activeRoute:newRoute}});
  const reset=prepareExecutionVariant({...input,appliedInstructions:{revision:2,text:''}});
  assert.ok(previous && rotated && reset);
  assert.equal(previous.binding.modelId,rotated.binding.modelId);
  assert.notEqual(previous.binding.activationVersion,rotated.binding.activationVersion);
  assert.equal(reset.activation.instructions.artifact.text,'Parent instructions');
  assert.notEqual(reset.binding.activationVersion,previous.binding.activationVersion);
});
