import { randomUUID } from 'node:crypto';
import type { ApplicationDataAdapter } from '@victframework/application';
import { defineContract } from '@victframework/sdk';
import type { InlineVersionCommand } from '../browser/inline-version-port.ts';

export const VERSION_RESOURCE='tori.conversation.versions';
export const VERSION_PERMISSION='tori.conversation.version.manage';
export const versionActions={save:'tori.conversation.version.save',
  previous:'tori.conversation.version.previous',next:'tori.conversation.version.next'} as const;
const revision='1';
const uuid=(value:unknown):value is string=>typeof value==='string'&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value);
const isId=(value:unknown):value is string=>typeof value==='string'&&/^[a-zA-Z0-9._:-]{1,128}$/.test(value);
function contract<T>(suffix:string,parse:(input:Record<string,unknown>)=>T|undefined){
  return defineContract<T>({id:'tori.conversation.version-'+suffix,revision,expected:'exact inline message version operation',parse(value){
    const result=value!==null&&typeof value==='object'&&Object.getPrototypeOf(value)===Object.prototype
      ?parse(value as Record<string,unknown>):undefined;
    return result===undefined?{ok:false,issues:[{code:'invalid_type',path:'(root)',message:'Unexpected version action data.'}]}:{ok:true,value:result};
  }});
}
function common(row:Record<string,unknown>){
  if(isId(row.messageId)&&uuid(row.dispatchId)&&typeof row.projectionRevision==='number'&&
    Number.isSafeInteger(row.projectionRevision)&&row.projectionRevision>=0)
    return {messageId:row.messageId,projectionRevision:row.projectionRevision,dispatchId:row.dispatchId};
}
const moveInput=contract('move-input',row=>Object.keys(row).length===3?common(row):undefined);
const saveInput=contract('save-input',row=>{
  const shared=common(row);
  if(Object.keys(row).length===5&&shared&&uuid(row.requestId)&&typeof row.text==='string'&&row.text.trim())
    return {...shared,requestId:row.requestId,text:row.text};
});
const receipt=contract('receipt',row=>Object.keys(row).length===1&&row.accepted===true?{accepted:true}:undefined);
export const versionContracts=Object.freeze([moveInput,saveInput,receipt]);
const fields={messageId:'string',projectionRevision:'number',dispatchId:'string'} as const;
export const versionAuthoringContracts=[
  {id:moveInput.id,revision,presentationFields:fields},
  {id:saveInput.id,revision,presentationFields:{...fields,requestId:'string',text:'string'}},
  {id:receipt.id,revision,presentationFields:{accepted:'boolean'}},
] as const;

/** One-shot in-process bridge for the selected VICT host, not a per-browser
 * callback registry. The nonce can only be attached by the trusted binder. */
export function createInlineVersionAdapter(ownerActorId:string){

  const active=new Map<string,{command:InlineVersionCommand;serialized:string;perform:()=>Promise<void>}>();
  const denied=()=>({ok:false as const,code:'TORI_VERSION_ACTION_DENIED',message:'Version change not accepted.'});
  const adapter:ApplicationDataAdapter={
    id:'tori.workspace.inline-version-runtime',revision,
    async query(){return denied();},
    async mutate(request,authority){
      if(authority.actor!==ownerActorId||authority.effect!=='write'||!authority.permissions.includes(VERSION_PERMISSION)||
        request.resourceId!==VERSION_RESOURCE||!request.id||request.idempotencyKey!==undefined)return denied();
      const op=request.op;
      if(op!=='save'&&op!=='previous'&&op!=='next')return denied();
      const parsed=(op==='save'?saveInput:moveInput).parse(request.input);
      if(!parsed.ok)return denied();
      const entry=active.get(parsed.value.dispatchId);
      if(!entry||entry.command.sessionId!==request.id||entry.command.operation!==op||entry.serialized!==JSON.stringify(parsed.value))return denied();
      active.delete(parsed.value.dispatchId);
      try{await entry.perform();}catch{return denied();}
      return {ok:true,row:{accepted:true}};
    },
  };
  async function withDispatch<T>(command:InlineVersionCommand,perform:()=>Promise<void>,dispatch:(input:Record<string,unknown>)=>Promise<T>){
    const dispatchId=randomUUID();
    const input={messageId:command.messageId,projectionRevision:command.projectionRevision,dispatchId,
      ...(command.operation==='save'?{requestId:command.requestId,text:command.text}:{})};
    active.set(dispatchId,{command,serialized:JSON.stringify(input),perform});
    try{return await dispatch(input);}finally{active.delete(dispatchId);}
  }
  return {adapter,withDispatch};
}
