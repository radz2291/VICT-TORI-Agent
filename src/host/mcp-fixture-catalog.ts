import {createHash,randomUUID} from 'node:crypto';
import {isDeepStrictEqual} from 'node:util';
import type {DatabaseSync} from 'node:sqlite';

export type ProbeKind='stdio'|'loopback';
export type McpFixtureRegistration=Readonly<{connectionId:string;title:string;probe:ProbeKind}>;
export type McpReviewCommand=
  |Readonly<{kind:'prepare';connectionId:string;expectedRevision:number}>
  |Readonly<{kind:'approve';connectionId:string;candidateId:string}>
  |Readonly<{kind:'test'|'disconnect';connectionId:string;expectedRevision:number}>;
export type McpOwnerScope=Readonly<{workspace:string;release:string;occurrence:number;epoch:number}>;
const protocol='2026-07-28';
const contract=Object.freeze({type:'object',properties:Object.freeze({id:Object.freeze({type:'string',const:'sample'})}),
  required:Object.freeze(['id']),additionalProperties:false});
const outputContract=Object.freeze({type:'object',properties:Object.freeze({marker:Object.freeze({type:'string',const:'fixture-only'})}),
  required:Object.freeze(['marker']),additionalProperties:false});
const stop=(code:'INVALID'|'DENIED'|'STALE'|'BUSY'|'UNAVAILABLE'):never=>{throw Error('MCP_REVIEW_'+code);};
const integer=(v:unknown):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0;
const id=(v:unknown):v is string=>typeof v==='string'&&/^[a-z][a-z0-9.-]{0,63}$/.test(v);
const nonce=(v:unknown):v is string=>typeof v==='string'&&/^[a-f0-9-]{36}$/.test(v);
const exact=(v:unknown,keys:readonly string[]):v is Record<string,unknown>=>!!v&&typeof v==='object'&&
  Object.getPrototypeOf(v)===Object.prototype&&Reflect.ownKeys(v).length===keys.length&&keys.every(k=>{
    const d=Object.getOwnPropertyDescriptor(v,k);return !!d&&'value' in d&&d.enumerable;
  });
const sha=(v:unknown)=>'sha256:'+createHash('sha256').update(JSON.stringify(v)).digest('hex');
export function parseMcpFixtureReview(value:unknown):McpReviewCommand|undefined{
  if(exact(value,['kind','connectionId','expectedRevision'])&&id(value.connectionId)&&integer(value.expectedRevision)&&
    (value.kind==='prepare'||value.kind==='test'||value.kind==='disconnect'))
    return {kind:value.kind,connectionId:value.connectionId,expectedRevision:value.expectedRevision};
  if(exact(value,['kind','connectionId','candidateId'])&&value.kind==='approve'&&id(value.connectionId)&&nonce(value.candidateId))
    return {kind:value.kind,connectionId:value.connectionId,candidateId:value.candidateId};
}
function descriptor(reg:McpFixtureRegistration,packIdentity:string){
  return Object.freeze({namespace:reg.connectionId,title:reg.title,endpointIdentity:reg.probe==='stdio'?
      'host-owned-fixed-node-fixture':'host-owned-ephemeral-127.0.0.1-fixture',
    transport:reg.probe,credentialRevision:'none@1',protocol,packIdentity,
    tool:Object.freeze({id:reg.connectionId+'.status',remoteName:'status',effect:'read',inputSchema:contract,outputSchema:outputContract})});
}
type Descriptor=ReturnType<typeof descriptor>;
type Candidate=Readonly<{id:string;connectionId:string;expectedRevision:number;fingerprint:string;scope:McpOwnerScope;expiresAt:number}>;
type TestReceipt=Readonly<{id:string;connectionId:string;revision:number;fingerprint:string;protocol:typeof protocol;at:number;kind:'connection-test'}>;
type Row=Readonly<{revision:number;active:number;fingerprint:string;scope:string;pending:string|null;test:string|null}>;
type Entry=Readonly<{descriptor:Descriptor;fingerprint:string;revision:number;state:'unavailable'|'unreviewed'|'approved'|'disconnected';
  pending?:Candidate;receipt?:TestReceipt}>;
export type McpFixtureView=Readonly<{entries:readonly Entry[]}>;
const sameScope=(a:McpOwnerScope,b:McpOwnerScope)=>a.workspace===b.workspace&&a.release===b.release&&a.occurrence===b.occurrence&&a.epoch===b.epoch;
function parse<E>(value:string|null|undefined):E|undefined{
  try{return value?JSON.parse(value) as E:undefined;}catch{return undefined;}
}

/** Host-owned inventory only. Never hand registrations, probes or raw tool definitions to Mastra models.
 * The host selects the fixed transport; browser intent can identify only a registered namespace. */
export function openMcpFixtureCatalog(db:DatabaseSync,workspace:string,registrations:readonly McpFixtureRegistration[],options:Readonly<{
  packIdentity:string;
  currentScope():McpOwnerScope|undefined;
  probe(transport:ProbeKind):Promise<unknown>;
  now():number;
}>){
  if(!/^sha256:[a-f0-9]{64}$/.test(options.packIdentity))return stop('INVALID');
  const registry=new Map<string,Readonly<{descriptor:Descriptor;fingerprint:string}>>();
  for(const value of registrations){
    if(!exact(value,['connectionId','title','probe'])||!id(value.connectionId)||registry.has(value.connectionId)||
       typeof value.title!=='string'||!value.title.trim()||(value.probe!=='stdio'&&value.probe!=='loopback'))return stop('INVALID');
    const entry=descriptor(value,options.packIdentity);
    registry.set(value.connectionId,Object.freeze({descriptor:entry,fingerprint:sha(entry)}));
  }
  db.exec(`CREATE TABLE IF NOT EXISTS reviewed_mcp_fixtures (
    workspace TEXT NOT NULL, connection_id TEXT NOT NULL, revision INTEGER NOT NULL CHECK(revision>=0),
    active INTEGER NOT NULL CHECK(active IN (0,1)), fingerprint TEXT NOT NULL, scope TEXT NOT NULL, pending TEXT, test TEXT,
    PRIMARY KEY(workspace,connection_id));`);
  const get=db.prepare('SELECT revision,active,fingerprint,scope,pending,test FROM reviewed_mcp_fixtures WHERE workspace=? AND connection_id=?');
  const init=db.prepare('INSERT OR IGNORE INTO reviewed_mcp_fixtures VALUES(?,?,0,0,?,?,NULL,NULL)');
  const stage=db.prepare('UPDATE reviewed_mcp_fixtures SET pending=? WHERE workspace=? AND connection_id=? AND revision=?');
  const approve=db.prepare(`UPDATE reviewed_mcp_fixtures SET revision=revision+1,active=1,fingerprint=?,scope=?,pending=NULL,test=NULL
    WHERE workspace=? AND connection_id=? AND revision=? AND pending=?`);
  const disconnect=db.prepare(`UPDATE reviewed_mcp_fixtures SET revision=revision+1,active=0,pending=NULL,test=NULL
    WHERE workspace=? AND connection_id=? AND revision=? AND active=1`);
  const publish=db.prepare(`UPDATE reviewed_mcp_fixtures SET test=?
    WHERE workspace=? AND connection_id=? AND revision=? AND active=1 AND fingerprint=? AND scope=?`);
  const inFlight=new Set<string>();
  const row=(key:string)=>get.get(workspace,key) as Row|undefined;
  const current=()=>{
    const scope=options.currentScope();
    if(!scope||scope.workspace!==workspace||!scope.release||!integer(scope.occurrence)||scope.occurrence===0||!integer(scope.epoch))return;
    return Object.freeze({...scope});
  };
  const authorize=(owner:()=>boolean)=>{
    const scope=current();
    if(!scope||owner()!==true)return stop('DENIED');
    return scope;
  };
  const active=(previous:Row|undefined,expected:string,scope:McpOwnerScope)=>{
    const saved=parse<McpOwnerScope>(previous?.scope);
    return !!previous&&previous.active===1&&previous.fingerprint===expected&&!!saved&&sameScope(saved,scope);
  };
  function transaction<T>(body:()=>T):T{
    db.exec('BEGIN IMMEDIATE');
    try{const value=body();db.exec('COMMIT');return value;}
    catch(error){db.exec('ROLLBACK');throw error;}
  }
  function read():McpFixtureView{
    const scope=current();
    if(!scope)return {entries:[]};
    return {entries:[...registry].map<Entry>(([key,exact])=>{
      const previous=row(key),revision=previous?.revision??0;
      const pending=parse<Candidate>(previous?.pending);
      const usable=active(previous,exact.fingerprint,scope);
      const testReceipt=parse<TestReceipt>(previous?.test);
      return {...exact,revision,state:usable?'approved':previous?.active===1?'unavailable':revision?'disconnected':'unreviewed',
        ...(pending&&pending.expectedRevision===revision&&pending.connectionId===key&&pending.fingerprint===exact.fingerprint&&
          sameScope(pending.scope,scope)&&pending.expiresAt>options.now()?{pending}:{}),
        ...(usable&&testReceipt?.revision===revision&&testReceipt.connectionId===key&&testReceipt.fingerprint===exact.fingerprint?
          {receipt:testReceipt}:{}),
      };
    })};
  }
  async function command(value:unknown,owner:()=>boolean):Promise<McpFixtureView>{
    const request=parseMcpFixtureReview(value);
    if(!request)return stop('INVALID');
    const key=request.connectionId,exact=registry.get(key);
    if(!exact)return stop('DENIED');
    const scope=authorize(owner);
    const still=()=>sameScope(scope,authorize(owner));
    if(request.kind==='test'){
      const prior=row(key);
      if(!prior||prior.revision!==request.expectedRevision||!active(prior,exact.fingerprint,scope))return stop('STALE');
      if(inFlight.has(key))return stop('BUSY');
      inFlight.add(key);
      try{
        if(!still())return stop('STALE');
        const result=await options.probe(exact.descriptor.transport);
        if(!isDeepStrictEqual(result,{transport:exact.descriptor.transport,tool:'status',protocolVersion:protocol,marker:'fixture-only'}))
          return stop('UNAVAILABLE');
        return transaction(()=>{
          const next=row(key);
          if(!still()||next?.revision!==prior.revision||!active(next,exact.fingerprint,scope))return stop('STALE');
          const receipt:TestReceipt={kind:'connection-test',id:randomUUID(),connectionId:key,
            revision:prior.revision,fingerprint:exact.fingerprint,protocol,at:options.now()};
          if(publish.run(JSON.stringify(receipt),workspace,key,prior.revision,exact.fingerprint,prior.scope).changes!==1)
            return stop('STALE');
          return read();
        });
      }finally{inFlight.delete(key);}
    }
    return transaction(()=>{
      if(!still())return stop('STALE');
      const prior=row(key),revision=prior?.revision??0;
      if(!integer(revision+1))return stop('STALE');
      if(request.kind==='prepare'){
        if(request.expectedRevision!==revision||active(prior,exact.fingerprint,scope))return stop('STALE');
        init.run(workspace,key,exact.fingerprint,JSON.stringify(scope));
        const pending:Candidate={id:randomUUID(),connectionId:key,expectedRevision:revision,
          fingerprint:exact.fingerprint,scope,expiresAt:options.now()+600000};
        if(stage.run(JSON.stringify(pending),workspace,key,revision).changes!==1)return stop('STALE');
      }else if(request.kind==='approve'){
        const pending=parse<Candidate>(prior?.pending);
        if(!pending||pending.id!==request.candidateId||pending.connectionId!==key||pending.fingerprint!==exact.fingerprint||
          !sameScope(pending.scope,scope)||pending.expectedRevision!==revision||pending.expiresAt<=options.now()||!still()||
          pending.expiresAt<=options.now())return stop('STALE');
        if(approve.run(exact.fingerprint,JSON.stringify(scope),workspace,key,revision,prior!.pending).changes!==1)return stop('STALE');
      }else{
        if(request.expectedRevision!==revision||!active(prior,exact.fingerprint,scope))return stop('STALE');
        if(disconnect.run(workspace,key,revision).changes!==1)return stop('STALE');
      }
      return read();
    });
  }
  return {read,command};
}

export function parseMcpFixtureCatalogEnvelope(value:unknown){
  if(!exact(value,['kind','operation'])||value.kind!=='mcp-fixture-catalog')return;
  return parseMcpFixtureReview(value.operation);
}
export interface McpFixtureCatalogOwnerPort{
  read():Promise<McpFixtureView>;
  command(value:McpReviewCommand,stillOwner:()=>boolean):Promise<McpFixtureView>;
}
