import type { NativeAgentActionRegistration, NativeActor, createNativeApplicationHost } from '@victframework/application';
import { defineContract } from '@victframework/sdk';
import type { UiLocalStateDecl } from '@victframework/ui';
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

interface DispatchContext {
  readonly marker:symbol;
  readonly request:NativeConversationRequest;
  readonly admit:()=>Promise<string>;
}
type AppHost=ReturnType<typeof createNativeApplicationHost<DispatchContext>>;
type LocalState=Readonly<Record<string,UiLocalStateDecl>>;

/** Create one binding per actual authenticated local workspace runtime. */
export function prepareInstalledConversation(options:{
  readActor:()=>NativeActor|undefined|Promise<NativeActor|undefined>;
  localState:LocalState;
}){
  const marker=Symbol('tori-native-conversation');
  const authorize=(context:DispatchContext)=>context.marker===marker?options.readActor():undefined;
  const registrations: readonly NativeAgentActionRegistration<DispatchContext>[] = [
    {actionId:send,capabilityId:capabilityId(send),capabilityRevision:revision,
      input:ref(sendInput),output:ref(actionReceipt),operation:'send',
      async start(input,authority,context){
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
        const actor=await authorize(context);
        if(actor?.actor!==authority.actorId||!actor.permissions.includes('agent.turn.cancel')||context.request.actionId!==stop)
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
    return {current,async dispatch(request,admit){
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
  return {authorize,registrations,bind};
}
