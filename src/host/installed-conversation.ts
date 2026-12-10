import type { NativeAgentActionRegistration, NativeActor, createNativeApplicationHost } from '@victframework/application';
import { defineContract } from '@victframework/sdk';
import {draftAction,draftDocument,draftPermission,parseDraftResult,parseDraftSave} from './native-draft-save.ts';
import type { UiLocalStateDecl } from '@victframework/ui';
import { CHAT_PERMISSION,chatActions } from './chat-management.ts';
import { VERSION_PERMISSION,versionActions,type createInlineVersionAdapter } from './inline-version-actions.ts';
import type { ChatMetadataMutation } from '../workspace/store.ts';
import type { NativeConversationRequest } from '../browser/port.ts';
import type { InstalledConversationBinding } from './workspace-projection.ts';

const send = 'tori.conversation.send';
const stop = 'tori.conversation.stop';
const documentKey = 'tori.conversation@1';
const revision = '1';

function object(value:unknown):Record<string,unknown>|undefined {
  return value && typeof value==='object' && Object.getPrototypeOf(value)===Object.prototype ?
    value as Record<string,unknown>:undefined;
}

function exactContract<T>(id:string,expected:string,parse:(value:Record<string,unknown>)=>T|undefined){
  return defineContract<T>({id,revision,expected,parse(value){
    const record=object(value);
    const valid=record&&parse(record);
    if(valid!==undefined)return {ok:true,value:valid};
    return {ok:false,issues:[{code:'invalid_type',path:'(root)',message:'Unexpected conversation action data.'}]};
  }});
}

const sendInput=exactContract('tori.conversation.send-input','one nonblank text field',value=>
  Object.keys(value).length===1&&typeof value.text==='string'&&value.text.trim()?{text:value.text}:undefined);
const stopInput=exactContract('tori.conversation.stop-input','empty object',value=>
  Object.keys(value).length===0?{}:undefined);
const actionReceipt=exactContract('tori.conversation.action-receipt','acknowledged action',value=>
  Object.keys(value).length===1&&value.accepted===true?{accepted:true as const}:undefined);
const ref=({id,revision}:{id:string;revision:string})=>({id,revision});
const capabilityId=(action:typeof send|typeof stop)=>action+'-turn';

/** Shared by the Foundry authoring check and the exact installed runtime mount. */
export const conversationContracts = Object.freeze([sendInput,stopInput,actionReceipt]);
export const conversationCompilerCatalog = Object.freeze({
  contracts:[
    {...ref(sendInput),presentationFields:{text:'string'}},
    {...ref(stopInput),presentationFields:{}},
    {...ref(actionReceipt),presentationFields:{accepted:'boolean'}},
  ],
  capabilities:[send,stop].map(id=>({id:capabilityId(id),revision})),
});

type DispatchContext =
  | {readonly marker:symbol;readonly request:NativeConversationRequest;readonly admit:()=>Promise<string>}
  | {readonly marker:symbol;readonly canDispatch:()=>boolean}
  | {readonly marker:symbol;readonly chat:true}
  | {readonly marker:symbol;readonly inline:true};
type AppHost=ReturnType<typeof createNativeApplicationHost<DispatchContext>>;
type LocalState=Readonly<Record<string,UiLocalStateDecl>>;

/** Create one binding per actual authenticated local workspace runtime. */
export function prepareInstalledConversation(options:{
  readActor:()=>NativeActor|undefined|Promise<NativeActor|undefined>;
  localState:LocalState;
  draftState?:LocalState;
  inline?:ReturnType<typeof createInlineVersionAdapter>;
}){
  const marker=Symbol('tori-native-conversation');
  const authorize=async(context:DispatchContext)=>{
    if(context.marker!==marker)return;
    const actor=await options.readActor();
    if('request' in context)return actor;
    if('inline' in context)return options.inline&&actor?{actor:actor.actor,permissions:actor.permissions.filter(permission=>permission===VERSION_PERMISSION)}:undefined;
    if('chat' in context)return actor?{actor:actor.actor,permissions:actor.permissions.filter(permission=>permission===CHAT_PERMISSION)}:undefined;
    if(!options.draftState||!actor||!context.canDispatch())return;
    return {actor:actor.actor,permissions:[draftPermission]};
  };
  const registrations: readonly NativeAgentActionRegistration<DispatchContext>[] = [
    {actionId:send,capabilityId:capabilityId(send),capabilityRevision:revision,
      input:ref(sendInput),output:ref(actionReceipt),operation:'send',
      async start(input,authority,context){
        if(!('request' in context))throw new Error('TORI_NATIVE_SEND_DENIED');
        const request=context.request;
        const body=object(input);
        const actor=await authorize(context);
        if(actor?.actor!==authority.actorId||!actor.permissions.includes('agent.turn.start')||
          request.actionId!==send||body?.text!==request.text)throw new Error('TORI_NATIVE_SEND_DENIED');
        return {turnId:await context.admit(),value:{accepted:true}};
      }},
    {actionId:stop,capabilityId:capabilityId(stop),capabilityRevision:revision,
      input:ref(stopInput),output:ref(actionReceipt),operation:'stop',
      async cancel(_input,authority,context){
        if (!('request' in context))throw new Error('TORI_NATIVE_STOP_DENIED');
        const actor=await authorize(context);
        if(!('request' in context)||actor?.actor!==authority.actorId||!actor.permissions.includes('agent.turn.cancel')||context.request.actionId!==stop)
          throw new Error('TORI_NATIVE_STOP_DENIED');
        const turnId=await context.admit();
        if(turnId!==context.request.runId)throw new Error('TORI_NATIVE_STOP_MISMATCH');
        return {turnId,value:{accepted:true}};
      }},
  ];
  function bind(host:AppHost):InstalledConversationBinding {
    function current(){
      const selected=host.current();
      const plan=selected?.plan.documentPlans?.[documentKey];
      if(!selected||!plan||plan.documentId!=='tori.conversation'||plan.revision!==revision||
        !plan.sourceDigest||plan.diagnostics.some(({severity})=>severity==='error'))return;
      const release={applicationVersion:selected.plan.applicationVersion,
        selectionOccurrence:selected.generation,conversationSourceDigest:plan.sourceDigest};
      return {release,plan,localState:options.localState};
    }
    const inline=options.inline;
    return {current,...(inline?{async dispatchInline(command,perform){
      const selected=host.current(),doc=current();
      if(!selected||!doc||command.release.selectionOccurrence!==selected.generation||
        command.release.applicationVersion!==doc.release.applicationVersion||
        command.release.conversationSourceDigest!==doc.release.conversationSourceDigest)return false;
      const actionId=versionActions[command.operation];
      if(!actionId)return false;
      const result=await inline.withDispatch(command,perform,input=>host.dispatch({
        generation:selected.generation,actionId,recordId:command.sessionId,input,
      },{marker,inline:true}));
      return result.ok&&result.receipt?.generation===selected.generation&&result.receipt.releaseVersion===selected.releaseVersion&&
        result.receipt.actionId===actionId&&result.receipt.effect==='acknowledged';
    }}:{}),async manageChat(command:ChatMetadataMutation){
      const active=host.current();
      if(!active||!current())return false;
      const actionId=chatActions[command.operation];
      if(!actionId)return false;
      const input={expectedRevision:command.expectedRevision,...(command.operation==='rename'?{title:command.title}:{})};
      const result=await host.dispatch({generation:active.generation,actionId,recordId:command.sessionId,input},{marker,chat:true});
      return result.ok&&result.receipt?.generation===active.generation&&result.receipt.releaseVersion===active.releaseVersion&&
        result.receipt.actionId===actionId&&result.receipt.effect==='acknowledged';
    },async dispatch(request,admit){
      const document=current();
      const selected=host.current();
      if(!document||!selected||selected.generation!==document.release.selectionOccurrence||
        document.release.applicationVersion!==request.release.applicationVersion||
        document.release.selectionOccurrence!==request.release.selectionOccurrence||
        document.release.conversationSourceDigest!==request.release.conversationSourceDigest)return false;
      const result=await host.dispatch({generation:selected.generation,actionId:request.actionId,
        input:request.actionId===send?{text:request.text}:{}},{marker,request,admit});
      return result.ok&&result.receipt?.generation===selected.generation&&result.receipt.releaseVersion===selected.releaseVersion&&
        result.receipt.actionId===request.actionId&&result.receipt.effect==='acknowledged'&&
        result.receipt.agentTurnOperation===(request.actionId===send?'send':'stop')&&
        !!result.receipt.agentTurnId&&(request.actionId===send||result.receipt.agentTurnId===request.runId);
    }};
  }
  function bindDraft(host:AppHost){
    const localState=options.draftState;
    if(!localState)return;
    function current(){
      const selection=host.current();
      const plan=selection?.plan.documentPlans?.[draftDocument];
      if(!selection||!plan||!plan.sourceDigest||plan.diagnostics.some(issue=>issue.severity==='error'))return;
      return {generation:selection.generation,plan,localState};
    }
    return {current,async save(generation:string,input:unknown,canDispatch:()=>boolean){
      const selection=host.current(),doc=current();
      if(!selection||!doc||!canDispatch()||doc.generation!==generation)return {state:'conflict' as const};
      const parsed=parseDraftSave(input);
      if(!parsed.ok)return {state:'invalid' as const};
      const result=await host.dispatch({generation,actionId:draftAction,input:parsed.value},{marker,canDispatch});
      if(!result.ok)return {state:'conflict' as const};
      const receipt=result.receipt;
      const meta=parseDraftResult(result.value);
      if(!receipt||receipt.generation!==selection.generation||receipt.releaseVersion!==selection.releaseVersion||
         receipt.actionId!==draftAction||receipt.effect!=='acknowledged'||!meta.ok)return {state:'unavailable' as const};
      return {state:'saved' as const,metadata:meta.value,receipt};
    }};
  }
  return {authorize,registrations,bind,bindDraft};
}
