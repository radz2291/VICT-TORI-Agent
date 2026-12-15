import {automaticMemoryUnavailable,type AutomaticMemoryStatus} from '../shared/automatic-memory-status.ts';

export type WorkingMemoryView=Readonly<{agentId:string;enabled:boolean;text:string|null;revision:string;hasStoredText?:boolean;automaticMemory?:AutomaticMemoryStatus}>;
export type WorkingMemoryIntent=Readonly<{action:'set-enabled';enabled:boolean;revision:string}|
  {action:'replace';text:string;revision:string}|{action:'delete';revision:string}>;
export type WorkingMemoryPort=Readonly<{
  read(sessionId:string):Promise<WorkingMemoryView>;
  change(sessionId:string,intent:WorkingMemoryIntent):Promise<WorkingMemoryView>;
}>;
export class WorkingMemoryBrowserError extends Error {
  constructor(readonly kind:'stale'|'unavailable'|'invalid'){super(kind);}
}
export function createWorkingMemoryPort(disconnect:()=>void):WorkingMemoryPort{
  const path='/api/environment/working-memory';
  async function readResponse(res:Response):Promise<WorkingMemoryView>{
    if(res.status===401)disconnect();
    if(res.status===409)throw new WorkingMemoryBrowserError('stale');
    if(res.status===400||res.status===413)throw new WorkingMemoryBrowserError('invalid');
    if(!res.ok)throw new WorkingMemoryBrowserError('unavailable');
    const v=await res.json();
    if(!v||typeof v.agentId!=='string'||typeof v.enabled!=='boolean'||
      (v.text!==null&&typeof v.text!=='string')||typeof v.revision!=='string'||
      !/^[0-9a-f]{64}$/u.test(v.revision)||(v.hasStoredText!==undefined&&typeof v.hasStoredText!=='boolean'))
      throw new WorkingMemoryBrowserError('unavailable');
    // A missing/malformed/future capability may not activate automatic memory
    // and must not make an existing manual note inaccessible.
    const a=v.automaticMemory;
    const valid=a&&typeof a==='object'&&Object.keys(a).length===Object.keys(automaticMemoryUnavailable).length&&
      Object.entries(automaticMemoryUnavailable).every(([key,value])=>Object.hasOwn(a,key)&&a[key]===value);
    return {agentId:v.agentId,enabled:v.enabled,text:v.text,revision:v.revision,
      ...(v.hasStoredText===undefined?{}:{hasStoredText:v.hasStoredText}),
      ...(valid?{automaticMemory:automaticMemoryUnavailable}:{})};
  }
  return Object.freeze({
    async read(sessionId){return readResponse(await fetch(path+'?'+new URLSearchParams({sessionId}),{credentials:'same-origin'}));},
    async change(sessionId,intent){return readResponse(await fetch(path,{method:'POST',credentials:'same-origin',
      headers:{'content-type':'application/json'},body:JSON.stringify({sessionId,...intent})}));},
  });
}
