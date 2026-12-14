import type { ArchivedDeletePort,ArchivedDeleteRequest,ArchivedDeleteResult,ArchivedDeleteSelection } from '../browser/archived-delete-port.ts';

type VICTOwnerDeleteCommand<Actor> = {
  prepare(actor:Actor,input:unknown):ArchivedDeleteResult|Promise<ArchivedDeleteResult>;
  cancel(actor:Actor,input:unknown):ArchivedDeleteResult;
  confirm(actor:Actor,input:unknown):Promise<ArchivedDeleteResult>;
};

const boundPorts=new WeakSet<object>();
const id=(v:unknown):v is string=>typeof v==='string'&&/^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,127}$/.test(v);
const receipt=(v:unknown):v is string=>typeof v==='string'&&/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(v);
const revision=(v:unknown):v is number=>Number.isSafeInteger(v)&&Number(v)>0;
const safeRow=(r:ArchivedDeleteSelection)=>({chatId:r.chatId,archiveRevision:r.archiveRevision});
export function isBoundArchivedDeletePort(v:unknown):v is ArchivedDeletePort {
  return !!v&&typeof v==='object'&&boundPorts.has(v);
}
export function parseArchivedDeleteRequest(input:unknown):ArchivedDeleteRequest|undefined {
  if(!input||typeof input!=='object'||Array.isArray(input))return;
  const row=input as Record<string,unknown>;
  const keys=Object.keys(row);
  if(!id(row.chatId)||!revision(row.archiveRevision))return;
  const scope={chatId:row.chatId,archiveRevision:row.archiveRevision};
  if(row.operation==='prepare'&&keys.length===3)return {...scope,operation:row.operation};
  if((row.operation==='confirm'||row.operation==='cancel')&&keys.length===4&&receipt(row.receiptId))
    return {...scope,operation:row.operation,receiptId:row.receiptId};
}

/**
 * Server-only composition, enabled by the verified dedicated launcher.
 * Host must identify a verified, already-installed, scoped deletion capability
 * and hold exclusive read/restore/admission/branch fences across dispatch.
 * No client supplies owner, workspace, lifecycle, lineage, or provider details.
 */
export function bindArchivedDeletePort<Actor>(options:Readonly<{
  owner:Actor;
  workspaceId:string;
  command:VICTOwnerDeleteCommand<Actor>;
  verifiedHostCapability:()=>boolean;
  eligible:()=>readonly ArchivedDeleteSelection[];
  notifyWorkspaceChanged:()=>void;
  runExclusive?<T>(work:()=>Promise<T>):Promise<T>;
}>):ArchivedDeletePort {
  async function request(input:ArchivedDeleteRequest):Promise<ArchivedDeleteResult>{
    if(options.verifiedHostCapability()!==true)return {status:'unavailable'} as const;
    const scope={workspaceId:options.workspaceId,chatId:input.chatId,archiveRevision:input.archiveRevision};
    if(input.operation==='prepare'){
      if(!options.eligible().some(x=>x.chatId===input.chatId&&x.archiveRevision===input.archiveRevision))return {status:'refused'} as const;
      const result=await options.command.prepare(options.owner,scope);
      return result.status==='confirmation-required'?{
        status:result.status,title:result.title,receiptId:result.receiptId,expiresAt:result.expiresAt,
      }:{status:result.status};
    }
    const confirmation={...scope,confirmation:{receiptId:input.receiptId}};
    if(input.operation==='cancel'){
      const outcome=options.command.cancel(options.owner,confirmation);
      return {status:outcome.status==='confirmation-required'?'unavailable':outcome.status};
    }
    const outcome=await options.command.confirm(options.owner,confirmation);
    if(outcome.status==='deleted'||outcome.status==='deleting')options.notifyWorkspaceChanged();
    return {status:outcome.status==='confirmation-required'?'unavailable':outcome.status};
  }
  const api:ArchivedDeletePort=Object.freeze({
    async eligible(){
      return options.verifiedHostCapability()===true?options.eligible().filter(x=>id(x.chatId)&&revision(x.archiveRevision)).map(safeRow):[];
    },
    request:(input:ArchivedDeleteRequest)=>options.runExclusive?options.runExclusive(()=>request(input)):request(input),
  });
  boundPorts.add(api);
  return api;
}
