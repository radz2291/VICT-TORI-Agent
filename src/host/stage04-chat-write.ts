import type {ProposalCommitBinding} from '../stage04/live/proposal-permit.ts';
import {canonicalArgDigest} from '@victframework/mastra';
import {authenticatedActorContext} from '@victframework/runtime';
import type {ApplicationPlan,NativeWorkflowRegistration} from '@victframework/application';
import type {ActivationManifest,AgentApprovalRecord,AgentControlStores,AgentToolInvocationRecord,AgentTurnRecord} from '@victframework/runtime';
import type {Contract} from '@victframework/sdk';

export type ChatWriteRegistration=Readonly<{
  capabilityId:string;
  capabilityRevision:string;
  permissions:readonly string[];
  output:Contract;
}>;

export type ChatWriteAuthority=Readonly<{
  invocationId:string;
  idempotencyKey:string;
  approvalId?:string;
  permitEvidence?:string;
  bindQualificationBroker?(nativeRunId:string):(binding:ProposalCommitBinding,verb:string)=>'allow'|'denied';
  workflowActivationVersion:string;
  /** Recheck durable authority immediately before the extension broker's atomic commit. */
  authorizes():Promise<boolean>;
  /** Pin the current owner assignment through the synchronous broker fence. */
  stillAssigned():boolean;
}>;

export function pinChatWriteWorkflow(
  action:ApplicationPlan['actions'][string]|undefined,registration:NativeWorkflowRegistration|undefined,
  manifest:ActivationManifest|undefined,write:ChatWriteRegistration,input:Contract|undefined,
){
  if(action?.kind!=='capability'||action.revision!=='1'||!registration||!manifest||!input||
    manifest.graphId!==registration.graphId||manifest.activationVersion!==registration.activationVersion||
    action.id!==registration.actionId||action.capabilityId!==write.capabilityId||action.capabilityRevision!==write.capabilityRevision||
    action.inputContractId!==input.id||action.inputContractRevision!==input.revision||
    action.outputContractId!==write.output.id||action.outputContractRevision!==write.output.revision)
    throw Error('TORI_EXTENSION_CHAT_WRITE_BINDING_MISMATCH');
  const writes=manifest.bindings.filter(binding=>binding.effect==='write');
  const binding=writes[0];
  const permissions=binding?.authority?.permissions??[];
  if(writes.length!==1||manifest.bindings.some(binding=>!['read','pure','write'].includes(binding.effect))||
    binding?.capability!==write.capabilityId||binding.revision!==write.capabilityRevision||
    binding.input?.id!==input.id||binding.input.revision!==input.revision||
    binding.output?.id!==write.output.id||binding.output.revision!==write.output.revision||
    !permissions.length||
    permissions.length!==write.permissions.length||new Set(write.permissions).size!==permissions.length||
    permissions.some(permission=>!write.permissions.includes(permission)))
    throw Error('TORI_EXTENSION_CHAT_WRITE_BINDING_MISMATCH');
  const version=registration.activationVersion;
  return Object.freeze({version,active:()=>registration.runtime.activeGraph()?.activationVersion===version});
}

export type ChatWriteInvocationContext=Readonly<{
  victInvocationId?:string;
  victToolCallId?:string;
  victIdempotencyKey?:string;
  signal?:AbortSignal;
}>;

export async function readClaimedChatWrite(stores:AgentControlStores,turn:AgentTurnRecord,context:ChatWriteInvocationContext,
  ref:{capabilityId:string;capabilityRevision:string},input:unknown,expected?:AgentToolInvocationRecord){
  if(!context.victInvocationId||!context.victToolCallId||!context.victIdempotencyKey||
    !context.signal||context.signal.aborted||await stores.turns.hasCancelIntent(turn.turnId))return;
  const invocation=await stores.invocations.getInvocation(context.victInvocationId);
  if(!invocation||invocation.status!=='running'||!invocation.runFenceToken||
    (expected&&invocation.runFenceToken!==expected.runFenceToken)||
    invocation.turnId!==turn.turnId||invocation.actorId!==turn.actorId||
    invocation.toolCallId!==context.victToolCallId||invocation.idempotencyKey!==context.victIdempotencyKey||
    invocation.capabilityId!==ref.capabilityId||invocation.capabilityRevision!==ref.capabilityRevision||
    invocation.argDigest!==canonicalArgDigest(input)||invocation.effect!=='write')return;
  return invocation;
}

export async function readChatWriteDecision(stores:AgentControlStores,turn:AgentTurnRecord,context:ChatWriteInvocationContext,
  ref:{capabilityId:string;capabilityRevision:string},input:unknown,expected?:AgentToolInvocationRecord){
  const invocation=await readClaimedChatWrite(stores,turn,context,ref,input,expected);
  if(!invocation||invocation.approvalRequired!==true||invocation.approvalDisposition!=='default-effect-policy'||!context.signal)return;
  const approvals=await stores.approvals.listApprovalsForInvocation(invocation.invocationId);
  const approval=approvals.length===1?approvals[0]:undefined;
  if(!approval||approval.status!=='approved'||approval.requiredApproverRole!=='approver'||approval.environment!=='local'||approval.expiresAt<=Date.now()||
    !approval.approverActorId||approval.approverActorId===turn.actorId||
    approval.actorId!==turn.actorId||approval.agentProfileVersion!==turn.agentProfileVersion||
    approval.turnId!==turn.turnId||approval.invocationId!==invocation.invocationId||
    approval.toolCallId!==invocation.toolCallId||approval.toolName!==invocation.toolName||
    approval.capabilityId!==ref.capabilityId||approval.capabilityRevision!==ref.capabilityRevision||
    approval.argDigest!==invocation.argDigest||approval.effect!=='write')return;
  const approver=await stores.actors.get(approval.approverActorId);
  if(approver?.status!=='active'||!approver.roles.includes(approval.requiredApproverRole)||
    !authenticatedActorContext(approver,approver.actorId).scopes.includes('agent.tool.approve')||context.signal.aborted)return;
  return {invocation,approvalId:approval.approvalId};
}

/** In-process operator test port. Not a workspace or extension surface. */
export type SyntheticChatWriteOperator=Readonly<{
  bind(decide:(input:Readonly<{
    approvalId:string;invocationId:string;turnId:string;argDigest:string;decision:'approved'|'declined';
  }>)=>Promise<AgentApprovalRecord>):void;
}>;
export const syntheticChatWriteApprover='tori.synthetic.stage04-write-approver';
