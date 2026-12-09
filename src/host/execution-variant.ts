import { createHash } from 'node:crypto';
import { AgentProfileRegistry, type AgentProfileActivation, type AgentTurnAdmissionBinding } from '@victframework/runtime';
import type { MountBinding, OwnerSelection, SessionBinding } from './admission.ts';

type Tool = AgentTurnAdmissionBinding['allowedTools'][number];

export interface AppliedVariantRoute {
  readonly routeId: string;
  readonly providerConnectionId: string;
  readonly connectionRevision: number;
  readonly credentialRef: string;
  readonly providerId: string;
  readonly modelId: string;
}

export interface ExecutionVariantPolicy {
  readonly revision: string;
  readonly settingsRevision: string;
  readonly activeRoute: AppliedVariantRoute;
  readonly behaviorModes: readonly string[];
  readonly permittedTools: readonly Tool[];
}

/** Private persistence record. Never serialize this with a turn's public receipt. */
export interface ExecutionVariantReceipt {
  readonly variantId: string;
  readonly activationVersion: string;
  readonly instructionsDigest: string;
  readonly credentialRef: string;
}

export interface ExecutionVariantInputs {
  readonly session: SessionBinding;
  readonly mount: MountBinding;
  readonly parent: AgentProfileActivation;
  readonly choice: OwnerSelection;
  readonly route: AppliedVariantRoute;
  readonly policy: ExecutionVariantPolicy;
  readonly appliedInstructions?: Readonly<{revision: number; text: string}>;
  /** Fresh registry populated with the parent's exact inherited dependencies. */
  createRegistry(): AgentProfileRegistry;
  readonly reopen?: ExecutionVariantReceipt;
  readonly customChatProfile?: Readonly<{id:string;revision:number}>;
}

const digest = (value: string) => createHash('sha256').update(value).digest('hex');
const toolKey = ({capabilityId,capabilityRevision}: Tool) => JSON.stringify([capabilityId,capabilityRevision]);

function sameRoute(a: AppliedVariantRoute, b: AppliedVariantRoute) {
  return a.routeId === b.routeId && a.providerConnectionId === b.providerConnectionId &&
    a.connectionRevision === b.connectionRevision && a.credentialRef === b.credentialRef &&
    a.providerId === b.providerId && a.modelId === b.modelId;
}

/**
 * Trusted host-only composition. It does not authorize a caller, resolve a
 * secret, dispatch a turn, or change the published application assembly.
 * New admission passes fresh settings/policy; historical reconstruction must
 * pass the exact stored snapshots plus the private receipt, not current defaults.
 */
export function prepareExecutionVariant(input: ExecutionVariantInputs) {
  const {session,mount,parent,choice,route,policy,appliedInstructions,reopen} = input;
  const profile = parent.profile.profile;
  const custom=input.customChatProfile;
  const matchingParents = mount.agentActivations.filter(entry => entry.id === (session.activationRootId ?? session.profileId));
  if(custom ? (custom.id!==session.profileId || session.activationRootId!==profile.id ||
      !custom.id.startsWith('tori.custom.') || !Number.isSafeInteger(custom.revision) || custom.revision<1 ||
      !appliedInstructions || parent.capabilities.length || choice.requestedTools.length || policy.permittedTools.length) :
      (session.activationRootId!==undefined || session.profileId!==profile.id)) return;
  if (matchingParents.length !== 1 || matchingParents[0]?.profileVersion !== parent.agentProfileVersion ||
      matchingParents[0]?.activationVersion !== parent.activationVersion ||
      choice.profileId !== session.profileId ||
      choice.targetActivationVersion !== parent.activationVersion ||
      choice.settingsRevision !== policy.settingsRevision || choice.policyRevision !== policy.revision ||
      !sameRoute(route, policy.activeRoute) || !route.credentialRef || !route.routeId ||
      !Number.isSafeInteger(route.connectionRevision) || route.connectionRevision < 1 ||
      choice.providerConnectionId !== route.providerConnectionId || choice.providerId !== route.providerId ||
      choice.modelId !== route.modelId || !policy.behaviorModes.includes(choice.behaviorMode)) return;

  const declared = new Set(parent.capabilities.map(ref => toolKey({
    capabilityId:ref.id,capabilityRevision:ref.revision,
  })));
  const permitted = new Set(policy.permittedTools.map(toolKey));
  const selectionPermitted = new Set(choice.permittedTools.map(toolKey));
  const allowedTools = [...choice.requestedTools].sort((a,b) => {
    const left = toolKey(a), right = toolKey(b);
    return left < right ? -1 : left > right ? 1 : 0;
  }).map(({capabilityId,capabilityRevision}) => Object.freeze({capabilityId,capabilityRevision}));
  const keys = allowedTools.map(toolKey);
  if (new Set(keys).size !== keys.length || keys.some(key => !declared.has(key) || !permitted.has(key) || !selectionPermitted.has(key))) return;

  // This slice restricts one agent's VICT capability tools. It must not
  // implicitly authorize delegation or an independent executable helper.
  if (parent.helperTools.length || parent.subagents.length || parent.workflows.length) return;
  if (appliedInstructions && (!Number.isSafeInteger(appliedInstructions.revision) ||
      appliedInstructions.revision < 1)) return;

  // An explicitly empty applied instruction clears the owner override.
  const override = custom ? (appliedInstructions?.text || 'You are a helpful assistant.') : (appliedInstructions?.text || undefined);
  const text = override ?? parent.instructions.artifact.text;
  const instructionsDigest = digest(text);
  const variantId = 'tori-variant-' + digest(JSON.stringify([
    'tori.execution-variant@1',
    session.id,session.workspaceId,session.threadId,profile.id,
    mount.applicationId,mount.applicationReleaseVersion,mount.releaseSelectionRevision,
    parent.agentProfileVersion,parent.activationVersion,
    choice.selectionId,choice.settingsRevision,choice.policyRevision,
    route.routeId,route.providerConnectionId,route.connectionRevision,digest(route.credentialRef),route.providerId,route.modelId,
    choice.behaviorMode,keys,appliedInstructions?.revision ?? null,
    ...(custom?[custom.id,custom.revision]:[]),
  ]));
  if (reopen && (reopen.variantId !== variantId || reopen.instructionsDigest !== instructionsDigest ||
      reopen.credentialRef !== route.credentialRef)) return;

  const registry = input.createRegistry();
  const instructions = override !== undefined
    ? {id:profile.instructions.id,revision:variantId}
    : profile.instructions;
  if (instructions !== profile.instructions) {
    registry.registerArtifact({kind:'instructions',...instructions,text});
  }
  const modelProfile = {...profile.modelProfile, revision:variantId,
    provider:route.providerId,routerModel:route.providerId+'/'+route.modelId};
  // Connection selection belongs to the trusted host, never the inherited
  // profile's provider environment variable.
  delete modelProfile.providerCredentialVar;
  const profileId=custom?.id??profile.id;
  registry.registerProfile({...profile,id:profileId,revision:variantId,instructions,modelProfile,
    capabilities:allowedTools.map(ref => ({id:ref.capabilityId,revision:ref.capabilityRevision}))});
  const activation = registry.activateAgentProfile({id:profileId,revision:variantId});
  if (activation.instructions.artifact.text !== text ||
      reopen && reopen.activationVersion !== activation.activationVersion) return;

  const binding: AgentTurnAdmissionBinding = Object.freeze({
    schema:'vict.agent-turn-admission@1',
    applicationId:mount.applicationId,applicationReleaseVersion:mount.applicationReleaseVersion,
    releaseSelectionRevision:mount.releaseSelectionRevision,selectionId:choice.selectionId,
    settingsRevision:choice.settingsRevision,policyRevision:choice.policyRevision,
    agentProfileVersion:activation.agentProfileVersion,activationVersion:activation.activationVersion,
    providerConnectionId:route.providerConnectionId,providerId:route.providerId,modelId:route.modelId,
    behaviorMode:choice.behaviorMode,allowedTools:Object.freeze(allowedTools),
  });
  const receipt: ExecutionVariantReceipt = Object.freeze({
    variantId, activationVersion:activation.activationVersion,instructionsDigest,credentialRef:route.credentialRef,
  });
  return Object.freeze({binding,activation,receipt});
}
