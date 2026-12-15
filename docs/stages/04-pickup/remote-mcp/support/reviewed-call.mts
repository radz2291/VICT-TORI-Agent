import {isDeepStrictEqual} from 'node:util';
import type {openReviewedSocketPlan} from './reviewed-socket.mts';

type SocketPolicy=ReturnType<typeof openReviewedSocketPlan>;
type Connection=SocketPolicy['reviewed'];
type Snapshot=Readonly<{workspace:string;release:string;occurrence:number;epoch:number;connectionRevision:number;
  grantRevision:number;toolRevision:string;profileId:string;connection:Connection}>;
type Request=Readonly<{toolRevision:string;signal?:AbortSignal}>;
const failure=()=>new Error('TORI_MCP_REVIEWED_READ_REFUSED');

/** One fixed fictional read, proposed private interface only.
 * Authority captures from an existing issued native subject; network owns secrets, TLS, redirect refusal and
 * the approved peer protocol. No token, URL, operation callback, or address comes from the model. */
export function openReviewedFixtureDispatcher<Subject extends object>(policy:SocketPolicy,host:Readonly<{
  current(subject:Subject):Snapshot|undefined;
  /** Host-supplied port only. Implementations consume the exact numeric TLS plan in a closed HTTP fetch;
   * never fall back to hostname lookup or a caller destination. No secret shall appear in this projection. */
  readRegistered(plan:Awaited<ReturnType<SocketPolicy['plan']>>,identity:Connection):Promise<unknown>;
}>){
  function scope(subject:Subject){
    const s=host.current(subject);
    if(!s||!s.workspace||!s.release||!s.profileId||!s.toolRevision||
         ![s.occurrence,s.epoch,s.connectionRevision,s.grantRevision].every(Number.isSafeInteger)||
         s.occurrence<1||s.epoch<0||s.connectionRevision<1||s.grantRevision<1||
         !isDeepStrictEqual(s.connection,policy.reviewed))return;
    // Capture value, not mutable authority object; policy.reviewed contains deep-frozen address array.
    return Object.freeze({...s,connection:policy.reviewed});
  }
  return Object.freeze({
    async read(subject:Subject,request:Request,args:unknown){
      try{
        if(!args||typeof args!=='object'||Object.getPrototypeOf(args)!==Object.prototype||Reflect.ownKeys(args).length!==1)throw failure();
        const id=Object.getOwnPropertyDescriptor(args,'id');
        if(!id||!id.enumerable||!('value' in id)||id.value!=='sample')throw failure();
        const start=scope(subject);
        if(!start||start.toolRevision!==request.toolRevision||request.signal?.aborted)throw failure();
        const current=()=>!request.signal?.aborted&&isDeepStrictEqual(scope(subject),start);
        const plan=await policy.plan(policy.exactUrl);
        if(!current())throw failure();
        const observed=await host.readRegistered(plan,start.connection);
        if(!current()||!isDeepStrictEqual(observed,{protocol:'2026-07-28',name:start.connection.serverName,
          version:start.connection.serverVersion,tool:start.connection.tool,inputHash:start.connection.inputHash,
          outputHash:start.connection.outputHash,result:{marker:'fixture-only'}}))throw failure();
        return Object.freeze({marker:'fixture-only'});
      }catch{throw failure();}
    },
  });
}
