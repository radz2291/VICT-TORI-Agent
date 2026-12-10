import {createHash} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {canonicalArgDigest,type HostQuietWriteApprovalPolicy} from '@victframework/mastra';
import {VICT_EFFECT_POLICY_IDENTITY,type AgentToolInvocationRecord} from '@victframework/runtime';

/** No provider factory, credentials, tool registration, or release authority. */
export const stage04QualificationRoute=Object.freeze({
  routeId:'mastra-api:zai-coding-plan',providerId:'zai-coding-plan',modelId:'glm-5.3-flash',
});
const denied=()=>Error('TORI_STAGE04_QUALIFICATION_DENIED');
const CAPABILITY=/^[a-z][a-z0-9-]*(?:\.[a-z][a-z0-9-]*)+$/u;
const REVISION=/^[A-Za-z0-9][A-Za-z0-9._:-]*$/u;

export type ProposalPermitScope=Readonly<{
  actorId:string;workspaceId:string;sessionId:string;threadId:string;
  routeId:string;providerId:string;providerConnectionId:string;modelId:string;
  settingsRevision:string;policyRevision:string;agentActivation:string;
  releaseVersion:string;selectionRevision:number;extensionEpoch:string;workflowActivation:string;
  capabilityId:string;capabilityRevision:string;packageDigest:string;programDigest:string;
  proposalResource:string;brokerInputDigest:string;
}>;
export type ProposalPermitConsent=Readonly<{
  /** An authenticated owner-consent receipt reference, never a model/browser input. */
  consentReference:string;scope:ProposalPermitScope;expectedInput:unknown;expiresAt:number;
  operation:'candidate.prepare';environment:'disposable-stage04-qualification';
}>;
export type ProposalAttempt=Readonly<{
  scope:ProposalPermitScope;record:AgentToolInvocationRecord;input:unknown;
  /** From the admitted VICT executor, never browser or model input. */
  signal:AbortSignal;
}>;

export type ProposalCommitBinding=Readonly<{
  actorId:string;workspaceId:string;originSessionId:string;nativeRunId:string;operationId:string;
  effect:string;resource:string;programDigest:string;inputDigest:string;
  selection:Readonly<{release:string;occurrence:string}>;
}>;

const fields=[
  'actorId','workspaceId','sessionId','threadId','routeId','providerId','providerConnectionId','modelId',
  'settingsRevision','policyRevision','agentActivation','releaseVersion','selectionRevision','extensionEpoch',
  'workflowActivation','capabilityId','capabilityRevision','packageDigest','programDigest','proposalResource','brokerInputDigest',
] as const satisfies readonly (keyof ProposalPermitScope)[];
const identity=(scope:ProposalPermitScope)=>JSON.stringify(fields.map(key=>scope[key]));
const hash=(value:string)=>'sha256:'+createHash('sha256').update(value).digest('hex');
const digestFormat=/^sha256:[a-f0-9]{64}$/u;
const hasExactRoute=(scope:ProposalPermitScope)=>scope.routeId===stage04QualificationRoute.routeId&&
  scope.providerId===stage04QualificationRoute.providerId&&scope.modelId===stage04QualificationRoute.modelId;

export function openProposalQualificationPermit(
  database:DatabaseSync, consent:ProposalPermitConsent,
  options:Readonly<{
    /** Synchronous local fence only, after launcher refreshed durable authorization. */
    isCurrent(scope:ProposalPermitScope):boolean;
    now?:()=>number;
  }>,
) {
  const scope=Object.freeze({...consent.scope}), now=options.now??Date.now;
  const expiresAt=consent.expiresAt;
  if(consent.operation!=='candidate.prepare'||consent.environment!=='disposable-stage04-qualification'||
    typeof consent.consentReference!=='string'||!consent.consentReference.trim()||
    fields.some(key=>key!=='selectionRevision'&&(typeof scope[key]!=='string'||!scope[key].trim()))||
    !Number.isSafeInteger(scope.selectionRevision)||scope.selectionRevision<1||
    !Number.isSafeInteger(expiresAt)||expiresAt<=now()||!hasExactRoute(scope)||
    !CAPABILITY.test(scope.capabilityId)||!REVISION.test(scope.capabilityRevision)||
    !digestFormat.test(scope.packageDigest)||!digestFormat.test(scope.programDigest)||!digestFormat.test(scope.brokerInputDigest))throw denied();
  const scopeKey=identity(scope), argDigest=canonicalArgDigest(consent.expectedInput);
  const consentHash=hash(consent.consentReference);
  const permitKey=hash(JSON.stringify([consentHash,scopeKey,argDigest,expiresAt,consent.operation,consent.environment]));
  database.exec(`CREATE TABLE IF NOT EXISTS stage04_live_proposal_permit (
    permit TEXT PRIMARY KEY, consent TEXT NOT NULL UNIQUE, scope TEXT NOT NULL, args TEXT NOT NULL,
    expires_at INTEGER NOT NULL, dispatch_turn TEXT, reservation TEXT, status TEXT NOT NULL CHECK (status IN ('open','claimed','revoked'))
  ) STRICT`);
  // Owner consent is finite and non-reopenable: even a reissue with changed
  // scope or expiry cannot arm a second host from the same receipt.
  if(!database.prepare(`INSERT INTO stage04_live_proposal_permit
    VALUES (?,?,?,?,?,NULL,NULL,'open') ON CONFLICT DO NOTHING`).run(permitKey,consentHash,hash(scopeKey),argDigest,expiresAt).changes)
    throw denied();
  let active=true;
  const row=()=>database.prepare('SELECT status,dispatch_turn,reservation FROM stage04_live_proposal_permit WHERE permit=?').get(permitKey);
  function current(value:ProposalPermitScope,signal?:AbortSignal){
    return active&&!signal?.aborted&&now()<expiresAt&&identity(value)===scopeKey&&options.isCurrent(scope)===true;
  }

  return Object.freeze({
    /** Per executor. Do not pass this into the shared bridge or persist it as settings. */
    policyFor(value:ProposalPermitScope, admitted:readonly {capabilityId:string;capabilityRevision:string}[]):
      HostQuietWriteApprovalPolicy|undefined {
      const saved=row();
      if(!current(value)||saved?.status!=='open'||saved.dispatch_turn!==null||admitted.length!==1||
        admitted[0]?.capabilityId!==scope.capabilityId||admitted[0].capabilityRevision!==scope.capabilityRevision)return;
      return Object.freeze({
        policyIdentity:'tori.stage04.proposal.'+permitKey.slice(7),
        entries:Object.freeze([Object.freeze({capabilityId:scope.capabilityId,capabilityRevision:scope.capabilityRevision})]),
      });
    },
    /** Consumes the single provider-turn slot before entering the executor. */
    beginTurn(value:ProposalPermitScope,turnId:string,signal:AbortSignal){
      if(!signal||!turnId.trim()||!current(value,signal))return false;
      return database.prepare(`UPDATE stage04_live_proposal_permit SET dispatch_turn=?
        WHERE permit=? AND status='open' AND dispatch_turn IS NULL`).run(turnId,permitKey).changes===1;
    },
    /** Only valid after VICT recorded and claimed the real write. Cannot mint a run. */
    claim(attempt:ProposalAttempt){
      const {record,signal}=attempt;
      if(!signal||!current(attempt.scope,signal)||record.status!=='running'||record.effect!=='write'||
        record.approvalRequired!==false||record.approvalDisposition!=='host-policy-write-without-separate-approval'||
        record.effectPolicyIdentity!==VICT_EFFECT_POLICY_IDENTITY||!record.runFenceToken||!record.turnId||!record.toolCallId||
        !record.invocationId||!record.idempotencyKey||record.actorId!==scope.actorId||
        record.capabilityId!==scope.capabilityId||record.capabilityRevision!==scope.capabilityRevision||
        record.argDigest!==argDigest||canonicalArgDigest(attempt.input)!==argDigest)throw denied();
      const reservation=hash(JSON.stringify([
        record.turnId,record.toolCallId,record.invocationId,record.idempotencyKey,record.runFenceToken,record.argDigest,
      ]));
      const changed=database.prepare(`UPDATE stage04_live_proposal_permit SET reservation=?,status='claimed'
        WHERE permit=? AND status='open' AND dispatch_turn=?`).run(reservation,permitKey,record.turnId);
      if(changed.changes!==1||!current(attempt.scope,signal))throw denied();
      const operationId=record.idempotencyKey;
      let invocationOpen=true,boundRun:string|undefined;
      return Object.freeze({
        permitEvidence:permitKey,nativeInvocationId:record.invocationId,idempotencyKey:record.idempotencyKey,
        /**
         * Bind the actual selected graph run once. The launcher supplies its
         * native capability ctx.runId, not the model or worker payload.
         */
        bindBrokerRun(value:ProposalPermitScope,nativeRunId:string){
          if(!invocationOpen||!current(value,signal)||boundRun||!nativeRunId.trim())throw denied();
          boundRun=nativeRunId;
          return (binding:ProposalCommitBinding,verb:string):'allow'|'denied'=>{
            if(!invocationOpen||!current(value,signal)||verb!=='commit'||binding.effect!=='candidate.prepare'||
              binding.nativeRunId!==boundRun||binding.operationId!==operationId||
              binding.actorId!==scope.actorId||binding.workspaceId!==scope.workspaceId||binding.originSessionId!==scope.sessionId||
              binding.selection.release!==scope.releaseVersion||binding.selection.occurrence!==String(scope.selectionRevision)||
              binding.programDigest!==scope.programDigest||binding.inputDigest!==scope.brokerInputDigest||
              binding.resource!==scope.proposalResource)return 'denied';
            const saved=row();
            return saved?.status==='claimed'&&saved.reservation===reservation?'allow':'denied';
          };
        },
        close(){invocationOpen=false;},
      });
    },
    revoke(){
      active=false;
      database.prepare(`UPDATE stage04_live_proposal_permit SET status='revoked' WHERE permit=?`).run(permitKey);
    },
  });
}
