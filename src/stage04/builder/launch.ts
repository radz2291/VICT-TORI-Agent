import {randomBytes} from 'node:crypto';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {isAbsolute,join} from 'node:path';
import {OFFLINE_MODEL_ID,OFFLINE_MODEL_PROVIDER} from '@victframework/mastra';
import {startStage02Preview} from '../../host/stage02-preview.ts';
import type {SyntheticChatWriteOperator} from '../../host/stage04-chat-write.ts';
import {openBuilder,actionId,extensionId} from '../../../extensions/builder/adapter.ts';
import {CandidateStaging,materializeCandidate} from './staging.mjs';
import {createDeclarativeExtension} from './generated-adapter.ts';
import {names} from './author.mjs';
import type {BuilderCandidate} from './handoff.ts';
import type {Stage04SelectedMaterial} from '../operator/coordinator.ts';
import {digest} from '../worker/program.mjs';
import {openDetachedForm,verifyDetached} from './detached.ts';
import {createInteractivePreviews} from './interactive.ts';

type Preview=Awaited<ReturnType<typeof startStage02Preview>>;
type Policies=Parameters<typeof openBuilder>[0];
type Options=Readonly<{
  assetsDir:string;workerPolicy:Policies['workerPolicy'];authorPolicy:Policies['authorPolicy'];packageSetDigest:string;
  historyPageSize:number;reviewValidityMs:number;
  /** Host-chosen lifetime of temporary interactive previews. */
  interactivePreviewValidityMs?:number;
  qualifyForOwnerReview:(evidence:Readonly<BuilderCandidate & {extensionId:string;requestedGrants:readonly string[];
    detachedEvidenceDigest:string}>)=>boolean|Promise<boolean>;
  offlineChat:Readonly<{prompt:string;args:Record<string,unknown>}>;
  syntheticChatWriteOperator:SyntheticChatWriteOperator;
}>;
const route:Policies['allowedRoute']=r=>r.routeId==='stage02-generated-preview'&&r.providerId===OFFLINE_MODEL_PROVIDER&&r.modelId===OFFLINE_MODEL_ID;

/** Isolated offline owner-review workspace. Never opens owner data or a live route. */
export async function startStage04BuilderWorkspace(options:Options){
  if(!isAbsolute(options.assetsDir))throw Error('BUILDER_ASSETS_REQUIRED');
  const directory=mkdtempSync(join(tmpdir(),'tori-stage04-builder-review-'));
  type Scope={actorId:string;workspaceId:string};
  const materials=new Map<string,{scope:Scope;candidate:BuilderCandidate;material:Stage04SelectedMaterial;
    verify:()=>unknown;evidence:string}>();
  const grants=new Set<string>();let app:Preview|undefined,closing=false;
  const key=(id:string,revision:string)=>JSON.stringify([id,revision]);
  const getPacket=(candidate:BuilderCandidate,scope:Scope)=>{
    const stage=new CandidateStaging(join(directory,'stage04-staging.sqlite'));
    try{
      const packet=stage.read(scope,candidate.candidateId,candidate.revision,()=>closing?'stale':'allow');
      if(packet?.envelope.treeDigest===candidate.treeDigest)return packet;
    }finally{stage.close();}
  };
  const trials=options.interactivePreviewValidityMs===undefined?undefined:createInteractivePreviews({
    validityMs:options.interactivePreviewValidityMs,
    async open(candidate,scope,signal){
      const packet=getPacket(candidate,scope);
      if(!packet)throw Error('BUILDER_PREVIEW_STALE');
      return openDetachedForm(packet,options,signal);
    },
  });
  async function close(){
    if(closing)return;closing=true;
    try{await trials?.close();await app?.close();}
    finally{rmSync(directory,{recursive:true,force:true,maxRetries:5,retryDelay:50});}
  }
  try{
    const builder=openBuilder({workerPolicy:options.workerPolicy,authorPolicy:options.authorPolicy,
      packageSetDigest:options.packageSetDigest,allowedRoute:route,
      ...(trials?{previewForm:(candidate,scope,cmd,authorizes)=>trials.handle(scope,candidate,cmd,authorizes)}:{}),
      async prepareOwnerReview(candidate,scope,signal){
        const packet=getPacket(candidate,scope);
        if(!packet||!app?.stage04||closing)return;
        const evidence=await verifyDetached(packet,options,signal);
        const requestedGrants:readonly string[]=Object.freeze([...packet.envelope.grants]);
        if(!await options.qualifyForOwnerReview({...candidate,extensionId:packet.envelope.extensionId,requestedGrants,detachedEvidenceDigest:evidence}))return;
        signal.throwIfAborted();if(closing||!getPacket(candidate,scope))return;
        const staged=materializeCandidate(packet,directory),n=names(packet.envelope.extensionId);
        const definition=createDeclarativeExtension({packet,materialized:staged,workerPolicy:options.workerPolicy,
          hasGrant:x=>!closing&&x.actorId===scope.actorId&&x.workspaceId===scope.workspaceId&&
            x.activation.extensionId===packet.envelope.extensionId&&grants.has(x.grant),
          history:{pageSize:options.historyPageSize,canRead:x=>!closing&&x.actorId===scope.actorId&&
            x.workspaceId===scope.workspaceId&&x.extensionId===packet.envelope.extensionId&&x.resource===n.artifact&&grants.has(n.action)}});
        for(const grant of requestedGrants)grants.add(grant);
        materials.set(key(candidate.candidateId,candidate.revision),{scope,candidate,verify:staged.validate,evidence,
          material:{snapshot:{...packet.envelope,kind:'install'},definition,packageDigest:staged.snapshot.digest}});
        // No owner decision or selection credential is given to the builder.
        return app.stage04.propose({candidateId:candidate.candidateId,revision:candidate.revision,kind:'install'});
      }});
    app=await startStage02Preview({directory,assetsDir:options.assetsDir,vaultKey:randomBytes(32),
      workspaceExtensions:[builder],bootstrapGeneratedExtensions:[extensionId],
      generatedChatCard:{actionId,fixtureToolInput:options.offlineChat},syntheticChatWriteOperator:options.syntheticChatWriteOperator,
      stage04Activation:{occupantKey:'isolated-stage04-builder',approvalValidityMs:options.reviewValidityMs,
        async readMaterial(ref){
          if(closing||ref.kind!=='install')return;
          const saved=materials.get(key(ref.candidateId,ref.revision));
          if(!saved||!getPacket(saved.candidate,saved.scope))return;
          saved.verify();return saved.material;
        },
        async readEvidence(ref){
          const saved=materials.get(key(ref.candidateId,ref.revision));
          return !closing&&saved&&getPacket(saved.candidate,saved.scope)?saved.evidence:undefined;
        },
        async readAuthority(){
          const approvedGrants=[...grants].sort();
          return {policyRevision:digest(approvedGrants),approvedGrants};
        },
      }});
    return {server:app.server,inspection:app.inspect,directory,close};
  }catch(error){await close();throw error;}
}
