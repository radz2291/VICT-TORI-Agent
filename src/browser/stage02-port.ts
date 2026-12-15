import type {McpFixtureView,McpReviewCommand} from '../host/mcp-fixture-catalog.ts';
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
  scheduleLabel?:string;access:readonly string[];upgradeVersion?:string;
}>;
export type Stage02Candidate=Readonly<{
  id:string;extensionId:string;title:string;version:string;action:Stage02ExtensionAction;
  releaseVersion:string;lockDigest:string;access:readonly string[];
}>;
export type Stage02Activity=Readonly<{
  id:string;title:string;at:string;status:'completed'|'missed'|'failed'|'uncertain'|'paused';detail?:string;runId?:string;
}>;
export type ReviewedMcpTarget='a'|'b';
export type ReviewedMcpIntent=
  |Readonly<{kind:'prepare-reviewed-mcp';expectedRevision:number;target:ReviewedMcpTarget}>
  |Readonly<{kind:'approve-reviewed-mcp';candidateId:string}>;
type ReviewedMcpRevision=Readonly<{target:ReviewedMcpTarget;revision:number;fingerprint:string;
  release:string;occurrence:number;descriptor:Readonly<{transport:'stdio'|'loopback';
    protocol:'2026-07-28';tool:'status';contract:'sample-marker@1'}>}>;
export type ReviewedMcpView=Readonly<{revision:number;active?:ReviewedMcpRevision;
  pending?:ReviewedMcpRevision&Readonly<{nonce:string;expiresAt:number}>}>;
const record=(value:unknown):value is Record<string,unknown>=>!!value&&typeof value==='object'&&!Array.isArray(value);
const ordinal=(value:unknown):value is number=>typeof value==='number'&&Number.isSafeInteger(value)&&value>=0;
function reviewedRevision(value:unknown):value is ReviewedMcpRevision{
  if(!record(value)||!ordinal(value.revision)||value.revision===0||!ordinal(value.occurrence)||value.occurrence===0||
    typeof value.release!=='string'||!value.release.length||typeof value.fingerprint!=='string'||
    !/^sha256:[a-f0-9]{64}$/.test(value.fingerprint)||!record(value.descriptor))return false;
  const d=value.descriptor;
  return ((value.target==='a'&&d.transport==='stdio')||(value.target==='b'&&d.transport==='loopback'))&&
    d.protocol==='2026-07-28'&&d.tool==='status'&&d.contract==='sample-marker@1';
}
function reviewedView(value:unknown):ReviewedMcpView|undefined{
  if(!record(value)||!ordinal(value.revision))return;
  const {active,pending,revision}=value;
  if(active!==undefined&&(!reviewedRevision(active)||active.revision!==revision))return;
  if(pending!==undefined&&(!record(pending)||typeof pending.nonce!=='string'||
     !/^[a-f0-9-]{36}$/.test(pending.nonce)||!ordinal(pending.expiresAt)||
     !reviewedRevision(pending)||pending.revision!==revision+1))return;
  return {revision,active,pending} as ReviewedMcpView;
}
export interface Stage02View {
  readonly revision:number;
  readonly restartRequired?:boolean;
  readonly entries:readonly Stage02Entry[];
  readonly candidate?:Stage02Candidate;
  readonly activity:readonly Stage02Activity[];
  readonly reviewedMcp?:ReviewedMcpView;
  readonly mcpFixtureCatalog?:McpFixtureView;
}
export interface Stage02Port {
  read():Promise<Stage02View>;
  command(intent:Stage02Intent):Promise<Stage02View>;
  reviewMcpConnection?(intent:ReviewedMcpIntent):Promise<Stage02View>;
  commandMcpFixtureCatalog?(intent:McpReviewCommand):Promise<Stage02View>;
}
export type Stage02ErrorCode='STALE'|'DENIED'|'BUSY'|'UNAVAILABLE'|'INVALID';

export function createStage02HttpPort(onDisconnected:()=>void):Stage02Port {
  async function request(intent?:Stage02Intent|ReviewedMcpIntent|{kind:'mcp-fixture-catalog';operation:McpReviewCommand}):Promise<Stage02View>{
    const response=await fetch(stage02Endpoint,{credentials:'same-origin',cache:'no-store',redirect:'error',
      ...(intent?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(intent)}:{})});
    if(response.status===401)onDisconnected();
    if(!response.ok){
      const available={400:'INVALID',403:'DENIED',409:'STALE',423:'BUSY'} as const;
      const code=available[response.status as keyof typeof available]??'UNAVAILABLE';
      throw Object.assign(new Error('Extension request not accepted.'),{code});
    }
    const state=await response.json() as Stage02View;
    return {...state,reviewedMcp:reviewedView(state.reviewedMcp)};
  }
  return {read:()=>request(),command:intent=>request(intent),reviewMcpConnection:intent=>request(intent),
    commandMcpFixtureCatalog:operation=>request({kind:'mcp-fixture-catalog',operation})};
}
