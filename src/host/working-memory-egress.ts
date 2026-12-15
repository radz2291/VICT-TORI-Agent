import {createHash} from 'node:crypto';

export const strictWorkingMemoryMarker='vict.shared-working-memory.strict@1';
export const workingMemoryModelLabel='GLM-5.3 Flash · Z.AI Coding Plan';
const opaqueDigest=/^[A-Za-z0-9_-]{43}$/u;
const selectionPattern=/^wm\.([A-Za-z0-9_-]{43})\.(.+)$/u;
const withoutToolsPrefix='no-tools.';
export function workingMemoryRoute(route:Readonly<{routeId:string;providerId:string;modelId:string}>,endpoint?:string){
  return endpoint===undefined&&route.routeId==='mastra-api:zai-coding-plan'&&
    route.providerId==='zai-coding-plan'&&route.modelId==='glm-5.3-flash';
}
export const workingMemoryTicketValid=(value:unknown):value is string=>typeof value==='string'&&opaqueDigest.test(value);
/** Stable, opaque confirmation of one exact note and destination. It is not an
 * authorization token: authenticated native admission re-resolves it at use. */
export function workingMemoryTicket(pins:readonly (string|number)[]){
  return createHash('sha256').update(JSON.stringify([strictWorkingMemoryMarker,...pins])).digest('base64url');
}
export function parseWorkingMemorySelection(id?:string){
  const match=typeof id==='string'?selectionPattern.exec(id):null;
  const route=match?.[2]??id;
  const withoutTools=route?.startsWith(withoutToolsPrefix)===true;
  return {ticket:match?.[1],withoutTools,base:withoutTools?route!.slice(withoutToolsPrefix.length):route};
}
export function workingMemorySelection(base:string|undefined,withoutTools:boolean,ticket?:string){
  if(ticket!==undefined&&!workingMemoryTicketValid(ticket))throw Error('TORI_WORKING_MEMORY_UNAVAILABLE');
  if(!base)return;
  return (ticket?'wm.'+ticket+'.':'')+(withoutTools?withoutToolsPrefix:'')+base;
}
