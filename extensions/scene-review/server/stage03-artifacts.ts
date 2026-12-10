import { AsyncLocalStorage } from 'node:async_hooks';
import type { NativeActionRequest,NativeActionResult } from '@victframework/application';
import type { CapabilityDefinition } from '@victframework/runtime';
import type { Contract } from '@victframework/sdk';
import type { SceneReviewMount } from './scene-review-runtime.ts';
import {validSceneArtifactContent,validSceneArtifactId,validSceneArtifactRevision,
  type openSceneArtifactStore,type SceneArtifactDraft,type SceneArtifactError,type SceneArtifactObservation,
  type SceneArtifactRefusal,type SceneArtifactScope,type SceneArtifactWrite} from './scene-artifacts.ts';

export const SCENE_ARTIFACT_ACTIONS=Object.freeze({'save-brief':'tori.scene-review.artifact.save','observe-brief':'tori.scene-review.artifact.observe'});
const operations=['save-brief','observe-brief'] as const;
type Op=typeof operations[number];
export type SceneArtifactIntent =
  | Readonly<{action:'save-brief';sessionId:string;requestId:string;artifactId:string;baseRevision:number;content:string}>
  | Readonly<{action:'observe-brief';sessionId:string;requestId:string;artifactId:string;enabled:boolean}>;
export type SceneArtifactOutcome=SceneArtifactRefusal|SceneArtifactWrite|SceneArtifactObservation;
const inputId=(op:Op)=>SCENE_ARTIFACT_ACTIONS[op]+'.input';
const resultId='tori.scene-review.artifact.result';
const rules = new Set<SceneArtifactError>(['ARTIFACT_INVALID','ARTIFACT_DENIED','ARTIFACT_CONFLICT','ARTIFACT_REQUEST_CONFLICT','ARTIFACT_UNAVAILABLE']);
const invalid={ok:false,code:'ARTIFACT_INVALID'} as const;
const denied={ok:false,code:'ARTIFACT_DENIED'} as const;
const unavailable={ok:false,code:'ARTIFACT_UNAVAILABLE'} as const;
const record=(x:unknown):Record<string,unknown>|undefined=> x!==null&&typeof x==='object'&&!Array.isArray(x)?x as Record<string,unknown>:undefined;

export function parseSceneArtifactIntent(value:unknown):SceneArtifactIntent|undefined {
  const r=record(value);
  if(!r||!validSceneArtifactId(r.sessionId)||!validSceneArtifactId(r.requestId)||!validSceneArtifactId(r.artifactId))return;
  const base={sessionId:r.sessionId,requestId:r.requestId,artifactId:r.artifactId};
  if(r.action==='save-brief'&&Object.keys(r).length===6&&validSceneArtifactRevision(r.baseRevision)
     &&validSceneArtifactContent(r.content))return {action:r.action,...base,baseRevision:r.baseRevision,content:r.content};
  if(r.action==='observe-brief'&&Object.keys(r).length===5&&typeof r.enabled==='boolean')return {action:r.action,...base,enabled:r.enabled};
}
function parseOutcome(value:unknown):SceneArtifactOutcome|undefined{
  const r=record(value);
  if(r?.ok===false&&Object.keys(r).length===2&&rules.has(r.code as SceneArtifactError))return {ok:false,code:r.code as SceneArtifactError};
  if(r?.ok===true&&Object.keys(r).length===3){
    if(validSceneArtifactId(r.artifactId)&&validSceneArtifactRevision(r.revision))return {ok:true,artifactId:r.artifactId,revision:r.revision};
    if(typeof r.enabled==='boolean'&&validSceneArtifactRevision(r.cursor))return {ok:true,enabled:r.enabled,cursor:r.cursor};
  }
}
function contract<T>(id:string,expected:string,decode:(x:unknown)=>T|undefined):Contract<T>{
  return {id,revision:'1',expected,parse(value){
    const result=decode(value);
    return result===undefined?{ok:false,issues:[{code:'TYPE',path:'$',message:'Invalid Scene Artifact contract.'}]}:
      {ok:true,value:result,issues:[]};
  }};
}
const inputContract=(op:Op)=>contract(inputId(op),'a valid Scene Artifact command',value=>{
  const intent=parseSceneArtifactIntent(value);
  return intent?.action===op?intent:undefined;
});
const requestContracts={'save-brief':inputContract('save-brief'),'observe-brief':inputContract('observe-brief')};
const resultContract=contract(resultId,'a safe Scene Artifact outcome',parseOutcome);
export const sceneArtifactCompilerContracts=[
  {id:inputId('save-brief'),revision:'1',presentationFields:{sessionId:'string',requestId:'string',artifactId:'string',baseRevision:'number',content:'string',action:'string'}},
  {id:inputId('observe-brief'),revision:'1',presentationFields:{sessionId:'string',requestId:'string',artifactId:'string',enabled:'boolean',action:'string'}},
  {id:resultId,revision:'1',presentationFields:{artifactId:'string',revision:'number',enabled:'boolean',cursor:'number'}},
] as const;
const sameIntent=(a:unknown,b:SceneArtifactIntent)=>JSON.stringify(parseSceneArtifactIntent(a))===JSON.stringify(b);
const sameMount=(a:SceneReviewMount,b:SceneReviewMount|undefined)=>
  !!b&&a.host===b.host&&a.appId===b.appId&&a.workspaceId===b.workspaceId&&a.generation===b.generation&&
  a.selection.occurrence===b.selection.occurrence&&a.selection.releaseVersion===b.selection.releaseVersion;
type Session=Readonly<{id:string;workspaceId:string;threadId:string}>;
type Options={
  store:ReturnType<typeof openSceneArtifactStore>;
  current():SceneReviewMount|undefined;
  authorizeSession(actorId:string,workspaceId:string,sessionId:string):Session|undefined|Promise<Session|undefined>;
};
type BoundScope=SceneArtifactScope & Readonly<{threadId:string}>;
type TrustedDispatch=Readonly<{mount:SceneReviewMount;scope:BoundScope;intent:SceneArtifactIntent}>;

export function createStage03ArtifactDomain(options:Options){
  const {store}=options;
  const contexts=new AsyncLocalStorage<TrustedDispatch>();
  const issued=new WeakSet<TrustedDispatch>();
  async function resolve(mount:SceneReviewMount,actorId:string,workspaceId:string,sessionId:string):Promise<BoundScope|undefined>{
    if(mount.workspaceId!==workspaceId||![actorId,workspaceId,sessionId].every(validSceneArtifactId))return;
    const session=await options.authorizeSession(actorId,workspaceId,sessionId);
    if(session?.workspaceId===workspaceId&&session.id===sessionId&&sameMount(mount,options.current()))
      return Object.freeze({actorId,workspaceId,sessionId,threadId:session.threadId});
  }
  async function current(scope:TrustedDispatch){
    const {actorId,workspaceId,sessionId,threadId}=scope.scope;
    return issued.has(scope)&&sameMount(scope.mount,options.current())&&
      (await resolve(scope.mount,actorId,workspaceId,sessionId))?.threadId===threadId&&issued.has(scope);
  }
  async function authorizeDispatch(input:{request:NativeActionRequest;context:unknown;selectionRevision:number;releaseVersion:string}){
    const scope=contexts.getStore();
    const action=scope&&SCENE_ARTIFACT_ACTIONS[scope.intent.action];
    if(!scope||!action||input.context!==scope||input.request.actionId!==action||input.request.generation!==scope.mount.generation||
      input.selectionRevision!==scope.mount.selection.occurrence||input.releaseVersion!==scope.mount.selection.releaseVersion||
      !sameIntent(input.request.input,scope.intent)||!await current(scope)||!sameMount(scope.mount,options.current()))return;
    return {actor:scope.scope.actorId,permissions:[action]};
  }
  const capabilities:readonly CapabilityDefinition<SceneArtifactIntent,SceneArtifactOutcome>[] = operations.map(op=>{
    const action=SCENE_ARTIFACT_ACTIONS[op];
    return {id:action+'.effect',revision:'1',effect:'write',input:requestContracts[op],output:resultContract,permissions:[action],
      async invoke(input,ctx){
        const scope=contexts.getStore();
        if(!scope||scope.intent.action!==op||!sameIntent(input,scope.intent)||!await current(scope)||!sameMount(scope.mount,options.current()))
          return denied;
        // Last current check and durable write contain no asynchronous gap.
        return scope.intent.action==='save-brief'?store.save(scope.scope,scope.intent,ctx.runId):
          store.observe(scope.scope,scope.intent.artifactId,scope.intent.enabled,scope.intent.requestId);
      }};
  });
  async function withScope<T>(actorId:string,workspaceId:string,sessionId:string,apply:(s:BoundScope)=>T):Promise<T|SceneArtifactRefusal>{
    const mount=options.current();
    if(!mount)return unavailable;
    const scope=await resolve(mount,actorId,workspaceId,sessionId);
    return scope&&sameMount(mount,options.current())?apply(scope):denied;
  }
  return Object.freeze({
    contracts:Object.freeze([...Object.values(requestContracts),resultContract]),capabilities,authorizeDispatch,
    read:(actorId:string,workspaceId:string,sessionId:string,id:string,at?:number)=>withScope(actorId,workspaceId,sessionId,s=>store.read(s,id,at)),
    findForRun:(actorId:string,workspaceId:string,sessionId:string,runId:string)=>withScope(actorId,workspaceId,sessionId,s=>store.findForRun(s,runId)),
    latest:(actorId:string,workspaceId:string,sessionId:string)=>withScope(actorId,workspaceId,sessionId,s=>store.latest(s)),
    changes:(actorId:string,workspaceId:string,sessionId:string,id:string,cursor:number)=>withScope(actorId,workspaceId,sessionId,s=>store.changes(s,id,cursor)),
    // Internal callback only: the runtime supplies completed turn and receipt provenance. Not an HTTP/browser operation.
    commitDraft:(draft:SceneArtifactDraft)=>withScope(draft.actorId,draft.workspaceId,draft.sessionId,s=>store.commitDraft({...draft,...s})),
    async dispatch(actorId:string,workspaceId:string,input:unknown):Promise<SceneArtifactOutcome>{
      const intent=parseSceneArtifactIntent(input);
      if(!intent)return invalid;
      const mount=options.current();
      if(!mount)return unavailable;
      const binding=await resolve(mount,actorId,workspaceId,intent.sessionId);
      if(!binding||!sameMount(mount,options.current()))return denied;
      const scope=Object.freeze({mount,scope:binding,intent});
      issued.add(scope);
      try{
        return await contexts.run(scope,async()=>{
          const actionId=SCENE_ARTIFACT_ACTIONS[intent.action];
          const response:NativeActionResult=await mount.host.dispatch({actionId,generation:mount.generation,input:intent},scope);
          if(!response.ok||response.receipt?.runStatus!=='completed'||response.receipt.actionId!==actionId||
             response.receipt.generation!==mount.generation||response.receipt.releaseVersion!==mount.selection.releaseVersion)return unavailable;
          return parseOutcome(response.value)??unavailable;
        });
      } finally {issued.delete(scope);}
    },
  });
}
