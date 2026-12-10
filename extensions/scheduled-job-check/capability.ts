import {defineCapability,defineContract} from '@victframework/sdk';
import type {Stage02OccurrenceObservation} from '../../src/host/stage02-schedule-journal.ts';
import type {RegisteredContribution} from '../../src/extensions/index.ts';

export const scheduledJobCheckId='tori.scheduled-job-check';
export const scheduledJobCheckRevision='1';
export const scheduledJobCheckActionId=scheduledJobCheckId+'.run';
export const scheduledJobCheckCapabilityId=scheduledJobCheckId+'.inspect';
export const scheduledJobCheckWorkflowId=scheduledJobCheckId+'.workflow';
export const scheduledJobCheckScheduleId=scheduledJobCheckId+'.schedule';
export const scheduledJobCheckPermission=scheduledJobCheckId+'.execute';
export const scheduledJobCheckTickPermission=scheduledJobCheckId+'.tick';
export const scheduledJobCheckProducer=Object.freeze({id:scheduledJobCheckId+'.local-clock',revision:scheduledJobCheckRevision});
export const scheduledJobCheckGrant='workspace.schedule-status.read:'+scheduledJobCheckId;
const contractRef=scheduledJobCheckId+'.input-result@1';

const issueKinds=['missed','not-completed','not-dispatched','claimed-uncertain'] as const;
const knownNoDispatchCodes=['NATIVE_SCHEDULE_DENIED','NATIVE_SCHEDULE_STALE','NATIVE_SCHEDULE_WINDOW'] as const;
type IssueKind=typeof issueKinds[number];
type NoDispatchCode=typeof knownNoDispatchCodes[number];
export type ScheduledJobCheckIssue=Readonly<{
  /** Stable per schedule + UTC occurrence; scope deduplication by workspace in the host. */
  key:string;
  scheduleId:string;
  scheduledAt:string;
}> & (Readonly<{kind:'missed'}> |
      Readonly<{kind:'not-completed';runId:string}> |
      Readonly<{kind:'claimed-uncertain';occurrenceKey:string}> |
      Readonly<{kind:'not-dispatched';code:NoDispatchCode}>);
export type ScheduledJobCheckResult=Readonly<{
  status:'quiet'|'attention';
  /** Missing policy is incomplete evidence, not a failure or successful job. */
  coverage:'observed'|'partial';
  issues:readonly ScheduledJobCheckIssue[];
}>;
export type ScheduledJobObservation=Readonly<{
  scheduleId:string;
  scheduledAt:string;
  observation:Stage02OccurrenceObservation;
}>;

/** This reader must be bound by the trusted host to one authorized workspace. */
export type ScheduledJobCheckReader=()=>Promise<readonly ScheduledJobObservation[]>|readonly ScheduledJobObservation[];
type RunInput=Readonly<Record<string,never>>|Readonly<{
  occurrenceKey:string;
  scheduledAt:string;
  scheduleId:string;
  scheduleRevision:string;
}>;

function plain(value:unknown):Record<string,unknown>|undefined {
  if(value===null||typeof value!=='object'||Array.isArray(value)||
    (Object.getPrototypeOf(value)!==null&&Object.getPrototypeOf(value)!==Object.prototype))return;
  const keys=Reflect.ownKeys(value);
  const copy=Object.create(null) as Record<string,unknown>;
  for(const key of keys){
    const field=Object.getOwnPropertyDescriptor(value,key);
    if(typeof key!=='string'||!field||!field.enumerable||!('value' in field))return;
    copy[key]=field.value;
  }
  return copy;
}
function hasExact(row:Record<string,unknown>,keys:readonly string[]){
  return Object.keys(row).length===keys.length&&keys.every(key=>Object.hasOwn(row,key));
}
function utc(value:unknown):value is string{
  if(typeof value!=='string'||!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.000Z$/u.test(value))return false;
  const millis=Date.parse(value);
  return Number.isSafeInteger(millis)&&millis>=0&&new Date(millis).toISOString()===value;
}
const safeId=(value:unknown):value is string=>typeof value==='string'&&/^[a-zA-Z0-9_:@.-]{1,192}$/u.test(value)&&value!=='.'&&value!=='..';
const nativeKey=(value:unknown):value is string=>typeof value==='string'&&/^ns1_[a-f0-9]{64}$/u.test(value);
const jobKey=(scheduleId:string,scheduledAt:string)=>JSON.stringify([scheduleId,scheduledAt]);
const invalid={ok:false as const,issues:[{code:'invalid_type' as const,path:'(root)',message:'Invalid schedule metadata.'}]};
const occurrenceInputFields=['occurrenceKey','scheduledAt','scheduleId','scheduleRevision'] as const;

export const scheduledJobCheckInput=defineContract<RunInput>({
  id:scheduledJobCheckId+'.input',revision:scheduledJobCheckRevision,
  expected:'Run now or this extension’s admitted schedule occurrence',
  parse(value){
    const row=plain(value);
    if(!row)return invalid;
    if(!Object.keys(row).length)return {ok:true,value:Object.freeze({})};
    if(!hasExact(row,occurrenceInputFields)||row.scheduleId!==scheduledJobCheckScheduleId||
      row.scheduleRevision!==scheduledJobCheckRevision||!nativeKey(row.occurrenceKey)||!utc(row.scheduledAt))return invalid;
    return {ok:true,value:Object.freeze({scheduleId:row.scheduleId,scheduleRevision:row.scheduleRevision,
      occurrenceKey:row.occurrenceKey,scheduledAt:row.scheduledAt})};
  },
});

function parseIssue(value:unknown):ScheduledJobCheckIssue|undefined{
  const row=plain(value);
  if(!row||!safeId(row.scheduleId)||!utc(row.scheduledAt)||row.key!==jobKey(row.scheduleId,row.scheduledAt))return;
  const base={key:row.key,scheduleId:row.scheduleId,scheduledAt:row.scheduledAt};
  const fields=['key','scheduleId','scheduledAt','kind'];
  switch(row.kind){
    case 'missed':
      if(hasExact(row,fields))return Object.freeze({...base,kind:row.kind});
      break;
    case 'not-completed':
      if(hasExact(row,[...fields,'runId'])&&safeId(row.runId))return Object.freeze({...base,kind:row.kind,runId:row.runId});
      break;
    case 'claimed-uncertain':
      if(hasExact(row,[...fields,'occurrenceKey'])&&nativeKey(row.occurrenceKey))
        return Object.freeze({...base,kind:row.kind,occurrenceKey:row.occurrenceKey});
      break;
    case 'not-dispatched':
      if(hasExact(row,[...fields,'code'])&&knownNoDispatchCodes.includes(row.code as NoDispatchCode))
        return Object.freeze({...base,kind:row.kind,code:row.code as NoDispatchCode});
      break;
    default:
      return;
  }
}
export const scheduledJobCheckOutput=defineContract<ScheduledJobCheckResult>({
  id:scheduledJobCheckId+'.result',revision:scheduledJobCheckRevision,
  expected:'A read-only list of distinct, scoped occurrence issues',
  parse(value){
    const row=plain(value);
    if(!row||!hasExact(row,['status','coverage','issues'])||
      (row.coverage!=='observed'&&row.coverage!=='partial')||!Array.isArray(row.issues))return invalid;
    const issues:ScheduledJobCheckIssue[]=[];
    const seen=new Set<string>();
    for(const entry of row.issues){
      const issue=parseIssue(entry);
      if(!issue||!issueKinds.includes(issue.kind)||seen.has(issue.key))return invalid;
      seen.add(issue.key);issues.push(issue);
    }
    const status=issues.length?'attention':'quiet';
    return row.status===status?
      {ok:true,value:Object.freeze({status,coverage:row.coverage,issues:Object.freeze(issues)})}:invalid;
  },
});

/**
 * The adapter observes already-established records and never tries to claim,
 * dispatch, retry, or mutate a job. It does not choose which workspace or
 * schedule is entitled to a read. Input fields cannot influence the reader.
 */
export function createScheduledJobCheckCapability(options:Readonly<{readWorkspaceOccurrences:ScheduledJobCheckReader}>){
  const read=options.readWorkspaceOccurrences;
  return defineCapability({
    id:scheduledJobCheckCapabilityId,revision:scheduledJobCheckRevision,effect:'read',
    permissions:[scheduledJobCheckPermission],input:scheduledJobCheckInput,output:scheduledJobCheckOutput,
    async invoke(value){
      if(!scheduledJobCheckInput.parse(value).ok)throw new Error('TORI_JOB_CHECK_INPUT_INVALID');
      const rows=await read();
      const issues=new Map<string,ScheduledJobCheckIssue>();
      const seen=new Map<string,string>();
      let coverage:ScheduledJobCheckResult['coverage']='observed';
      for(const row of rows){
        if(!safeId(row.scheduleId)||!utc(row.scheduledAt))throw new Error('TORI_JOB_CHECK_EVIDENCE_INVALID');
        if(row.scheduleId===scheduledJobCheckScheduleId)continue;
        const key=jobKey(row.scheduleId,row.scheduledAt);
        const base={key,scheduleId:row.scheduleId,scheduledAt:row.scheduledAt};
        const observation=row.observation;
        if(!plain(observation))throw new Error('TORI_JOB_CHECK_EVIDENCE_INVALID');
        let raw:object|undefined;
        switch(observation.state){
          case 'missed': raw={...base,kind:observation.state};break;
          case 'not-completed': raw={...base,kind:observation.state,runId:observation.receipt.runId};break;
          case 'not-dispatched': raw={...base,kind:observation.state,code:observation.code};break;
          case 'claimed-uncertain': raw={...base,kind:observation.state,occurrenceKey:observation.occurrenceKey};break;
          case 'policy-unknown': coverage='partial';break;
          case 'completed':
          case 'paused':
          case 'window-open':
          case 'upcoming':
            break;
          default: throw new Error('TORI_JOB_CHECK_EVIDENCE_INVALID');
        }
        const claim=JSON.stringify(raw??{state:observation.state});
        const prior=seen.get(key);
        if(prior&&prior!==claim)throw new Error('TORI_JOB_CHECK_EVIDENCE_CONFLICT');
        seen.set(key,claim);
        if(raw){
          const issue=parseIssue(raw);
          if(!issue)throw new Error('TORI_JOB_CHECK_EVIDENCE_INVALID');
          issues.set(key,issue);
        }
      }
      const ordered=[...issues.values()].sort((a,b)=>a.scheduledAt<b.scheduledAt?-1:
        a.scheduledAt>b.scheduledAt?1:a.scheduleId<b.scheduleId?-1:a.scheduleId>b.scheduleId?1:0);
      return Object.freeze({status:ordered.length?'attention':'quiet',coverage,issues:Object.freeze(ordered)});
    },
  });
}

/** Pass resolved implementation digests supplied by the trusted host, never the package. */
export function scheduledJobCheckBindings(implementationDigest:string):readonly RegisteredContribution[]{
  const exact={extensionId:scheduledJobCheckId,revision:scheduledJobCheckRevision,contract:contractRef,
    effect:'read',scope:'workspace' as const,implementationDigest};
  return Object.freeze([
    Object.freeze({...exact,kind:'capability' as const,id:scheduledJobCheckCapabilityId,implementation:scheduledJobCheckId+'.native@1'}),
    Object.freeze({...exact,kind:'action' as const,id:scheduledJobCheckActionId,implementation:scheduledJobCheckId+'.native-action@1'}),
    Object.freeze({...exact,kind:'workflow' as const,id:scheduledJobCheckWorkflowId,implementation:scheduledJobCheckId+'.native-workflow@1'}),
    Object.freeze({...exact,kind:'schedule' as const,id:scheduledJobCheckScheduleId,implementation:scheduledJobCheckId+'.native-schedule@1'}),
  ]);
}
