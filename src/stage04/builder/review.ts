import {mkdtempSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {openBuilder} from '../../../extensions/builder/adapter.ts';
import type {startStage02Preview} from '../../host/stage02-preview.ts';
import {createDisposableBranchTreeReviewDirectory} from '../../host/dedicated-branch-tree-launcher.ts';
import type {Stage04ActivationInput,Stage04SelectedMaterial} from '../operator/coordinator.ts';
import {digest} from '../worker/program.mjs';
import {names} from './author.mjs';
import {openDetachedForm,verifyDetached} from './detached.ts';
import {createDeclarativeExtension} from './generated-adapter.ts';
import type {BuilderCandidate} from './handoff.ts';
import {createInteractivePreviews} from './interactive.ts';
import {materializeCandidate,readStagedCandidate} from './staging.mjs';

type Policies=Parameters<typeof openBuilder>[0];
type Stage04=NonNullable<Awaited<ReturnType<typeof startStage02Preview>>['stage04']>;
type Scope={actorId:string;workspaceId:string};
type Options=Readonly<Pick<Policies,'workerPolicy'|'authorPolicy'|'packageSetDigest'|'fixtureRoute'|'chatModelHint'> & {
  recordWriteRoute?:Parameters<typeof createDeclarativeExtension>[0]['allowedRoute'];
  assetsDir:string;historyPageSize:number;reviewValidityMs:number;interactivePreviewValidityMs?:number;
  isClosing():boolean;
  readOperator():Stage04|undefined;
  qualifyForOwnerReview?(evidence:BuilderCandidate & Readonly<{
    extensionId:string;requestedGrants:readonly string[];detachedEvidenceDigest:string;
  }>):boolean|Promise<boolean>;
}>;

const integratedActivations=new WeakMap<Stage04ActivationInput,string>();
export function isIntegratedStage04Review(activation:Stage04ActivationInput,directory:string){
  return integratedActivations.get(activation)===directory;
}

/** The live review lane owns its workspace. It cannot opt an existing workspace into generated activation. */
export function createIntegratedStage04Review(options:Omit<Options,'fixtureRoute'>,guardedArchives=false){
  const directory=guardedArchives
    ? createDisposableBranchTreeReviewDirectory('owner-local')
    : mkdtempSync(join(tmpdir(),'tori-integrated-review-'));
  const review=createStage04BuilderReview(directory,'isolated-stage04-integrated',options,true);
  integratedActivations.set(review.activation,directory);
  return {...review,directory};
}

/** Shared checked material, protected trials and Operator proposal for a disposable workspace. */
export function createStage04BuilderReview(directory:string,occupantKey:string,options:Options,integrated?:true){
  const materials=new Map<string,{scope:Scope;candidate:BuilderCandidate;material:Stage04SelectedMaterial;
    verify:()=>unknown;evidence:string}>();
  const grants=new Set<string>();
  const key=(id:string,revision:string)=>JSON.stringify([id,revision]);
  const getPacket=(candidate:BuilderCandidate,scope:Scope)=>
    readStagedCandidate(directory,candidate,scope,()=>options.isClosing()?'stale':'allow');
  const trials=createInteractivePreviews({
    validityMs:options.interactivePreviewValidityMs??options.reviewValidityMs,
    async open(candidate,scope,signal){
      const packet=getPacket(candidate,scope);
      if(!packet)throw Error('BUILDER_PREVIEW_STALE');
      return openDetachedForm(packet,options,signal);
    },
  });
  const {workerPolicy,authorPolicy,packageSetDigest,fixtureRoute,recordWriteRoute,historyPageSize}=options;
  const builder=openBuilder({workerPolicy,authorPolicy,packageSetDigest,fixtureRoute,chatModelHint:options.chatModelHint,previewForm:trials.handle,
    async prepareOwnerReview(candidate,scope,signal){
      const operator=options.readOperator(),packet=getPacket(candidate,scope);
      if(!operator||!packet||options.isClosing())return;
      const n=names(packet.envelope.extensionId);
      const requestedGrants:readonly string[]=Object.freeze([...packet.envelope.grants]);
      if(requestedGrants.length!==1||requestedGrants[0]!==n.action)return;
      const evidence=await verifyDetached(packet,options,signal);
      if(options.qualifyForOwnerReview&&!await options.qualifyForOwnerReview({...candidate,extensionId:packet.envelope.extensionId,requestedGrants,detachedEvidenceDigest:evidence}))return;
      signal.throwIfAborted();
      if(options.isClosing()||!getPacket(candidate,scope))return;
      const staged=materializeCandidate(packet,directory);
      const definition=createDeclarativeExtension({packet,materialized:staged,workerPolicy,
        ...(integrated?{allowedRoute:recordWriteRoute,ownerRecordApproval:true as const}:{}),
        hasGrant:x=>!options.isClosing()&&x.actorId===scope.actorId&&x.workspaceId===scope.workspaceId&&
          x.activation.extensionId===packet.envelope.extensionId&&x.grant===n.action&&grants.has(x.grant),
        history:{pageSize:historyPageSize,canRead:x=>!options.isClosing()&&x.actorId===scope.actorId&&
          x.workspaceId===scope.workspaceId&&x.extensionId===packet.envelope.extensionId&&x.resource===n.artifact&&grants.has(n.action)}});
      grants.add(n.action);
      materials.set(key(candidate.candidateId,candidate.revision),{scope,candidate,verify:staged.validate,evidence,
        material:{snapshot:{...packet.envelope,kind:'install'},definition,packageDigest:staged.snapshot.digest}});
      // The Builder can request a checked proposal. The owner port alone can decide it.
      return operator.propose({candidateId:candidate.candidateId,revision:candidate.revision,kind:'install'});
    }});
  const activation:Stage04ActivationInput=Object.freeze({
    occupantKey,approvalValidityMs:options.reviewValidityMs,
    restoreDefinitions:()=>Array.from(materials.values(),saved=>{
      saved.verify();
      return saved.material.definition!;
    }),
    async readMaterial(ref){
      if(options.isClosing()||ref.kind!=='install')return;
      const saved=materials.get(key(ref.candidateId,ref.revision));
      if(!saved||!getPacket(saved.candidate,saved.scope))return;
      saved.verify();return saved.material;
    },
    async readEvidence(ref){
      const saved=materials.get(key(ref.candidateId,ref.revision));
      return !options.isClosing()&&saved&&getPacket(saved.candidate,saved.scope)?saved.evidence:undefined;
    },
    async readAuthority(){
      const approvedGrants=[...grants].sort();
      return {policyRevision:digest(approvedGrants),approvedGrants};
    },
  });
  return {builder,activation,close:trials.close};
}
