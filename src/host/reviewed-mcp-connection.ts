/** Fixed special-purpose reviewed connection authority, not a generic MCP server registry. */
import {createHash,randomUUID} from 'node:crypto';
import type {DatabaseSync} from 'node:sqlite';

const adapter='tori.mcp-fictional-reviewed-pilot.read-checklist';
const descriptors=Object.freeze({
  a:Object.freeze({adapter,transport:'stdio',protocol:'2026-07-28',contract:'sample-marker@1',fixedIdentity:'review-fixture-a'}),
  b:Object.freeze({adapter,transport:'loopback',protocol:'2026-07-28',contract:'sample-marker@1',fixedIdentity:'review-fixture-b'}),
} as const);
type Target=keyof typeof descriptors;
type Scope=Readonly<{workspace:string;release:string;occurrence:number;epoch:number}>;
type State=Readonly<Scope&{revision:number;target:Target;fingerprint:string}>;
type Approval=Readonly<State&{prior:number;nonce:string;expiresAt:number}>;
type Authority=Readonly<{current():Scope|undefined;verifyFreshApproval(receipt:unknown,expected:Approval):boolean}>;
const stateKeys=['workspace','release','occurrence','epoch','revision','target','fingerprint'] as const;
const fail=(code:string):never=>{throw Error('MCP_DORMANT_'+code);};
const id=(v:unknown):v is string=>typeof v==='string'&&/^[a-zA-Z0-9][a-zA-Z0-9_.:-]{0,127}$/.test(v);
const count=(v:unknown):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0;
const target=(v:unknown):v is Target=>typeof v==='string'&&Object.hasOwn(descriptors,v);
const closed=(v:unknown,keys:readonly string[]):v is Record<string,unknown>=>!!v&&typeof v==='object'&&
  Object.getPrototypeOf(v)===Object.prototype&&Reflect.ownKeys(v).length===keys.length&&
  keys.every(k=>{const d=Object.getOwnPropertyDescriptor(v,k);return !!d&&'value' in d&&d.enumerable;});
const fp=(name:Target)=>'sha256:'+createHash('sha256').update(JSON.stringify(descriptors[name])).digest('hex');
const scopeEq=(a:Scope,b:Scope)=>a.workspace===b.workspace&&a.release===b.release&&a.occurrence===b.occurrence&&a.epoch===b.epoch;
const stateEq=(a:State,b:State)=>stateKeys.every(k=>a[k]===b[k]);
function state(v:unknown):State{
  if(!closed(v,stateKeys)||!id(v.workspace)||!id(v.release)||!count(v.occurrence)||v.occurrence===0||
     !count(v.epoch)||!count(v.revision)||v.revision===0||!target(v.target)||v.fingerprint!==fp(v.target))return fail('INVALID');
  return Object.freeze(v) as State;
}
export function toolRevision(v:State){return '1@connection:'+v.revision+'@'+v.fingerprint;}

export function openReviewedMcpConnectionSettings(db:DatabaseSync,workspace:string,authority:Authority,now:()=>number=Date.now){
  if(!id(workspace))return fail('INVALID');
  db.exec(`CREATE TABLE IF NOT EXISTS dormant_mcp_selected(
    workspace TEXT PRIMARY KEY, revision INTEGER NOT NULL CHECK(revision>0), sealed TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS dormant_mcp_pending(workspace TEXT PRIMARY KEY,sealed TEXT NOT NULL);`);
  const get=db.prepare('SELECT revision,sealed FROM dormant_mcp_selected WHERE workspace=?');
  const getPending=db.prepare('SELECT sealed FROM dormant_mcp_pending WHERE workspace=?');
  const stage=db.prepare(`INSERT INTO dormant_mcp_pending VALUES(?,?)
     ON CONFLICT(workspace) DO UPDATE SET sealed=excluded.sealed`);
  const set=db.prepare(`INSERT INTO dormant_mcp_selected VALUES(?,?,?)
    ON CONFLICT(workspace) DO UPDATE SET revision=excluded.revision,sealed=excluded.sealed
    WHERE dormant_mcp_selected.revision=excluded.revision-1`);
  const remove=db.prepare('DELETE FROM dormant_mcp_pending WHERE workspace=? AND sealed=?');
  const issued=new WeakMap<State,number>();
  function transact<T>(fn:()=>T):T{
    db.exec('BEGIN IMMEDIATE');
    try{const v=fn();db.exec('COMMIT');return v;}
    catch(error){db.exec('ROLLBACK');throw error;}
  }
  function scope():Scope{
    const v=authority.current();
    if(!v||v.workspace!==workspace||!id(v.release)||!count(v.occurrence)||v.occurrence===0||!count(v.epoch))return fail('STALE');
    return {workspace,release:v.release,occurrence:v.occurrence,epoch:v.epoch};
  }
  function load(){
    const row=get.get(workspace);
    if(!row)return;
    const v=state(JSON.parse(String(row.sealed)));
    if(v.workspace!==workspace||v.revision!==row.revision)return fail('INVALID');
    return v;
  }
  function snapshot(){
    try{const v=load();return v&&scopeEq(v,scope())?v:undefined;}
    catch{return undefined;}
  }
  return {
    snapshot,
    lastRevision(){return load()?.revision??0;},
    pending(){
      try{
        const sealed=getPending.get(workspace)?.sealed;
        if(typeof sealed!=='string')return;
        const value=JSON.parse(sealed);
        if(!closed(value,[...stateKeys,'prior','nonce','expiresAt'])||!id(value.nonce)||!count(value.prior)||!count(value.expiresAt)||value.expiresAt<=now())return;
        const {prior,nonce,expiresAt,...record}=value,next=state(record), before=load();
        if(!scopeEq(next,scope())||next.revision!==prior+1||(before?.revision??0)!==prior)return;
        return Object.freeze({...next,prior,nonce,expiresAt});
      }catch{return;}
    },
    prepare(intent:unknown){
      if(!closed(intent,['expectedRevision','target'])||!count(intent.expectedRevision)||!target(intent.target))return fail('INVALID');
      const prior=intent.expectedRevision,name=intent.target;
      return transact(()=>{
        const active=scope(),old=load();
        if((old?.revision??0)!==prior||(old&&scopeEq(old,active)&&old.target===name)||!count(prior+1))return fail('STALE');
        const pending=Object.freeze({...active,revision:prior+1,target:name,fingerprint:fp(name),prior,nonce:randomUUID(),expiresAt:now()+600000});
        stage.run(workspace,JSON.stringify(pending));
        return pending;
      });
    },
    approve(nonce:unknown,receipt:unknown){
      if(!id(nonce))return fail('INVALID');
      return transact(()=>{
        const sealed=getPending.get(workspace)?.sealed;
        if(typeof sealed!=='string')return fail('STALE');
        const data=JSON.parse(sealed);
        if(!closed(data,[...stateKeys,'prior','nonce','expiresAt'])||!count(data.prior)||!count(data.expiresAt)||data.expiresAt<=now()||data.nonce!==nonce)return fail('STALE');
        const {prior,nonce:_nonce,expiresAt,...record}=data,next=state(record),selected=load(),before=scope();
        if(next.revision!==prior+1||(selected?.revision??0)!==prior||!scopeEq(next,before))return fail('STALE');
        if(authority.verifyFreshApproval(receipt,Object.freeze({...next,prior,nonce,expiresAt}))!==true)return fail('APPROVAL_REQUIRED');
        if(expiresAt<=now()||!scopeEq(next,scope()))return fail('STALE');
        if(set.run(workspace,next.revision,JSON.stringify(next)).changes!==1||remove.run(workspace,sealed).changes!==1)return fail('STALE');
        return next;
      });
    },
    capture(grantRevision:(rev:string)=>number|undefined){
      const v=snapshot();
      if(!v)return;
      const assignment=grantRevision(toolRevision(v));
      const current=snapshot();
      if(!count(assignment)||!current||!stateEq(v,current)||grantRevision(toolRevision(v))!==assignment)return;
      const after=snapshot();
      if(!after||!stateEq(v,after))return;
      issued.set(v,assignment);return v;
    },
    stillCurrent(v:State,grantRevision:(rev:string)=>number|undefined){
      const assignment=issued.get(v);
      if(!count(assignment))return false;
      const before=snapshot();
      if(!before||!stateEq(v,before)||grantRevision(toolRevision(v))!==assignment)return false;
      const after=snapshot();
      return !!after&&stateEq(v,after);
    },
  };
}

export const reviewedMcpFixtureId='tori.mcp-fictional-reviewed-pilot';
export type ReviewedMcpIntent=
  |Readonly<{kind:'prepare-reviewed-mcp';expectedRevision:number;target:'a'|'b'}>
  |Readonly<{kind:'approve-reviewed-mcp';candidateId:string}>;
export function parseReviewedMcpIntent(value:unknown):ReviewedMcpIntent|undefined{
  if(closed(value,['kind','expectedRevision','target'])&&value.kind==='prepare-reviewed-mcp'&&
    count(value.expectedRevision)&&target(value.target))return {kind:value.kind,expectedRevision:value.expectedRevision,target:value.target};
  if(closed(value,['kind','candidateId'])&&value.kind==='approve-reviewed-mcp'&&id(value.candidateId))
    return {kind:value.kind,candidateId:value.candidateId};
}
type PublicDescriptor=Readonly<{transport:'stdio'|'loopback';protocol:'2026-07-28';tool:'status';contract:'sample-marker@1'}>;
type OwnerView=Readonly<{active?:(State&{descriptor:PublicDescriptor});pending?:(Approval&{descriptor:PublicDescriptor});revision:number}>;
export function describeFixedMcpConnection<T extends State>(state:T):Readonly<T&{descriptor:PublicDescriptor}>{
  const {transport,protocol,contract}=descriptors[state.target];
  return Object.freeze({...state,descriptor:Object.freeze({transport,protocol,contract,tool:'status'})});
}
export interface ReviewedMcpOwnerPort {
  read():Promise<OwnerView>;
  /** Only the existing authenticated same-origin owner selector calls command. */
  command(intent:ReviewedMcpIntent,stillOwner:()=>boolean):Promise<OwnerView>;
}
export type ReviewedMcpConnectionAuthority=()=>Readonly<{revision:string;transport:'stdio'|'loopback'}>|undefined;
export function reviewedMcpConnectionView(current:State){
  return Object.freeze({revision:toolRevision(current),transport:descriptors[current.target].transport});
}
