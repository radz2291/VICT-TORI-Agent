import {OFFLINE_MODEL_ID,OFFLINE_MODEL_PROVIDER} from '@victframework/mastra';
import {AsyncLocalStorage} from 'node:async_hooks';
import type {Contract} from '@victframework/sdk';
import type {CapabilityDefinition} from '@victframework/runtime';
import type {NativeActionResult} from '@victframework/application';
import type {WorkspaceExtensionHost,ExtensionActivation,ExtensionEffectAuthorization} from '../../../src/extensions/ui-contract.ts';
import {parseChatExtensionAnswer,type RegisteredChatCard} from '../../../src/host/chat-extension-cards.ts';
import type {NativeWorkspaceChatTool} from '../../../src/host/native-fixture.ts';

const offer='tori.scene-review.card.offer', answer='tori.scene-review.card.answer';
const document={id:'tori.scene-review.card',revision:'1',module:'declaration/scene-review-card.yaml'};
const choice=Object.freeze({prompt:'Which direction should this scene take?',options:Object.freeze([
  Object.freeze({id:'keep',label:'Keep the framing'}),Object.freeze({id:'wide',label:'Widen the composition'}),
])});
const registration:RegisteredChatCard=Object.freeze({extensionId:'tori.scene-review',contributionId:document.id,revision:'1',
  documentId:document.id,documentRevision:document.revision,offerActionId:offer,answerActionId:answer,
  parseOffer(value){
    if(value===null||typeof value!=='object'||Array.isArray(value))return;
    const v=value as Record<string,unknown>;
    if(Object.keys(v).length!==2||v.prompt!==choice.prompt||!Array.isArray(v.options)||v.options.length!==choice.options.length)return;
    return v.options.every((option,index)=>option!==null&&typeof option==='object'&&!Array.isArray(option)&&
      Object.keys(option).length===2&&option.id===choice.options[index]!.id&&option.label===choice.options[index]!.label)?choice:undefined;
  },
});
function contract<T>(id:string,expected:string,parse:(input:unknown)=>T|undefined):Contract<T>{return {id,revision:'1',expected,
  parse(input){const value=parse(input);return value===undefined?{ok:false,issues:[{code:'TYPE',path:'$',message:'Invalid Scene Review card value.'}]}:{ok:true,value,issues:[]};}};}
const record=(v:unknown)=>v&&typeof v==='object'&&!Array.isArray(v)?v as Record<string,unknown>:undefined;
const offerInput={...contract(offer+'.input','A scene note',v=>{const r=record(v);return r&&Object.keys(r).length===1&&
  typeof r.note==='string'&&r.note.trim()?{note:r.note}:undefined;}),
  descriptiveJsonSchema:{type:'object',properties:{note:{type:'string'}},required:['note'],additionalProperties:false} as const};
const offerOutput=contract(offer+'.result','The configured choice',registration.parseOffer);
const answerInput=contract(answer+'.input','A scoped card choice',parseChatExtensionAnswer);
const answerOutput=contract(answer+'.result','An owner answer receipt',v=>{const r=record(v);return r&&Object.keys(r).length===1&&
  typeof r.accepted==='boolean'?{accepted:r.accepted}:undefined;});
const unavailable={ok:false,code:'TORI_EXTENSION_CARD_UNAVAILABLE',message:'Card action unavailable.'} as const;
const epoch=(a:ExtensionActivation)=>JSON.stringify([a.releaseVersion,a.selectionOccurrence,a.epoch]);
type Subject=Parameters<NativeWorkspaceChatTool['invoke']>[0];
type Scope={subject:Subject;activation:ExtensionActivation;note:string};
export type SceneCardRoute=Parameters<NativeWorkspaceChatTool['modelRouteSupported']>[0];
export function openSceneCard(host:WorkspaceExtensionHost,beforeOfferResult?:(signal:AbortSignal|undefined)=>Promise<void>,
  routes:readonly SceneCardRoute[]=[{routeId:'stage02-generated-preview',providerId:OFFLINE_MODEL_PROVIDER,modelId:OFFLINE_MODEL_ID}]){
  const ctx=new AsyncLocalStorage<Scope>(),issued=new WeakSet<Scope>();
  const capture=()=>host.lifecycle.capture(host.extensionId);
  async function allowed(s:Scope){
    if(!issued.has(s)||s.subject.signal?.aborted||s.subject.stillToolCurrent?.()===false||!await host.lifecycle.authorizes(s.activation))return false;
    const session=await host.authorizeSession(s.subject.actorId,s.subject.workspaceId,s.subject.sessionId);
    return !!session&&session.threadId===s.subject.threadId&&issued.has(s)&&!s.subject.signal?.aborted&&host.lifecycle.isCurrent(s.activation)&&s.subject.stillToolCurrent?.()!==false;
  }
  const tool:NativeWorkspaceChatTool={
    actionId:offer,description:'Offer a Scene Review direction choice in this conversation. Supply the scene note. Only a successful offer creates UI. If offered is true, direct the owner to the displayed card. If mentioning choices, use only the exact returned option labels. Do not invent choices or ask for a typed answer to the card.',
    input:offerInput,
    modelRouteSupported:route=>routes.some(allowed=>route.routeId===allowed.routeId&&
      route.providerId===allowed.providerId&&route.modelId===allowed.modelId),
    admissionEpoch(){const a=capture();return a&&epoch(a);},
    async eligible(s){const a=capture();return !!a&&s.actorId===host.ownerActorId&&s.workspaceId===host.workspaceId&&(s.profileId==='tori'||(s.profileId==='tori.reviewer'&&s.stillToolCurrent?.()===true))&&s.stillToolCurrent?.()!==false&&
      s.releaseVersion===a.releaseVersion&&s.selectionRevision===a.selectionOccurrence&&await host.lifecycle.authorizes(a);},
    async invoke(subject,value):Promise<NativeActionResult>{
      const parsed=offerInput.parse(value),a=capture(),m=host.current();
      if(!parsed.ok||!a||!m||subject.epoch!==epoch(a)||!await this.eligible(subject))return unavailable;
      const scope={subject,activation:a,note:parsed.value.note};
      issued.add(scope);
      try{
        const result=await ctx.run(scope,async()=>await allowed(scope)?m.host.dispatch({actionId:offer,generation:m.generation,input:parsed.value},scope):unavailable);
        if(result.ok)await beforeOfferResult?.(subject.signal);
        return result;
      }
      finally{issued.delete(scope);}
    },
    async acceptResult(subject,result){
      const a=capture();
      const offered=!!(a&&subject.epoch===epoch(a)&&result.ok&&result.receipt?.runId&&await host.recordChatOffer({
        registration,activation:a,actorId:subject.actorId,workspaceId:subject.workspaceId,sessionId:subject.sessionId,threadId:subject.threadId,
        turnId:subject.turnId,nativeRunId:result.receipt.runId,value:result.value,signal:subject.signal,stillToolCurrent:subject.stillToolCurrent,
      }));
      return offered ? {offered:true,options:choice.options.map(option=>option.label)} : {offered:false};
    },
  };
  const capabilities:readonly CapabilityDefinition<any,any>[]=[
    {id:offer+'.effect',revision:'1',effect:'read',permissions:[offer],input:offerInput,output:offerOutput,
      async invoke(input){const scope=ctx.getStore();if(!scope||scope.note!==input.note||!await allowed(scope))throw Error('Card offer unavailable.');
        return choice;}},
    {id:answer+'.effect',revision:'1',effect:'write',permissions:[answer],input:answerInput,output:answerOutput,
      invoke:(input,native)=>host.commitChatAnswer(input,native.runId)},
  ];
  return {document,registration,tool,capabilities,
    contracts:[offerInput,offerOutput,answerInput,answerOutput],
    compilerContracts:[{id:offerInput.id,revision:'1'},{id:offerOutput.id,revision:'1'},
      {id:answerInput.id,revision:'1',presentationFields:{optionId:'string'}},{id:answerOutput.id,revision:'1'}],
    async authorizeDispatch(args:ExtensionEffectAuthorization){
      if(args.request.actionId===answer)return host.authorizeChatAnswer(args);
      if(args.request.actionId!==offer)return;
      const scope=ctx.getStore(),m=host.current(),value=offerInput.parse(args.request.input);
      if(!scope||scope!==args.context||!m||m.generation!==args.request.generation||
        args.releaseVersion!==scope.activation.releaseVersion||args.selectionRevision!==scope.activation.selectionOccurrence||
        !value.ok||value.value.note!==scope.note||!await allowed(scope))return;
      return {actor:scope.subject.actorId,permissions:[offer]};
    }};
}
