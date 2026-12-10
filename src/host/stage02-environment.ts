import {randomUUID} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import type {AuthenticatedActorContext,ApplicationReleaseRecord} from '@victframework/runtime';
import type {ControlPlaneService} from '@victframework/control';
import type {Stage02Activity,Stage02Candidate,Stage02Entry,Stage02Intent,Stage02Port,Stage02View} from '../browser/stage02-port.ts';
import {Stage02Error} from './stage02-http.ts';
import {proposeExtensionRelease} from './extension-release-proposal.ts';

type Release=Pick<ApplicationReleaseRecord,'applicationId'|'applicationVersion'|'releaseVersion'|
  'activationBinding'|'rendererIdentity'|'componentRegistryIdentity'|'dataAdapterIdentity'>;
export type SelectedStage02Package=Readonly<{id:string;version:string}>;
export type Stage02Selection=Readonly<{releaseVersion:string;occurrence:number}>;
type Offered=Readonly<Pick<Stage02Entry,'id'|'version'|'title'|'description'|'scheduleLabel'|'access'>&{guardedCandidate?:true}>;
type Pending=Readonly<{public:Stage02Candidate;packages:readonly SelectedStage02Package[];changesetId:string}>;
type Prepared=Readonly<{release:Release;lockDigest:string}>;
type ActivityRow=Readonly<{sequence:number;payload:string}>;
type Projected=Readonly<{mounted:boolean;paused:readonly string[]}>;
type Options=Readonly<{
  file:string;
  appId:string;
  catalog:readonly Offered[];
  operator:Pick<ControlPlaneService,'publishRelease'|'propose'|'executeChangeSetCheck'|'attachValidationEvidence'|
    'attachSimulationEvidence'|'decide'|'commit'|'decline'|'get'>;
  beforeApproval?():Promise<void>;
  afterPolicyChange?(extensionId:string,enabled:boolean):Promise<void>;
  readNativeSelection():Promise<Stage02Selection|undefined>;
  readPublishedRelease(releaseVersion:string):Promise<ApplicationReleaseRecord|undefined>;
  // Source/compiler only. Must not publish or dispatch.
  prepare(packages:readonly SelectedStage02Package[]):Promise<Prepared>;
  // Mount/reconcile only the already committed current VICT selection. Never selects.
  mount(selection:Stage02Selection,packages:readonly SelectedStage02Package[]):Promise<void>;
  project(selection:Stage02Selection):Promise<Projected|undefined>;
  changeSchedule(selection:Stage02Selection,id:string,paused:boolean):Promise<void>;
  run(selection:Stage02Selection,id:string):Promise<void>;
  builder:AuthenticatedActorContext;
  owner:AuthenticatedActorContext;
  installer:AuthenticatedActorContext;
  now():number;
  approvalValidityMs:number;
  /** Stage 4 opt-in owner product port shares its authority fence with these mutations. */
  mutationFence?:Readonly<{run<T>(work:()=>Promise<T>|T):Promise<T>}>;
}>;

/** A one-workspace owner-facing extension controller. VICT owns all release
 * selection and run authority. This store contains only presentation revision,
 * metadata for immutable install artifacts, and scoped observed Activity. */
export function openStage02Environment(options:Options):Stage02Port&{
  recordActivity(activity:Stage02Activity):void;
  extensionEnabled(id:string,at?:number):boolean;
  extensionEpoch(id:string):number|undefined;
  bootstrap():Promise<void>;
  registerStagedOffer(offer:Offered):void;
  stagePackageSet(input:Prepared,packages:readonly SelectedStage02Package[]):void;
  listReleasePackages(releaseVersion:string):readonly SelectedStage02Package[]|undefined;
  close():void;
}{
  const db=new DatabaseSync(options.file);
  db.exec(`
    CREATE TABLE IF NOT EXISTS stage02_ui (key INTEGER PRIMARY KEY CHECK(key=1), revision INTEGER NOT NULL, pending TEXT);
    INSERT OR IGNORE INTO stage02_ui(key,revision,pending) VALUES (1,0,NULL);
    CREATE TABLE IF NOT EXISTS stage02_package_set (release TEXT PRIMARY KEY NOT NULL, composition TEXT NOT NULL, packages TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS stage02_extension_policy (
      sequence INTEGER PRIMARY KEY, extension_id TEXT NOT NULL, effective_ms INTEGER NOT NULL,
      enabled INTEGER NOT NULL CHECK(enabled IN (0,1))
    );
    CREATE INDEX IF NOT EXISTS stage02_extension_policy_lookup ON stage02_extension_policy(extension_id,effective_ms,sequence);
    CREATE TABLE IF NOT EXISTS stage02_activity (sequence INTEGER PRIMARY KEY, event_id TEXT NOT NULL UNIQUE, payload TEXT NOT NULL);
  `);
  const metadata=()=>db.prepare('SELECT revision,pending FROM stage02_ui WHERE key=1').get() as
    {revision:number;pending:string|null};
  const pending=()=>{const value=metadata().pending;return value?JSON.parse(value) as Pending:undefined;};
  const advance=(item?:Pending)=>db.prepare('UPDATE stage02_ui SET revision=revision+1,pending=? WHERE key=1')
    .run(item?JSON.stringify(item):null);
  const offerings=new Map<string,Offered[]>();
  function addOffer(item:Offered){
    const group=offerings.get(item.id)??[];
    if(group.some(x=>x.version===item.version))throw new Stage02Error('INVALID');
    group.push(item);
    offerings.set(item.id,group);
  }
  for(const item of options.catalog)addOffer(item);
  async function selected(){
    const current=await options.readNativeSelection();
    if(!current)return {current,packages:[] as readonly SelectedStage02Package[]};
    const row=db.prepare('SELECT composition,packages FROM stage02_package_set WHERE release=?')
      .get(current.releaseVersion) as {composition:string;packages:string}|undefined;
    const record=await options.readPublishedRelease(current.releaseVersion);
    if(!row||!record||record.applicationId!==options.appId||record.activationBinding!==row.composition)
      throw new Stage02Error('UNAVAILABLE');
    return {current,packages:JSON.parse(row.packages) as readonly SelectedStage02Package[]};
  }
  function packageList(next:readonly SelectedStage02Package[]):string{
    return JSON.stringify([...next].sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0));
  }
  const readPolicy=db.prepare('SELECT enabled FROM stage02_extension_policy WHERE extension_id=? AND effective_ms<=? ORDER BY effective_ms DESC,sequence DESC LIMIT 1');
  const readCurrentPolicy=db.prepare('SELECT sequence,enabled FROM stage02_extension_policy WHERE extension_id=? ORDER BY sequence DESC LIMIT 1');
  function extensionEnabled(id:string,at?:number):boolean{
    if(!offerings.has(id)||(at!==undefined&&!Number.isSafeInteger(at)))return false;
    const row=at===undefined?readCurrentPolicy.get(id):readPolicy.get(id,at);
    return row?.enabled!==0;
  }
  function extensionEpoch(id:string):number|undefined{
    if(!offerings.has(id))return;
    const row=readCurrentPolicy.get(id) as {sequence:number;enabled:number}|undefined;
    return row?.enabled===0?undefined:row?.sequence??0;
  }
  const insertPolicy=db.prepare('INSERT INTO stage02_extension_policy(extension_id,effective_ms,enabled) VALUES (?,?,?)');
  function writePolicy(id:string,enabled:boolean){insertPolicy.run(id,options.now(),enabled?1:0);}
  function changePolicy(id:string,enabled:boolean,item?:Pending){
    db.exec('BEGIN IMMEDIATE');
    try{writePolicy(id,enabled);advance(item);db.exec('COMMIT');}
    catch(error){db.exec('ROLLBACK');throw error;}
  }
  async function read():Promise<Stage02View>{
    const {current,packages}=await selected();
    const live=current?await options.project(current):undefined;
    const item=pending();
    const entries:Stage02Entry[]=[];
    for(const [id,available] of offerings){
      const active=packages.find(p=>p.id===id);
      const currentVersion=available.find(p=>p.version===active?.version);
      const newest=available.at(-1)!; // Trusted catalog supplied by the host in qualified order.
      if(!active&&newest.guardedCandidate)continue;
      const {guardedCandidate:_,...display}=currentVersion??available[0]!;
      entries.push({...display,
        ...(currentVersion&&!newest.guardedCandidate&&newest.version!==currentVersion.version?{upgradeVersion:newest.version}:{}),
        state:!active?'available':!currentVersion||!live?.mounted?'unavailable':!extensionEnabled(id)?'disabled':live.paused.includes(id)?'paused':'enabled'});
    }
    const items=db.prepare('SELECT sequence,payload FROM stage02_activity ORDER BY sequence DESC').all() as unknown as ActivityRow[];
    return {revision:metadata().revision,entries,...(item?{candidate:item.public}:{}),
      activity:items.map(row=>JSON.parse(row.payload) as Stage02Activity)};
  }
  function listReleasePackages(releaseVersion:string):readonly SelectedStage02Package[]|undefined{
    const row=db.prepare('SELECT packages FROM stage02_package_set WHERE release=?').get(releaseVersion) as {packages:string}|undefined;
    return row?JSON.parse(row.packages) as readonly SelectedStage02Package[]:undefined;
  }
  function stagePackageSet(candidate:Prepared,packages:readonly SelectedStage02Package[]){
    const bytes=packageList(packages);
    const result=db.prepare('INSERT OR IGNORE INTO stage02_package_set VALUES (?,?,?)').run(
      candidate.release.releaseVersion,candidate.release.activationBinding,bytes);
    if(result.changes===0){
      const prior=db.prepare('SELECT composition,packages FROM stage02_package_set WHERE release=?')
        .get(candidate.release.releaseVersion);
      if(prior?.composition!==candidate.release.activationBinding||prior.packages!==bytes)throw new Stage02Error('UNAVAILABLE');
    }
  }
  let working=false;
  function derive(packages:readonly SelectedStage02Package[],intent:Extract<Stage02Intent,{kind:'prepare'}>){
    const active=packages.find(row=>row.id===intent.extensionId);
    const offers=offerings.get(intent.extensionId);
    if(!offers?.length||offers.some(offer=>offer.guardedCandidate))throw new Stage02Error('INVALID');
    const entry=intent.action==='remove'?offers.find(x=>x.version===active?.version):
      intent.action==='enable'?offers[0]:offers.at(-1);
    if(!entry || (intent.action==='enable'?!!active:!active) ||
      (intent.action==='upgrade'&&entry.version===active?.version))throw new Stage02Error('STALE');
    const rest=packages.filter(p=>p.id!==intent.extensionId);
    return {entry,next:intent.action==='remove'?rest:[...rest,{id:entry.id,version:entry.version}]};
  }
  async function command(intent:Stage02Intent):Promise<Stage02View>{
    if(working)throw new Stage02Error('BUSY');
    working=true;
    try{
      const before=metadata();
      if(intent.expectedRevision!==before.revision)throw new Stage02Error('STALE');
      const {current,packages}=await selected();
      const p=pending();
      if(intent.kind==='prepare'){
        if(p)throw new Stage02Error('BUSY');
        const {entry,next}=derive(packages,intent);
        const candidate=await options.prepare(next);
        if(candidate.release.applicationId!==options.appId||candidate.release.releaseVersion===current?.releaseVersion)
          throw new Stage02Error('UNAVAILABLE');
        // The exact trusted compiler candidate can be staged, but not selected,
        // before owner approval. An old selected release keeps serving.
        await options.operator.publishRelease(options.installer,candidate.release);
        stagePackageSet(candidate,next);
        const changesetId=randomUUID();
        await proposeExtensionRelease({operator:options.operator,durable:{getRelease:options.readPublishedRelease},
          builder:options.builder,candidate:{release:candidate.release,expected:{release:current?.releaseVersion??'none',
            occurrence:current?.occurrence??'none'}},changesetId,expiresAt:options.now()+options.approvalValidityMs});
        const v=await options.operator.executeChangeSetCheck(options.builder,{changesetId,kind:'validation'});
        const s=await options.operator.executeChangeSetCheck(options.builder,{changesetId,kind:'simulation'});
        if(v.outcome!=='passed'||s.outcome!=='passed')throw new Stage02Error('UNAVAILABLE');
        await options.operator.attachValidationEvidence(options.builder,{changesetId,runId:v.runId});
        await options.operator.attachSimulationEvidence(options.builder,{changesetId,runId:s.runId});
        advance({public:{id:changesetId,extensionId:entry.id,title:entry.title,version:entry.version,action:intent.action,
          releaseVersion:candidate.release.releaseVersion,lockDigest:candidate.lockDigest,access:entry.access},packages:next,changesetId});
      }else if(intent.kind==='approve'||intent.kind==='withdraw'){
        if(!p||p.public.id!==intent.candidateId)throw new Stage02Error('STALE');
        const change=await options.operator.get(options.builder,p.changesetId);
        if(!change)throw new Stage02Error('UNAVAILABLE');
        if(intent.kind==='withdraw'){
          if(change.status==='draft')await options.operator.decline(options.owner,{changesetId:p.changesetId});
          else if(change.status!=='declined'&&change.status!=='expired')throw new Stage02Error('STALE');
          advance();
        }else{
          await options.beforeApproval?.();
          if(change.status==='draft')await options.operator.decide(options.owner,{changesetId:p.changesetId,decision:'approved'});
          const result=await options.operator.commit(options.installer,{changesetId:p.changesetId});
          const accepted=await options.readNativeSelection();
          if(result.record.status!=='committed'||accepted?.releaseVersion!==p.public.releaseVersion)
            throw new Stage02Error('STALE');
          // No second active pointer. Browser can retry same approval to attempt
          // mounting current exact chosen source after an interruption.
          await options.mount(accepted,p.packages);
          if(p.public.action==='enable')changePolicy(p.public.extensionId,true);else advance();
        }
      }else if('extensionId' in intent){
        if(!current||!packages.some(x=>x.id===intent.extensionId)||!(await options.project(current))?.mounted)
          throw new Stage02Error('DENIED');
        const enabled=extensionEnabled(intent.extensionId);
        if(intent.kind==='disable'||intent.kind==='reenable'){
          if(p)throw new Stage02Error('BUSY');
          if(enabled===(intent.kind==='reenable'))throw new Stage02Error('STALE');
          const next=intent.kind==='reenable';
          changePolicy(intent.extensionId,next);
          // Authority is already fenced in durable policy. Cleanup cannot
          // roll back the owner's selected state or authorize another effect.
          await options.afterPolicyChange?.(intent.extensionId,next).catch(()=>undefined);
        }else if(!enabled)throw new Stage02Error('DENIED');
        else if(intent.kind==='run')await options.run(current,intent.extensionId);
        else{
          await options.changeSchedule(current,intent.extensionId,intent.kind==='pause');
          advance(p);
        }
      }
      return await read();
    }finally{working=false;}
  }
  return {
    registerStagedOffer(offer){if(!options.mutationFence||!offer.guardedCandidate)throw new Stage02Error('DENIED');addOffer(offer);},
    stagePackageSet,listReleasePackages,
    read,command:intent=>options.mutationFence?options.mutationFence.run(()=>command(intent)):command(intent),
    extensionEnabled,extensionEpoch,
    async bootstrap(){
      const {current,packages}=await selected();
      if(current)await options.mount(current,packages);
    },
    recordActivity(activity){
      const payload=JSON.stringify(activity);
      db.prepare('INSERT OR IGNORE INTO stage02_activity(event_id,payload) VALUES (?,?)').run(activity.id,payload);
    },
    close(){db.close();},
  };
}
