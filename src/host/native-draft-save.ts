import type {ApplicationDataAdapter} from '@victframework/application';
import {defineContract} from '@victframework/sdk';

export const draftAction='tori.agent-draft.save';
export const draftResource='tori.agent-draft';
export const draftOperation='save-draft';
export const draftPermission='agent.instructions.draft.write';
export const draftDocument='tori.agent-draft@1';

type DraftInput={agentId:string;revision:number;instructions:string};
type DraftResult={revision:number;canApply?:true;appliedInstructionsRevision?:number;draftApplied?:boolean};
const issue={ok:false as const,issues:[{code:'invalid_type' as const,path:'(root)',message:'Unexpected draft action data.'}]};
function record(value:unknown){
  return value&&typeof value==='object'&&Object.getPrototypeOf(value)===Object.prototype
    ? value as Record<string,unknown>:undefined;
}
const revision=(value:unknown):value is number=>typeof value==='number'&&Number.isSafeInteger(value)&&value>=0;
const input=defineContract<DraftInput>({id:'tori.agent-draft.save-input',revision:'1',expected:'Agent draft and revision',
  parse(value){
    const x=record(value);
    if(!x||Object.keys(x).length!==3||typeof x.agentId!=='string'||!/^[A-Za-z0-9._:-]{1,128}$/u.test(x.agentId)||
      !revision(x.revision)||typeof x.instructions!=='string'||x.instructions.length>32768||x.instructions.includes('\0'))return issue;
    return {ok:true,value:{agentId:x.agentId,revision:x.revision,instructions:x.instructions}};
  },
});
const output=defineContract<DraftResult>({id:'tori.agent-draft.save-result',revision:'1',expected:'Safe draft revision metadata',
  parse(value){
    const x=record(value);
    if(!x||Object.keys(x).some(key=>!['revision','canApply','appliedInstructionsRevision','draftApplied'].includes(key))||
      !revision(x.revision)||(x.canApply!==undefined&&x.canApply!==true)||
      (x.appliedInstructionsRevision!==undefined&&(!revision(x.appliedInstructionsRevision)||x.canApply!==true))||
      (x.draftApplied!==undefined&&typeof x.draftApplied!=='boolean'))return issue;
    return {ok:true,value:x as DraftResult};
  },
});
export const nativeDraftContracts=[input,output];
export const nativeDraftCompilerContracts=[
  {id:input.id,revision:input.revision,presentationFields:{agentId:'string',revision:'number',instructions:'string'}},
  {id:output.id,revision:output.revision,presentationFields:{revision:'number'}},
] as const;
export const parseDraftSave=input.parse;
export const parseDraftResult=output.parse;

/** Only target of the selected VICT draft write. No read, workflow journal, or app data copying. */
export function makeNativeDraftAdapter(options:{
  ownerActorId:string;
  write(input:DraftInput):Promise<DraftResult>;
}):ApplicationDataAdapter{
  const refuse=()=>({ok:false as const,code:'TORI_DRAFT_REFUSED',message:'Draft operation refused.'});
  return Object.freeze({
    id:'tori.native-draft-domain',revision:'1',
    async query(){return refuse();},
    async mutate(request,authority){
      if(authority.actor!==options.ownerActorId||authority.effect!=='write'||!authority.permissions.includes(draftPermission)||
         request.resourceId!==draftResource||request.op!==draftOperation||request.id!==undefined||request.idempotencyKey!==undefined)return refuse();
      const parsed=input.parse(request.input);
      if(!parsed.ok)return refuse();
      try{
        const saved=output.parse(await options.write(parsed.value));
        return saved.ok?{ok:true as const,row:saved.value}:refuse();
      }catch{return refuse();}
    },
  } satisfies ApplicationDataAdapter);
}
