import type {NativeChatModelAdmission} from './native-fixture.ts';
import {AsyncLocalStorage} from 'node:async_hooks';
import {randomUUID} from 'node:crypto';
import {createNativeScheduleRunner,currentNativeScheduleTick,
  type NativeActionRequest,type NativeActionResult,type NativeScheduleDeclaration,type NativeScheduleTick,
} from '@victframework/application';
import {
  DAILY_BRIEF,createDailyBriefCapability,dailyBriefOutput,type ActivityWindow,type DailyBriefActivity,
  type DailyBriefModelRequest,
} from '../../extensions/daily-brief/daily-brief.ts';
import {
  createScheduledJobCheckCapability,scheduledJobCheckOutput,scheduledJobCheckActionId,scheduledJobCheckId,
  scheduledJobCheckPermission,type ScheduledJobObservation,
} from '../../extensions/scheduled-job-check/capability.ts';
import type {Stage02Activity} from '../browser/stage02-port.ts';
import {Stage02Error} from './stage02-http.ts';
import type {Stage02Selection} from './stage02-environment.ts';
import type {openStage02ScheduleJournal} from './stage02-schedule-journal.ts';

type Journal=ReturnType<typeof openStage02ScheduleJournal>;
type HostSnapshot=Readonly<{generation:string;releaseVersion:string;assembly?:{schedules:readonly NativeScheduleDeclaration[]}}>;
type RawHost=Readonly<{
  current:()=>HostSnapshot|undefined;
  dispatch(request:NativeActionRequest,context:unknown):Promise<NativeActionResult>;
}>;
type Selected=Readonly<{selection:Stage02Selection;generation:string;workspaceId:string;appId:string;host:RawHost}>;
type Entry=Readonly<{id:string;actionId:string;permission:string}>;
const entries:readonly Entry[]=[
  {id:DAILY_BRIEF.id,actionId:DAILY_BRIEF.actionId,permission:DAILY_BRIEF.executePermission},
  {id:scheduledJobCheckId,actionId:scheduledJobCheckActionId,permission:scheduledJobCheckPermission},
];
type Source='settings'|'chat'|'schedule';
type Scope=Readonly<{
  active:Selected;entry:Entry;source:Source;actorId:string;policyEpoch:number|undefined;tick?:NativeScheduleTick;signal?:AbortSignal;chatModel?:NativeChatModelAdmission;requestId:string;
}>;

type Inputs=Readonly<{
  now:()=>Date;
  journal:Journal;
  // Must read the authoritative current native mount + selected occurrence.
  current():Selected|undefined;
  // Trusted host policies: exact live grant + admitted actor/context, not from a DTO.
  canDispatch(scope:Scope):Promise<boolean>;
  policyEpoch(extensionId:string):number|undefined;
  activity(workspaceId:string,window:ActivityWindow,signal?:AbortSignal):Promise<readonly DailyBriefActivity[]>;
  summarize(scope:Scope,request:DailyBriefModelRequest,runId:string,authorizes:()=>Promise<boolean>,signal?:AbortSignal):Promise<{text:string}>;
  recordActivity(workspaceId:string,row:Stage02Activity):void;
  // Re-read only the workspace's expected eligible occurrences.
  readWorkspaceOccurrences(scope:Scope):readonly ScheduledJobObservation[]|Promise<readonly ScheduledJobObservation[]>;
}>;

const entryByAction=(action:string)=>entries.find(row=>row.actionId===action);
const scheduleScope=(a:Selected,s:NativeScheduleDeclaration)=>({appId:a.appId,workspaceId:a.workspaceId,scheduleId:s.id});

function sameMount(left:Selected,right:Selected){
  return left.workspaceId===right.workspaceId&&left.appId===right.appId&&left.generation===right.generation&&
    left.selection.releaseVersion===right.selection.releaseVersion&&left.selection.occurrence===right.selection.occurrence;
}
/** One trusted app boundary around VICT's native host. No local run or
 * selection authority. The clock only proposes; VICT claims and dispatches. */
export function createStage02Dispatch(options:Inputs){
  const scoped=new AsyncLocalStorage<Scope>();
  const valid=new WeakSet<Scope>();
  let queued=false;
  const currentScope=(scope:Scope)=>{
    const mounted=options.current();
    return !scope.signal?.aborted&&!!mounted&&sameMount(scope.active,mounted)&&valid.has(scope)&&
      scope.policyEpoch===options.policyEpoch(scope.entry.id);
  };
  const matches=async(scope:Scope)=>currentScope(scope)&&await options.canDispatch(scope)&&
    (scope.source!=='chat'||!!scope.chatModel&&await scope.chatModel.authorizes())&&currentScope(scope);
  function sameInput(request:unknown,scope:Scope){
    if(!request||typeof request!=='object'||Array.isArray(request))return false;
    const input=request as Record<string,unknown>;
    if(scope.source!=='schedule')return Object.keys(input).length===0;
    const tick=scope.tick!;
    return Object.keys(input).length===4&&input.scheduledAt===tick.scheduledAt&&input.scheduleId===tick.scheduleId&&
      input.scheduleRevision===tick.scheduleRevision&&typeof input.occurrenceKey==='string'&&/^ns1_[0-9a-f]{64}$/.test(input.occurrenceKey);
  }
  function enter<T>(scope:Scope,operation:()=>Promise<T>){
    valid.add(scope);
    return scoped.run(scope,()=>operation()).finally(()=>valid.delete(scope));
  }
  async function authorizeDispatch(input:{request:NativeActionRequest;context:unknown;selectionRevision:number;releaseVersion:string}){
    const scope=scoped.getStore(),req=input.request;
    if(!scope||scope!==input.context||scope.entry.actionId!==req.actionId||
      req.generation!==scope.active.generation||input.releaseVersion!==scope.active.selection.releaseVersion||
      input.selectionRevision!==scope.active.selection.occurrence||!sameInput(req.input,scope)||!await matches(scope)){
      return;
    }
    return {actor:scope.actorId,permissions:[scope.entry.permission]};
  }
  const brief=createDailyBriefCapability({
    async openAuthorizedScope({request,runId,signal:capabilitySignal}){
      const scope=scoped.getStore();
      if(!scope||scope.entry.id!==DAILY_BRIEF.id||!sameInput(request,scope)||!await matches(scope))return;
      const authorizes=async(signal?:AbortSignal)=>!capabilitySignal?.aborted&&!signal?.aborted&&
        await matches(scope)&&!capabilitySignal?.aborted&&!signal?.aborted;
      return {workspaceId:scope.active.workspaceId,now:options.now,assertCurrent:()=>authorizes(),
        async readActivity(window,signal){
          signal?.throwIfAborted();
          if(!await authorizes(signal))throw new Stage02Error('DENIED');
          return options.activity(scope.active.workspaceId,window,signal);
        },
        async summarize(request,signal){
          signal?.throwIfAborted();
          if(!await authorizes(signal))throw new Stage02Error('DENIED');
          return options.summarize(scope,request,runId,()=>authorizes(signal),signal);
        },
      };
    },
  });
  const check=createScheduledJobCheckCapability({
    async readWorkspaceOccurrences(){
      const scope=scoped.getStore();
      if(!scope||scope.entry.id!==scheduledJobCheckId||!await matches(scope))throw new Stage02Error('DENIED');
      const rows=await options.readWorkspaceOccurrences(scope);
      if(!await matches(scope))throw new Stage02Error('DENIED');
      return rows;
    },
  });

  function observe(scope:Scope,result:NativeActionResult){
    if(!result.ok||!result.receipt)return;
    const r=result.receipt;
    if(r.generation!==scope.active.generation||r.releaseVersion!==scope.active.selection.releaseVersion||
      r.actionId!==scope.entry.actionId||r.runStatus!=='completed'||!r.runId)return;
    const at=options.now().toISOString();
    if(scope.entry.id===DAILY_BRIEF.id){
      const parsed=dailyBriefOutput.parse(result.value);
      if(!parsed.ok)return;
      options.recordActivity(scope.active.workspaceId,{id:'brief-'+r.runId,title:'Daily Brief',at,status:'completed',
        detail:parsed.value.brief,runId:r.runId});
    }else{
      const parsed=scheduledJobCheckOutput.parse(result.value);
      if(!parsed.ok)return;
      options.recordActivity(scope.active.workspaceId,{id:'check-'+r.runId,title:'Scheduled Job Check',at,status:'completed',runId:r.runId});
      for(const issue of parsed.value.issues){
        options.recordActivity(scope.active.workspaceId,{id:'job-'+issue.key,title:'Scheduled job needs attention',at,
          status:issue.kind==='missed'?'missed':issue.kind==='claimed-uncertain'?'uncertain':'failed',
          detail:issue.scheduleId+' • '+issue.scheduledAt+(issue.kind==='claimed-uncertain'?' • outcome not confirmed':''),
          ...('runId' in issue?{runId:issue.runId}:{})});
      }
    }
  }
  async function run(extensionId:string,actorId:string,source:'settings'|'chat',signal?:AbortSignal,chatModel?:NativeChatModelAdmission){
    const active=options.current(),entry=entries.find(x=>x.id===extensionId);
    if(!active||!entry)throw new Stage02Error('DENIED');
    const scope:Scope={active,entry,actorId,source,policyEpoch:options.policyEpoch(entry.id),signal,chatModel,requestId:randomUUID()};
    return enter(scope,async()=>{
      if(!await matches(scope))throw new Stage02Error('DENIED');
      const outcome=await active.host.dispatch({actionId:entry.actionId,generation:active.generation,input:{}},scope);
      if(!outcome.ok)throw new Stage02Error('UNAVAILABLE');
      if(!await matches(scope))throw new Stage02Error('DENIED');
      observe(scope,outcome);
      return outcome;
    });
  }
  async function tickOnce(actorId:string){
    if(queued)return;
    queued=true;
    try{
      const active=options.current(),assembled=active?.host.current();
      if(!active||!assembled||assembled.generation!==active.generation)return;
      for(const schedule of assembled.assembly?.schedules??[]){
        const entry=entryByAction(schedule.actionId),now=options.now();
        const tick=currentNativeScheduleTick(active.generation,schedule,now);
        if(!entry||!tick)continue;
        const journalScope=scheduleScope(active,schedule);
        if(options.journal.policyAt(journalScope,schedule,tick.scheduledAt)!=='enabled'||
          options.journal.policyAt(journalScope,schedule,now.toISOString())!=='enabled')continue;
        const scope:Scope={active,entry,actorId,source:'schedule',policyEpoch:options.policyEpoch(entry.id),tick,requestId:randomUUID()};
        await enter(scope,async()=>{
          const runner=createNativeScheduleRunner({host:active.host,claimStore:options.journal.claimStore(journalScope),
            now:options.now,authorizeTick:async identity=>identity===scope&&await matches(scope)?
              {producer:schedule.producer,permissions:[schedule.permission],dispatchContext:scope}:undefined});
          const result=await runner.tick(tick,scope);
          options.journal.recordOutcome(journalScope,schedule,tick,result);
          if(result.ok&&await matches(scope))observe(scope,result.result);
        });
      }
    }finally{queued=false;}
  }
  return {authorizeDispatch,capabilities:[brief,check] as const,run,tickOnce};
}
