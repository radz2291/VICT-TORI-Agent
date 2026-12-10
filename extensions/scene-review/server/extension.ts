import {openSceneCard,type SceneCardRoute} from './chat-card.ts';
import {createHash} from 'node:crypto';
import {readFileSync,readdirSync} from 'node:fs';
import {join,relative} from 'node:path';
import {fileURLToPath} from 'node:url';
import type {TrustedWorkspaceExtension,WorkspaceExtensionHost,WorkspaceExtensionRuntime,ExtensionSurfaceRequest} from '../../../src/extensions/ui-contract.ts';
import {sameExtensionActivation,validExtensionKey} from '../../../src/extensions/ui-contract.ts';
import {createSceneReviewRuntime,SCENE_REVIEW_ACTIONS} from './scene-review-runtime.ts';
import {openSceneReviewStore} from './scene-review-store.ts';
import {createSceneReviewDraft,sceneDraftAuthoringCatalog,SCENE_DRAFT_ACTIONS} from './scene-review-draft.ts';
import {openSceneReviewDraftStore} from './scene-review-draft-store.ts';
import {createStage03ArtifactDomain,sceneArtifactCompilerContracts,SCENE_ARTIFACT_ACTIONS} from './stage03-artifacts.ts';
import {openSceneArtifactStore} from './scene-artifacts.ts';
import {loadSceneReviewDescriptors,sceneReviewAuthoringContracts,parseSceneReviewPreviewCommand} from './scene-review-preview-port.ts';

const directory=fileURLToPath(new URL('../',import.meta.url));
export const sceneReviewExtensionId='tori.scene-review';
export const sceneReviewSurfaceId='tori.scene-review.workspace';
export const generatedSceneReviewDraft='Proposed revision: keep the scene’s key subject visible, then widen the frame to reveal the setting. No edit has been made.';
function hashImplementation(){
  const hash=createHash('sha256');
  for(const group of ['browser','server']){
    for(const item of readdirSync(join(directory,group),{withFileTypes:true}).sort((a,b)=>a.name.localeCompare(b.name))){
      if(!item.isFile()||!(item.name.endsWith('.ts')||item.name.endsWith('.svelte')))continue;
      const path=join(directory,group,item.name);
      hash.update(relative(directory,path).replaceAll('\\','/')+'\0');
      hash.update(readFileSync(path));
    }
  }
  return 'sha256:'+hash.digest('hex');
}

export function sceneReviewExtension(options:Readonly<{questionLifetimeMs:number;chatRoutes?:readonly SceneCardRoute[];beforeOfferResult?:(signal:AbortSignal|undefined)=>Promise<void>}>):TrustedWorkspaceExtension {
  return {directory,implementationDigest:hashImplementation(),title:'Scene Review',
    description:'Review a scene, choose a direction and keep a revision brief.',
    open:host=>openSceneReviewExtension(host,options),
  };
}

async function openSceneReviewExtension(host:WorkspaceExtensionHost,options:{questionLifetimeMs:number;chatRoutes?:readonly SceneCardRoute[];beforeOfferResult?:(signal:AbortSignal|undefined)=>Promise<void>}):Promise<WorkspaceExtensionRuntime>{
  const uiExtensions=await loadSceneReviewDescriptors();
  const {ownerActorId:actor,workspaceId:space,extensionId}=host;
  const now=()=>host.now().getTime();
  const questionStore=openSceneReviewStore(join(host.directory,'scene-review.sqlite'),{questionLifetimeMs:options.questionLifetimeMs,now});
  const artifactStore=openSceneArtifactStore(join(host.directory,'scene-artifacts.sqlite'),{now});
  const draftStore=openSceneReviewDraftStore(join(host.directory,'scene-drafts.sqlite'));
  const ports={current:host.current,authorizeSession:host.authorizeSession};
  const question=createSceneReviewRuntime({store:questionStore,...ports});
  const artifacts=createStage03ArtifactDomain({store:artifactStore,...ports});
  type Run=Readonly<{sessionId:string;turnId:string}>;
  const inFlight=new Map<string,Run>();
  const draft=createSceneReviewDraft({
    store:draftStore,question:questionStore,...ports,
    activationEpoch:()=>host.lifecycle.capture(extensionId)?.epoch,
    async start(sessionId,text,pin){
      const activation=host.lifecycle.capture(extensionId);
      if(!activation)throw Error('TORI_EXTENSION_UNAVAILABLE');
      const result=await host.startAgentTurn(sessionId,text,pin);
      const turnId=result.turn?.turnId;
      if(turnId){
        if(!sameExtensionActivation(activation,host.lifecycle.capture(extensionId))){
          await host.stopAgentTurn(sessionId,turnId).catch(()=>undefined);
          throw Error('TORI_EXTENSION_UNAVAILABLE');
        }
        const running={sessionId,turnId};
        inFlight.set(turnId,running);
        void result.outcomePromise.finally(()=>{if(inFlight.get(turnId)===running)inFlight.delete(turnId);}).catch(()=>undefined);
      }
      return result;
    },
    stop:host.stopAgentTurn,getTurn:host.readAgentTurn,resultText:host.readTurnReply,
    async commitDraft(row){
      if(host.lifecycle.capture(extensionId)?.epoch!==row.activationEpoch)throw Error('TORI_EXTENSION_ARTIFACT_UNAVAILABLE');
      const result=await artifacts.commitDraft(row);
      if(!result.ok)throw Error('TORI_EXTENSION_ARTIFACT_UNAVAILABLE');
      return result;
    },
  });
  const result=(status:number,body:unknown)=>({status,body});
  const refusal=(code:string,status=404)=>result(status,{ok:false,code});
  const statuses:Record<string,number>={INVALID_INPUT:400,DENIED:403,UNAVAILABLE:503,BUSY:423,STALE_QUESTION:409,
    EXPIRED:410,QUESTION_CLOSED:409,NOT_FOUND:404,REQUEST_CONFLICT:409,STALE_RELEASE:409,NOT_ACTIVE:409,
    ARTIFACT_INVALID:400,ARTIFACT_DENIED:404,ARTIFACT_UNAVAILABLE:503,ARTIFACT_CONFLICT:409,ARTIFACT_REQUEST_CONFLICT:409};
  const runDocument={module:'declaration/scene-review-ui.yaml',id:'tori.scene-review.run',revision:'2'};
  const artifactDocument={module:'declaration/scene-review-brief-ui.yaml',id:'tori.scene-review.brief',revision:'1'};
  function readDocument(kind:'run'|'brief'){
    const doc=kind==='run'?runDocument:artifactDocument;
    return host.readDocument(doc.id,doc.revision);
  }
  async function artifactReference(sessionId:string,runId:string){
    const ref=await artifacts.findForRun(actor,space,sessionId,runId);
    if(!ref.ok)return;
    const found=await artifacts.read(actor,space,sessionId,ref.artifactId);
    return found.ok?{id:found.artifact.id,title:found.artifact.title,revision:found.artifact.headRevision}:undefined;
  }
  async function handle(request:ExtensionSurfaceRequest){
    const {sessionId,tail,query}=request;
    if(request.method==='GET'){
      if(tail===''){
        const document=await readDocument('run');
        const projection=await question.read(actor,space,sessionId);
        if(!document||!projection||query.size)return refusal('UNAVAILABLE',503);
        const chosen=projection.run?.state==='completed'&&await draft.read(actor,space,sessionId,projection.run.id);
        const artifact=projection.run?.id&&await artifactReference(sessionId,projection.run.id);
        const brief=artifact&&await readDocument('brief');
        return result(200,{release:document.release,document,
          projection:{...projection,...(chosen?{draft:chosen}:{}),...(artifact?{artifact}:{})},
          ...(brief?{artifactDocument:brief}:{})});
      }
      if(tail!=='/artifact'&&tail!=='/artifact/changes')return refusal('NOT_FOUND');
      const changes=tail.endsWith('/changes');
      const name=changes?'cursor':'revision';
      const id=query.get('artifactId'), raw=query.get(name), n=raw===null?undefined:Number(raw);
      if(!validExtensionKey(id)||query.size!==1+Number(raw!==null)||(changes&&raw===null)||
         (raw!==null&&(!/^[0-9]{1,16}$/.test(raw)||!Number.isSafeInteger(n)||(!changes&&n===0))))
        return refusal('ARTIFACT_INVALID',400);
      const output=changes?await artifacts.changes(actor,space,sessionId,id,n!):await artifacts.read(actor,space,sessionId,id,n);
      return result(output.ok?200:statuses[output.code]??503,output);
    }
    if(tail||query.size)return refusal('NOT_FOUND');
    const command=parseSceneReviewPreviewCommand(request.command);
    if(!command)return refusal('INVALID_INPUT',400);
    const {release,intent}=command;
    if(intent.sessionId!==sessionId)return refusal('DENIED',403);
    const artifactAction=intent.action==='save-brief'||intent.action==='observe-brief';
    const document=await readDocument(artifactAction?'brief':'run');
    if(!document||!host.lifecycle.isCurrent(request.activation))return refusal('UNAVAILABLE',503);
    if(document.release.applicationVersion!==release.applicationVersion||document.release.selectionOccurrence!==release.selectionOccurrence||
       document.release.uiSourceDigest!==release.uiSourceDigest)return refusal('STALE_RELEASE',409);
    const output=intent.action==='save-brief'||intent.action==='observe-brief'?await artifacts.dispatch(actor,space,intent):
      intent.action==='draft-start'||intent.action==='draft-stop'?await draft.dispatch(actor,space,intent):
      await question.dispatch(actor,space,intent);
    return result(output.ok?200:statuses[output.code]??503,output.ok&&'nativeRunId' in output?{ok:true}:output);
  }
  const card=openSceneCard(host,options.beforeOfferResult,options.chatRoutes);
  return {
    chatCards:[card.registration],chatTools:[card.tool],
    surfaces:[{id:sceneReviewSurfaceId,revision:'1',title:'Scene Review',handle}],
    documents:[runDocument,artifactDocument,card.document],uiExtensions,
    capabilities:[...question.capabilities,...artifacts.capabilities,...card.capabilities],agentActions:draft.registrations,
    contracts:[...question.contracts,...draft.contracts,...artifacts.contracts,...card.contracts],
    compilerContracts:[...sceneReviewAuthoringContracts(question),
      ...sceneDraftAuthoringCatalog.contracts.map(ref=>({...ref,
        ...(ref.id===SCENE_DRAFT_ACTIONS['draft-start']+'.input'?{presentationFields:{originRunId:'string'}}:
          ref.id===SCENE_DRAFT_ACTIONS['draft-stop']+'.input'?{presentationFields:{originRunId:'string',turnId:'string'}}:{})})),
      ...sceneArtifactCompilerContracts,...card.compilerContracts],
    compilerCapabilities:sceneDraftAuthoringCatalog.capabilities,
    async authorizeDispatch(input){
      const id=input.request.actionId;
      if(Object.values(SCENE_REVIEW_ACTIONS).some(key=>key===id))return question.authorizeDispatch(input);
      if(Object.values(SCENE_DRAFT_ACTIONS).some(key=>key===id))return draft.authorizeDispatch(input);
      if(Object.values(SCENE_ARTIFACT_ACTIONS).some(key=>key===id))return artifacts.authorizeDispatch(input);
      return card.authorizeDispatch(input);
    },
    async artifactReference(sessionId){
      const run=(await question.read(actor,space,sessionId))?.run;
      const ref=run&&await artifactReference(sessionId,run.id);
      return ref?{surfaceId:sceneReviewSurfaceId,artifactId:ref.id,label:'Open revision brief'}:undefined;
    },
    async deactivated(){await Promise.allSettled([...inFlight.values()].map(row=>host.stopAgentTurn(row.sessionId,row.turnId)));},
    reconcile:()=>draft.reconcile(),
    async close(){try{await draft.close();}finally{draftStore.close();artifactStore.close();questionStore.close();}},
  };
}
