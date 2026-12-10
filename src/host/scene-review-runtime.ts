import { AsyncLocalStorage } from 'node:async_hooks';
import type { NativeActionRequest, NativeActionResult } from '@victframework/application';
import type { CapabilityDefinition } from '@victframework/runtime';
import type { Contract } from '@victframework/sdk';
import {
  SCENE_REVIEW_OPTIONS, type SceneReviewIntent, type SceneReviewOutcome,
  type SceneReviewScope, type SceneReviewErrorCode, type openSceneReviewStore,
} from '../workspace/scene-review-store.ts';

export const SCENE_REVIEW_ACTIONS = Object.freeze({
  start:'tori.scene-review.start', answer:'tori.scene-review.answer',
});
const operations = ['start','answer'] as const;
const actionPermission = (action: SceneReviewIntent['action']) => SCENE_REVIEW_ACTIONS[action];
const capabilityId = (action: SceneReviewIntent['action']) => SCENE_REVIEW_ACTIONS[action]+'.effect';
const requestContractId = (action: SceneReviewIntent['action']) => SCENE_REVIEW_ACTIONS[action]+'.input';
const resultContractId = 'tori.scene-review.result';

type MaybePromise<T> = T | Promise<T>;
export type SceneReviewMount = Readonly<{
  workspaceId:string; appId:string; generation:string;
  selection:Readonly<{releaseVersion:string;occurrence:number}>;
  host:Readonly<{dispatch(request:NativeActionRequest,context:unknown):Promise<NativeActionResult>}>;
}>;
type Session = Readonly<{id:string;workspaceId:string;threadId:string}>;
type TrustedScope = Readonly<{mount:SceneReviewMount;binding:SceneReviewScope;intent:SceneReviewIntent}>;
type Options = {
  store:ReturnType<typeof openSceneReviewStore>;
  current(): SceneReviewMount | undefined;
  authorizeSession(actorId:string,workspaceId:string,sessionId:string):MaybePromise<Session | undefined>;
};
const errors = new Set<SceneReviewErrorCode>(['INVALID_INPUT','DENIED','UNAVAILABLE','BUSY','STALE_QUESTION','EXPIRED','QUESTION_CLOSED','NOT_FOUND','REQUEST_CONFLICT']);
const unavailable = {ok:false,code:'UNAVAILABLE'} as const;
const denied = {ok:false,code:'DENIED'} as const;
// Bounded opaque correlation metadata only; accepted note content is never truncated.
const validId = (value:unknown): value is string => typeof value==='string' && /^[A-Za-z0-9._:-]{1,128}$/.test(value);
const object = (value:unknown):Record<string,unknown> | undefined =>
  value!==null&&typeof value==='object'&&!Array.isArray(value)?value as Record<string,unknown>:undefined;

export function parseSceneReviewIntent(value:unknown):SceneReviewIntent | undefined {
  const r=object(value);
  if(!r||!validId(r.requestId)||!validId(r.sessionId))return;
  if(r.action==='start'&&Object.keys(r).length===4&&typeof r.note==='string'&&r.note.trim())
    return {action:r.action, requestId:r.requestId,sessionId:r.sessionId,note:r.note};
  if(r.action==='answer'&&Object.keys(r).length===6&&validId(r.questionId)
    &&typeof r.questionRevision==='number'&&Number.isSafeInteger(r.questionRevision)&&r.questionRevision>0) {
    const option=SCENE_REVIEW_OPTIONS.find(o=>o.id===r.optionId);
    if(option)return {action:r.action,requestId:r.requestId,sessionId:r.sessionId,
      questionId:r.questionId,questionRevision:r.questionRevision,optionId:option.id};
  }
}
function parseOutcome(value:unknown):SceneReviewOutcome | undefined{
  const r=object(value);
  if(r?.ok===true&&Object.keys(r).length===4&&validId(r.runId)&&validId(r.nativeRunId)&&typeof r.replay==='boolean')
    return {ok:true,runId:r.runId,nativeRunId:r.nativeRunId,replay:r.replay};
  if(r?.ok===false&&Object.keys(r).length===2&&typeof r.code==='string'&&errors.has(r.code as SceneReviewErrorCode))
    return {ok:false,code:r.code as SceneReviewErrorCode};
}
function contract<T>(id:string,expected:string,decode:(value:unknown)=>T|undefined):Contract<T>{
  return {id,revision:'1',expected,parse(value:unknown){
    const parsed=decode(value);
    return parsed===undefined?{ok:false,issues:[{code:'TYPE',path:'$',message:`Expected ${expected}.`}]}:
      {ok:true,value:parsed,issues:[]};
  }};
}
const makeRequestContract = (action:SceneReviewIntent['action']) => contract(requestContractId(action),
  `a valid Scene Review ${action} request`,value=>{
    const r=parseSceneReviewIntent(value);
    return r?.action===action?r:undefined;
  });
const resultContract=contract(resultContractId,'a Scene Review outcome',parseOutcome);
const requestContracts={start:makeRequestContract('start'),answer:makeRequestContract('answer')};

function sameMount(a:SceneReviewMount,b:SceneReviewMount | undefined){
  return !!b&&a.host===b.host&&a.appId===b.appId&&a.workspaceId===b.workspaceId&&a.generation===b.generation
    &&a.selection.occurrence===b.selection.occurrence&&a.selection.releaseVersion===b.selection.releaseVersion;
}

export function createSceneReviewRuntime(options:Options){
  const contexts=new AsyncLocalStorage<TrustedScope>();
  const scopes=new WeakSet<TrustedScope>();
  async function sameSession(scope:SceneReviewScope):Promise<boolean>{
    const session=await options.authorizeSession(scope.actorId,scope.workspaceId,scope.sessionId);
    return !!session&&session.workspaceId===scope.workspaceId&&session.id===scope.sessionId&&session.threadId===scope.threadId;
  }
  async function currentScope(actorId:string,workspaceId:string,sessionId:string,mount:SceneReviewMount){
    if(mount.workspaceId!==workspaceId)return;
    const session=await options.authorizeSession(actorId,workspaceId,sessionId);
    if(!session||session.workspaceId!==workspaceId||session.id!==sessionId||!sameMount(mount,options.current()))return;
    return Object.freeze({actorId,workspaceId,sessionId,threadId:session.threadId,
      applicationId:mount.appId,releaseVersion:mount.selection.releaseVersion,occurrence:mount.selection.occurrence});
  }
  async function current(scope:TrustedScope){
    return scopes.has(scope)&&sameMount(scope.mount,options.current())&&await sameSession(scope.binding);
  }
  async function authorizeDispatch(input:{
    request:NativeActionRequest;context:unknown;selectionRevision:number;releaseVersion:string;
  }){
    const scope=contexts.getStore();
    const action=scope?.intent.action;
    if(!scope||!action||input.context!==scope||input.request.actionId!==SCENE_REVIEW_ACTIONS[action]
      ||input.request.generation!==scope.mount.generation||input.selectionRevision!==scope.binding.occurrence
      ||input.releaseVersion!==scope.binding.releaseVersion
      ||!sameIntent(input.request.input,scope.intent)||!await current(scope)||!sameMount(scope.mount,options.current()))return;
    return {actor:scope.binding.actorId,permissions:[actionPermission(action)]};
  }
  function sameIntent(value:unknown,expected:SceneReviewIntent){
    return JSON.stringify(parseSceneReviewIntent(value))===JSON.stringify(expected);
  }
  const capabilities:readonly CapabilityDefinition<SceneReviewIntent,SceneReviewOutcome>[] = operations.map(action=>({
    id:capabilityId(action), revision:'1', effect:'write',
    input:requestContracts[action], output:resultContract, permissions:[actionPermission(action)],
    invoke:async(input,ctx)=>{
      const scope=contexts.getStore();
      if(!scope||scope.intent.action!==action||!sameIntent(input,scope.intent)
        ||!await current(scope)||!sameMount(scope.mount,options.current()))return denied;
      // No await between final release check and the domain transaction.
      return options.store.commit(scope.binding, scope.intent, ctx.runId);
    },
  }));
  return Object.freeze({
    capabilities, contracts:Object.freeze([requestContracts.start,requestContracts.answer,resultContract]),
    authorizeDispatch,
    async read(actorId:string,workspaceId:string,sessionId:string){
      const mount=options.current();
      if(!mount||!validId(sessionId))return;
      const scope=await currentScope(actorId,workspaceId,sessionId,mount);
      if(scope&&sameMount(mount,options.current()))return options.store.read(scope);
    },
    async dispatch(actorId:string,workspaceId:string,input:unknown):Promise<SceneReviewOutcome>{
      const intent=parseSceneReviewIntent(input);
      if(!intent)return {ok:false,code:'INVALID_INPUT'};
      const mount=options.current();
      if(!mount)return unavailable;
      const binding=await currentScope(actorId,workspaceId,intent.sessionId,mount);
      if(!binding||!sameMount(mount,options.current()))return denied;
      const prior=options.store.replay(binding,intent);
      if(prior)return prior;
      const scope=Object.freeze({mount,binding,intent});
      scopes.add(scope);
      try {
        return await contexts.run(scope,async()=>{
          const actionId=SCENE_REVIEW_ACTIONS[intent.action];
          const result=await mount.host.dispatch({actionId,generation:mount.generation,input:intent},scope);
          if(!result.ok||result.receipt?.runStatus!=='completed'||result.receipt.actionId!==actionId
            ||result.receipt.generation!==mount.generation||result.receipt.releaseVersion!==binding.releaseVersion)return unavailable;
          const outcome=parseOutcome(result.value);
          if(!outcome)return unavailable;
          if(!outcome.ok)return outcome;
          const recorded=options.store.replay(binding,intent);
          if(!recorded?.ok||recorded.runId!==outcome.runId||recorded.nativeRunId!==outcome.nativeRunId||
            (!outcome.replay&&result.receipt.runId!==outcome.nativeRunId))return unavailable;
          return outcome;
        });
      } finally {scopes.delete(scope);}
    },
  });
}
