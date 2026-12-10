import {randomBytes,randomUUID} from 'node:crypto';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {isAbsolute,join} from 'node:path';
import {OFFLINE_MODEL_ID,OFFLINE_MODEL_PROVIDER} from '@victframework/mastra';
import {startStage02Preview} from '../../host/stage02-preview.ts';
import type {SyntheticChatWriteOperator} from '../../host/stage04-chat-write.ts';
import {extensionSurfaceEndpoint,type WorkspaceExtensionSurface} from '../../extensions/ui-contract.ts';
import {openBuilder,actionId,extensionId} from '../../../extensions/builder/adapter.ts';
import {CandidateStaging,materializeCandidate} from './staging.mjs';
import {createDeclarativeExtension} from './generated-adapter.ts';
import {names} from './author.mjs';
import type {BuilderCandidate} from './handoff.ts';
import type {Stage04SelectedMaterial} from '../operator/coordinator.ts';
import {digest} from '../worker/program.mjs';

type Preview=Awaited<ReturnType<typeof startStage02Preview>>;
type Policies=Parameters<typeof openBuilder>[0];
type Options=Readonly<{
  assetsDir:string;workerPolicy:Policies['workerPolicy'];authorPolicy:Policies['authorPolicy'];packageSetDigest:string;
  historyPageSize:number;reviewValidityMs:number;
  qualifyForOwnerReview:(evidence:Readonly<BuilderCandidate & {extensionId:string;requestedGrants:readonly string[];
    detachedEvidenceDigest:string}>)=>boolean|Promise<boolean>;
  offlineChat:Readonly<{prompt:string;args:Record<string,unknown>}>;
  syntheticChatWriteOperator:SyntheticChatWriteOperator;
}>;
const route:Policies['allowedRoute']=r=>r.routeId==='stage02-generated-preview'&&r.providerId===OFFLINE_MODEL_PROVIDER&&r.modelId===OFFLINE_MODEL_ID;

async function verifyDetached(packet:any,options:Options,signal:AbortSignal){
  const directory=mkdtempSync(join(tmpdir(),'tori-stage04-detached-evidence-'));
  let preview:Preview|undefined;
  try{
    const packageFiles=materializeCandidate(packet,directory),id=packageFiles.snapshot.manifest.id,n=names(id);
    const records:{runId:string;recordId:string}[]=[];
    // Only the separately disposable verification process gets a synthetic grant.
    const detached=createDeclarativeExtension({packet,materialized:packageFiles,workerPolicy:options.workerPolicy,
      hasGrant:req=>req.activation.extensionId===id&&req.grant===n.action,onRecord:r=>records.push(r)});
    preview=await startStage02Preview({directory,assetsDir:options.assetsDir,vaultKey:randomBytes(32),
      workspaceExtensions:[detached],bootstrapGeneratedExtensions:[id]});
    const boot=await fetch(preview.server.bootstrapUrl,{redirect:'manual',signal});
    const cookie=boot.headers.getSetCookie()[0]?.split(';')[0],origin=preview.server.origin;
    if(boot.status!==303||!cookie)throw Error('BUILDER_DETACHED_REQUIRED');
    async function request(path:string,body?:unknown,expected=200){
      const r=await fetch(origin+path,{signal,redirect:'error',headers:{cookie:cookie!,
        ...(body===undefined?{}:{origin,'content-type':'application/json'})},
        ...(body===undefined?{}:{method:'POST',body:JSON.stringify(body)})});
      if(r.status!==expected)throw Error('BUILDER_DETACHED_REQUIRED');return await r.json();
    }
    const state=await request('/api/workspace');
    const surface=state.extensionSurfaces?.find((s:WorkspaceExtensionSurface)=>s.id===n.route);
    if(!surface)throw Error('BUILDER_DETACHED_REQUIRED');
    const target=extensionSurfaceEndpoint(surface),view=await request(target);
    if(Object.keys(view.nativeForm?.plan.actions??{}).join('')!==n.action)throw Error('BUILDER_DETACHED_REQUIRED');
    const input=Object.fromEntries(packet.brief.fields.filter((f:any)=>f.required).map((f:any)=>[f.name,
      f.codec==='date'?'2026-01-01':f.codec==='https'?'https://example.invalid/fictional-preview':'Fictional detached preview entry']));
    const intent={activation:surface.activation,command:{actionId:n.action,requestId:randomUUID(),input}};
    await request(target,intent);await request(target,intent,409);
    const inspected=await preview.inspect();
    if(records.length!==1||!records[0]?.runId||inspected?.layers.installed.state!=='current')throw Error('BUILDER_DETACHED_REQUIRED');
    signal.throwIfAborted();
    return digest({kind:'selected-detached-native-stock-form',treeDigest:packet.envelope.treeDigest,
      selectedRelease:surface.activation.releaseVersion,occurrence:surface.activation.selectionOccurrence,
      action:n.action,formVersion:view.nativeForm.plan.applicationVersion,record:records[0]});
  }finally{try{await preview?.close();}finally{rmSync(directory,{recursive:true,force:true,maxRetries:5,retryDelay:50});}}
}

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
  async function close(){if(closing)return;closing=true;try{await app?.close();}finally{rmSync(directory,{recursive:true,force:true,maxRetries:5,retryDelay:50});}}
  try{
    const builder=openBuilder({workerPolicy:options.workerPolicy,authorPolicy:options.authorPolicy,
      packageSetDigest:options.packageSetDigest,allowedRoute:route,async prepareOwnerReview(candidate,scope,signal){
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
