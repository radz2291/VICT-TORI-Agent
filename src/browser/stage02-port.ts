export const stage02Endpoint='/api/environment/extensions';
export type Stage02ExtensionAction='enable'|'remove'|'upgrade';
export type Stage02Intent = Readonly<{expectedRevision:number}> & (
  | Readonly<{kind:'prepare';extensionId:string;action:Stage02ExtensionAction}>
  | Readonly<{kind:'approve'|'withdraw';candidateId:string}>
  | Readonly<{kind:'pause'|'resume'|'run'|'disable'|'reenable';extensionId:string}>
);
export type Stage02Entry=Readonly<{
  id:string;title:string;description:string;version:string;
  state:'available'|'enabled'|'paused'|'disabled'|'removed'|'unavailable';
  scheduleLabel?:string;manualRun?:boolean;access:readonly string[];upgradeVersion?:string;
}>;
export type Stage02Candidate=Readonly<{
  id:string;extensionId:string;title:string;version:string;action:Stage02ExtensionAction;
  releaseVersion:string;lockDigest:string;access:readonly string[];
}>;
export type Stage02Activity=Readonly<{
  id:string;title:string;at:string;status:'completed'|'missed'|'failed'|'uncertain'|'paused';detail?:string;runId?:string;
}>;
export interface Stage02View {
  readonly revision:number;
  readonly restartRequired?:boolean;
  readonly entries:readonly Stage02Entry[];
  readonly candidate?:Stage02Candidate;
  readonly activity:readonly Stage02Activity[];
}
export interface Stage02Port {
  read():Promise<Stage02View>;
  command(intent:Stage02Intent):Promise<Stage02View>;
}
export type Stage02ErrorCode='STALE'|'DENIED'|'BUSY'|'UNAVAILABLE'|'INVALID';

export function createStage02HttpPort(onDisconnected:()=>void):Stage02Port {
  async function request(intent?:Stage02Intent):Promise<Stage02View>{
    const response=await fetch(stage02Endpoint,{credentials:'same-origin',cache:'no-store',redirect:'error',
      ...(intent?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(intent)}:{})});
    if(response.status===401)onDisconnected();
    if(!response.ok){
      const available={400:'INVALID',403:'DENIED',409:'STALE',423:'BUSY'} as const;
      const code=available[response.status as keyof typeof available]??'UNAVAILABLE';
      throw Object.assign(new Error('Extension request not accepted.'),{code});
    }
    return await response.json() as Stage02View;
  }
  return {read:()=>request(),command:intent=>request(intent)};
}
