import {createHash,randomUUID} from 'node:crypto';
import {assertActorScope,changeSetOperationIdentity,type AuthenticatedActorContext,type ApplicationReleaseRecord,
  type ChangeSetOperation,type ChangeSetRecord,type ControlPlaneStore} from '@victframework/runtime';
import type {ControlPlaneService} from '@victframework/control';

type Json = null | boolean | number | string | readonly Json[] | {readonly [key:string]:Json};
export type Release = Pick<ApplicationReleaseRecord,'applicationId'|'applicationVersion'|'releaseVersion'|
  'activationBinding'|'rendererIdentity'|'componentRegistryIdentity'|'dataAdapterIdentity'>;
export type Occurrence = Readonly<{release:string;occurrence:number}>;
export type Reference = Readonly<{candidateId:string;revision:string;kind:'install'|'rollback'}>;
export type Candidate = Readonly<{snapshot: Reference & {base:Occurrence;[key:string]:Json};release:Release}>;
export type Stage04Review=Readonly<{id:string;reference:Reference;hash:string;digest:string;
  validation:string;simulation:string;expiresAt:number}>;
type Native = Pick<ControlPlaneService,'publishRelease'|'propose'|'executeChangeSetCheck'|'attachValidationEvidence'|
  'attachSimulationEvidence'|'get'|'decide'|'commit'>;
type Store = Pick<ControlPlaneStore,'getControlRun'|'getRelease'|'listReleaseSelections'|'listOperationReceipts'|'listChangeSetApprovals'>;
export type Stage04OperatorOptions = Readonly<{
  appId:string; native:Native; store:Store; builder:AuthenticatedActorContext; installer:AuthenticatedActorContext;
  now():number; approvalValidityMs:number; fence:ReturnType<typeof createStage04MutationFence>;
  readCandidate(reference:Reference):Promise<Candidate|undefined>;
  readEvidence(reference:Reference):Promise<string|undefined>;
  readAuthority(candidate:Candidate):Promise<Json|undefined>;
  beforeSelection?():void;
  mount(release:Release,occurrence:number):Promise<void>;
  isOwner(actor:AuthenticatedActorContext):boolean;
}>;
function fail(code:string):never { throw new Error('TORI_STAGE04_'+code); }
function canonical(value:Json):string {
  if(value===null || typeof value==='boolean' || typeof value==='string')return JSON.stringify(value);
  if(typeof value==='number'){if(!Number.isFinite(value))fail('INVALID_JSON');return JSON.stringify(value);}
  if(Array.isArray(value))return '['+value.map(canonical).join(',')+']';
  if(!value || typeof value!=='object'||![null,Object.prototype].includes(Object.getPrototypeOf(value)))fail('INVALID_JSON');
  return '{'+Object.keys(value).sort().map(key=>JSON.stringify(key)+':'+canonical((value as Record<string,Json>)[key]!)).join(',')+'}';
}
const hash=(value:Json)=>'sha256:'+createHash('sha256').update(canonical(value)).digest('hex');
const releaseFields = ['applicationId','applicationVersion','releaseVersion','activationBinding','rendererIdentity','componentRegistryIdentity','dataAdapterIdentity'] as const;
const captureRelease=(value:Release):Release=>Object.fromEntries(releaseFields.map(key=>[key,value[key]])) as Release;
const operation=(release:Release,kind:Reference['kind']):ChangeSetOperation=>kind==='install'
  ?{kind:'select-release',applicationId:release.applicationId,releaseVersion:release.releaseVersion}
  :{kind:'rollback-release',applicationId:release.applicationId,targetReleaseVersion:release.releaseVersion};
const rationale=(hash:string)=>'Tori Stage 4 reviewed envelope '+hash;
const same=(a:unknown,b:unknown)=>canonical(a as Json)===canonical(b as Json);

/** Single trusted host only. Every authority mutation affecting the mounted
 * capability, and its broker effect path, must take the same fence. */
export function createStage04MutationFence(){
  let tail=Promise.resolve();
  return Object.freeze({async run<T>(work:()=>Promise<T>|T):Promise<T>{
    const prior=tail;let release!:()=>void;
    tail=new Promise<void>(resolve=>{release=resolve;});
    await prior;try{return await work();}finally{release();}
  }});
}

export function openStage04Operator(options:Stage04OperatorOptions){
  const {native,store,appId,builder,installer,fence}=options;
  async function candidate(ref:Reference){
    const raw=await options.readCandidate(ref);
    if(!raw)fail('CANDIDATE');
    const snapshot=JSON.parse(canonical(raw.snapshot)) as Candidate['snapshot'], release=captureRelease(raw.release);
    if(snapshot.candidateId!==ref.candidateId || snapshot.revision!==ref.revision ||
      snapshot.kind!==ref.kind || release.applicationId!==appId ||
      !Number.isSafeInteger(snapshot.base.occurrence)||snapshot.base.occurrence<1||
      release.releaseVersion===snapshot.base.release)fail('CANDIDATE');
    return {snapshot,release};
  }
  async function seal(c:Candidate,expiresAt:number){
    const independentEvidence=await options.readEvidence(c.snapshot);
    const authority=await options.readAuthority(c);
    if(!independentEvidence||!/^sha256:[0-9a-f]{64}$/.test(independentEvidence)||authority===undefined)
      fail('AUTHORITY_OR_EVIDENCE');
    return hash({protocol:'tori.stage04.operator@1',snapshot:c.snapshot,release:c.release,independentEvidence,authority,expiresAt});
  }
  async function published(release:Release){
    const row=await store.getRelease(release.releaseVersion);
    if(!row||!same(captureRelease(row),release))fail('UNPUBLISHED');
  }
  async function inspect(opId?:string){
    const rows=await store.listReleaseSelections(appId);
    const current=rows.reduce<(typeof rows)[number]|undefined>((max,row)=>!max||row.selectionRevision>max.selectionRevision?row:max,undefined);
    return {current,matched:opId?rows.find(row=>row.operationId===opId):undefined};
  }
  async function assertBase(expected:Occurrence){
    const {current}=await inspect();
    if(current?.releaseVersion!==expected.release||current?.selectionRevision!==expected.occurrence)fail('STALE');
  }
  async function binding(row:ChangeSetRecord,review:Stage04Review){
    if(row.authorActorId!==builder.actorId||row.contentHash!==review.hash||row.expiresAt!==review.expiresAt||
       row.riskClass!=='medium'||row.requiredApproverCount!==1||row.rationale!==rationale(review.digest)||
       row.base.kind!=='release'||row.base.subjectId!==appId||row.operations.length!==1||
       row.validation?.runId!==review.validation||row.simulation?.runId!==review.simulation)fail('CHANGED_REVIEW');
    const action=row.operations[0]!;
    if(action.kind!==(review.reference.kind==='install'?'select-release':'rollback-release'))fail('CHANGED_REVIEW');
    const opId=changeSetOperationIdentity({changesetId:row.changesetId,contentHash:row.contentHash,operationIndex:0,operation:action});
    for(const [kind,runId] of [['validation',review.validation],['simulation',review.simulation]] as const){
      const run=await store.getControlRun(runId);
      if(run?.kind!==kind||run.outcome!=='passed'||run.contentHash!==row.contentHash||
         run.changesetId!==row.changesetId||!same(run.base,row.base)||!same(run.operations,row.operations)||
         (kind==='simulation'&&(run.detail?.operations.length!==1||
          run.detail.operations[0]?.operationDigest!==opId||run.detail.operations[0]?.outcome!=='applied')))fail('CHANGED_REVIEW');
    }
    return opId;
  }
  async function receipt(review:Stage04Review,opId:string){
    const rows=await store.listOperationReceipts(review.id);
    return rows.some(r=>r.operationIndex===0&&r.operationDigest===opId&&r.state==='applied');
  }
  async function ownerDecision(actor:AuthenticatedActorContext,review:Stage04Review){
    const rows=await store.listChangeSetApprovals(review.id);
    return rows.some(r=>r.contentHash===review.hash&&r.approverActorId===actor.actorId&&r.decision==='approved');
  }
  return Object.freeze({
    async prepare(input:Reference){
      const reference={candidateId:input.candidateId,revision:input.revision,kind:input.kind};
      return fence.run(async()=>{
        const checked=await candidate(reference);
        const {snapshot,release}=checked;
        await assertBase(snapshot.base);
        const expiresAt=options.now()+options.approvalValidityMs;
        if(!Number.isSafeInteger(expiresAt)||expiresAt<=options.now())fail('EXPIRY');
        const digest=await seal(checked,expiresAt);
        // Release publication is immutable, including its native timestamp.
        // Re-review may bind a new authority/evidence envelope to the same
        // exact release without attempting a second publication.
        if(reference.kind==='install'&&!await store.getRelease(release.releaseVersion))
          await native.publishRelease(installer,release);
        await published(release);
        const changesetId=randomUUID();
        const row=await native.propose(builder,{changesetId,base:{kind:'release',subjectId:appId,
          expectedVersion:snapshot.base.release,expectedSelectionRevision:snapshot.base.occurrence},
          operations:[operation(release,reference.kind)],rationale:rationale(digest),
          riskClass:'medium',requiredApproverCount:1,expiresAt});
        const v=await native.executeChangeSetCheck(builder,{changesetId,kind:'validation'});
        const s=await native.executeChangeSetCheck(builder,{changesetId,kind:'simulation'});
        if(v.outcome!=='passed'||s.outcome!=='passed')fail('NATIVE_CHECK');
        await native.attachValidationEvidence(builder,{changesetId,runId:v.runId});
        const bound=await native.attachSimulationEvidence(builder,{changesetId,runId:s.runId});
        const review={id:changesetId,reference,hash:row.contentHash,digest,validation:v.runId,simulation:s.runId,expiresAt};
        await binding(bound,review);
        return {review,snapshot,release};
      });
    },
    async approve(actor:AuthenticatedActorContext,input:Stage04Review){
      if(!options.isOwner(actor)||actor.actorId===builder.actorId||actor.actorId===installer.actorId)fail('OWNER_REQUIRED');
      assertActorScope(actor,'changeset.approve');
      const review=JSON.parse(canonical(input as unknown as Json)) as Stage04Review;
      return fence.run(async()=>{
        const row=await native.get(builder,review.id);
        if(!row)fail('CHANGED_REVIEW');
        const opId=await binding(row,review);
        if(row.status!=='draft'&&!await ownerDecision(actor,review))fail('OWNER_REQUIRED');
        const before=await inspect(opId);
        if(before.matched&&before.matched.selectionRevision!==before.current?.selectionRevision){
          if(row.status!=='committed'||!await receipt(review,opId))fail('RECOVERY_REQUIRED');
          return {status:'historical' as const,release:before.matched.releaseVersion,occurrence:before.matched.selectionRevision,opId};
        }
        const checked=await candidate(review.reference);
        const {snapshot,release}=checked;
        const recheck=async()=>{
          if((!before.matched&&options.now()>=review.expiresAt)||
             await seal(await candidate(review.reference),review.expiresAt)!==review.digest)fail('CHANGED_REVIEW');
          if(!before.matched)await assertBase(snapshot.base);
        };
        if(!same(operation(release,review.reference.kind),row.operations[0])||
          snapshot.base.release!==row.base.expectedVersion||snapshot.base.occurrence!==row.base.expectedSelectionRevision)
          fail('CHANGED_REVIEW');
        await recheck();
        await published(release);
        options.beforeSelection?.();
        if(row.status==='draft'){
          const {decision}=await native.decide(actor,{changesetId:review.id,decision:'approved'});
          if(decision.contentHash!==review.hash||decision.approverActorId!==actor.actorId)fail('OWNER_REQUIRED');
        }else if(!['approved','applying','committed'].includes(row.status))fail('CHANGED_REVIEW');
        if(!await ownerDecision(actor,review))fail('OWNER_REQUIRED');
        await recheck();
        const result=await native.commit(installer,{changesetId:review.id});
        const after=await inspect(opId);
        const selected=after.matched;
        if(result.record.status!=='committed'||!await receipt(review,opId)||!selected||selected.releaseVersion!==release.releaseVersion)
          fail('RECOVERY_REQUIRED');
        const matched={release:selected.releaseVersion,occurrence:selected.selectionRevision,opId};
        if(selected.selectionRevision!==after.current?.selectionRevision)return {status:'historical' as const,...matched};
        try{await options.mount(release,selected.selectionRevision);}
        catch{return {status:'selected-unavailable' as const,...matched};}
        return {status:'ready' as const,...matched};
      });
    }
  });
}
