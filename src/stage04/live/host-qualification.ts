import type {DatabaseSync} from 'node:sqlite';
import {openProposalQualificationPermit,stage04QualificationRoute,type ProposalPermitConsent,type ProposalPermitScope} from './proposal-permit.ts';

/** This adapter has one explicitly reviewed proposal recipe, not a settings grant. */
export const stage04ProposalBinding=Object.freeze({
  action:'tori.builder.prepare',effect:'tori.builder.prepare.effect',input:'tori.builder.prepare.input',
  revision:'1',resource:'tori.extension-candidate',
});
type HostFacts=Omit<ProposalPermitScope,'programDigest'|'proposalResource'|'brokerInputDigest'>;
const fields=[
  'actorId','workspaceId','sessionId','threadId','routeId','providerId','providerConnectionId','modelId',
  'settingsRevision','policyRevision','agentActivation','releaseVersion','selectionRevision','extensionEpoch',
  'workflowActivation','capabilityId','capabilityRevision','packageDigest',
] as const satisfies readonly (keyof HostFacts)[];
const owned=new WeakSet<object>();

export type Stage04LiveQualification=ReturnType<typeof armStage04ProposalQualification>;
export const isStage04LiveQualification=(value:unknown):value is Stage04LiveQualification=>
  typeof value==='object'&&value!==null&&owned.has(value);

/** Host-only launcher. Consent, scope and prompt must be pinned by its trusted operator. */
export function armStage04ProposalQualification(database:DatabaseSync,consent:ProposalPermitConsent,expectedPrompt:string,
  now=Date.now){
  const scope=Object.freeze({...consent.scope});
  if(typeof expectedPrompt!=='string'||!expectedPrompt.trim()||scope.capabilityId!==stage04ProposalBinding.action||
    scope.capabilityRevision!==stage04ProposalBinding.revision||scope.proposalResource!==stage04ProposalBinding.resource||
    scope.routeId!==stage04QualificationRoute.routeId)
    throw Error('TORI_STAGE04_QUALIFICATION_DENIED');
  let readCurrent:(()=>boolean)|undefined;
  const permit=openProposalQualificationPermit(database,{...consent,scope},{now,isCurrent:()=>readCurrent?.()===true});
  const qualification=Object.freeze({
    prepare(actual:HostFacts,allowed:readonly {capabilityId:string;capabilityRevision:string}[],isCurrent:()=>boolean){
      if(readCurrent||fields.some(key=>actual[key]!==scope[key])||isCurrent()!==true)return;
      readCurrent=isCurrent;
      const quietWriteApprovals=permit.policyFor(scope,allowed);
      if(!quietWriteApprovals)return;
      return Object.freeze({
        quietWriteApprovals,scope,
        beginTurn(turn:Readonly<{actorId:string;threadId:string;turnId:string;input:string}>,signal:AbortSignal){
          return turn.actorId===scope.actorId&&turn.threadId===scope.threadId&&turn.input===expectedPrompt&&
            permit.beginTurn(scope,turn.turnId,signal);
        },
        claim:permit.claim,
      });
    },
    revoke:permit.revoke,
  });
  owned.add(qualification);
  return qualification;
}
