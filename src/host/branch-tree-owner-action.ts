import { defineContract } from '@victframework/sdk';
import type { AuthenticatedActorContext } from '@victframework/runtime';
import type { NativeOwnerCommandRegistration } from '@victframework/application';

export const TREE_DELETE_RESOURCE='tori.workspace.archived-conversation';
export const TREE_DELETE_ACTION='conversation.delete';

export type ArchivedTreeSelection=Readonly<{workspaceId:string;chatId:string;archiveRevision:number}>;
type TreeOutcome=Readonly<{status:'deleting'|'deleted'}>;
const valid=(value:unknown):value is string=>typeof value==='string'&&/^[A-Za-z0-9][A-Za-z0-9._:@-]{0,127}$/.test(value);
const exact=(value:unknown,keys:readonly string[])=>!!value&&typeof value==='object'&&Object.getPrototypeOf(value)===Object.prototype&&
  Reflect.ownKeys(value).length===keys.length&&keys.every(k=>Object.hasOwn(Object.getOwnPropertyDescriptor(value,k)??{},'value'));
function readSelection(value:unknown):ArchivedTreeSelection|undefined {
  if(!value||typeof value!=='object'||!exact(value,['workspaceId','chatId','archiveRevision'])||
    !('workspaceId' in value)||!valid(value.workspaceId)||!('chatId' in value)||!valid(value.chatId)||
    !('archiveRevision' in value)||typeof value.archiveRevision!=='number'||!Number.isSafeInteger(value.archiveRevision)||value.archiveRevision<1)return;
  return {workspaceId:value.workspaceId,chatId:value.chatId,archiveRevision:value.archiveRevision};
}
const malformed=(message:string)=>({ok:false as const,issues:[{code:'invalid_value',path:'(root)',message}]});
const selection=defineContract<ArchivedTreeSelection>({id:'tori.archived-delete.selection',revision:'1',expected:'Exact archived chat selection.',
  parse(value){const decoded=readSelection(value);return decoded?{ok:true,value:decoded}:malformed('Invalid archived chat selection.');},
});
const outcome=defineContract<TreeOutcome>({id:'tori.archived-delete.outcome',revision:'1',expected:'Acknowledged deletion state.',
  parse(value){
    return value&&typeof value==='object'&&exact(value,['status'])&&'status' in value&&(value.status==='deleting'||value.status==='deleted')
      ?{ok:true,value:{status:value.status}}:malformed('Invalid owner command state.');
  },
});
export const treeDeleteContracts=[selection,outcome] as const;
export const treeDeleteAuthoringContracts=treeDeleteContracts.map(({id,revision})=>({id,revision}));

export function createTreeDeleteBinding(options:Readonly<{
  actor:AuthenticatedActorContext;workspaceId:string;
  confirm:(input:ArchivedTreeSelection,receiptId:string,releaseVersion:string)=>Promise<Readonly<{status:string}>>;
}>) {
  const principal=Object.freeze({});
  const authorize=(candidate:unknown)=>candidate===principal&&options.actor.scopes.includes(TREE_DELETE_ACTION)
    ?{actor:options.actor.actorId,permissions:[TREE_DELETE_ACTION]}:undefined;
  const registration:NativeOwnerCommandRegistration={
    action:{id:TREE_DELETE_ACTION,revision:'1'},resource:{id:TREE_DELETE_RESOURCE,revision:'1'},operation:'delete',
    permission:TREE_DELETE_ACTION,input:treeDeleteAuthoringContracts[0]!,output:treeDeleteAuthoringContracts[1]!,
    async executeConfirmed(value,scope,context){
      const input=readSelection(value);
      if(context!==principal||!input||input.workspaceId!==options.workspaceId||input.chatId!==scope.recordId||
        scope.actorId!==options.actor.actorId||!scope.permissions.includes(TREE_DELETE_ACTION))return {state:'denied'};
      const answer=await options.confirm(input,scope.confirmationId,scope.releaseVersion);
      if(answer.status==='refused')return {state:'denied'};
      // "unavailable" may reflect an authority/transport failure, not an approval or terminal state.
      if(answer.status!=='deleting'&&answer.status!=='deleted')return {state:'uncertain'};
      return {state:'acknowledged',confirmationId:scope.confirmationId,value:{status:answer.status}};
    },
  };
  return Object.freeze({principal,authorize,registration});
}
