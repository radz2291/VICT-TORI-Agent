import type { ApplicationDataAdapter } from '@victframework/application';
import { defineContract } from '@victframework/sdk';
import type { ChatMetadataMutation } from '../workspace/store.ts';

export const CHAT_RESOURCE='tori.workspace.chat';
export const CHAT_PERMISSION='tori.chat.manage';
export const chatActions={rename:'tori.chat.rename',archive:'tori.chat.archive',restore:'tori.chat.restore'} as const;
const revision='1';
function contract<T>(id:string,parse:(row:Record<string,unknown>)=>T|undefined){
  return defineContract<T>({id,revision,expected:'exact owner chat mutation data',parse(value){
    const parsed=value!==null&&typeof value==='object'&&Object.getPrototypeOf(value)===Object.prototype
      ?parse(value as Record<string,unknown>):undefined;
    return parsed===undefined?{ok:false,issues:[{code:'invalid_type',path:'(root)',message:'Unexpected chat data.'}]}:{ok:true,value:parsed};
  }});
}
function validRevision(value:unknown):value is number{
  return typeof value==='number'&&Number.isSafeInteger(value)&&value>=0&&value<Number.MAX_SAFE_INTEGER;
}
const rename=contract('tori.chat.rename-input',row=>{
  if(Object.keys(row).length!==2||!validRevision(row.expectedRevision)||typeof row.title!=='string'||
     !row.title.trim()||row.title.length>120||/[\u0000-\u001f\u007f]/u.test(row.title))return;
  return {expectedRevision:row.expectedRevision,title:row.title};
});
const lifecycle=contract('tori.chat.lifecycle-input',row=>
  Object.keys(row).length===1&&validRevision(row.expectedRevision)?{expectedRevision:row.expectedRevision}:undefined);
const receipt=contract('tori.chat.receipt',row=>
  Object.keys(row).length===1&&row.accepted===true?{accepted:true}:undefined);
export const chatContracts=Object.freeze([rename,lifecycle,receipt]);
export const chatAuthoringContracts=[
  {id:rename.id,revision,presentationFields:{expectedRevision:'number',title:'string'}},
  {id:lifecycle.id,revision,presentationFields:{expectedRevision:'number'}},
  {id:receipt.id,revision,presentationFields:{accepted:'boolean'}},
] as const;

export function createChatManagementAdapter(options:{
  ownerActorId:string;
  canMutate(sessionId:string):boolean;
  mutate(input:ChatMetadataMutation):boolean;
}):ApplicationDataAdapter {
  const denied=()=>({ok:false as const,code:'TORI_CHAT_UNAVAILABLE',message:'Chat change was not accepted.'});
  return {
    id:'tori.workspace.chat-metadata',revision,
    async query(){return denied();},
    async mutate(request,context){
      if(context.actor!==options.ownerActorId||context.effect!=='write'||!context.permissions.includes(CHAT_PERMISSION)||
         request.resourceId!==CHAT_RESOURCE||!request.id||request.idempotencyKey!==undefined||
         !options.canMutate(request.id))return denied();
      const operation=request.op;
      try{
        const sessionId=request.id;
        if(operation==='rename'){
          const parsed=rename.parse(request.input);
          if(parsed.ok&&options.mutate({operation,sessionId,...parsed.value}))return {ok:true,row:{accepted:true}};
        }else if(operation==='archive'||operation==='restore'){
          const parsed=lifecycle.parse(request.input);
          if(parsed.ok&&options.mutate({operation,sessionId,...parsed.value}))return {ok:true,row:{accepted:true}};
        }
      }catch{/* Do not echo owner metadata or distinguish missing foreign IDs. */}
      return denied();
    },
  };
}