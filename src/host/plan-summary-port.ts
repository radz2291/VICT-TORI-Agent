import {parseAgentReasoningEvent,type AgentReasoningScope} from '@victframework/contracts';
import type { MastraProviderSummaryBinding } from '@victframework/mastra';
import { AgentReasoningLiveHub, type AgentTurnRecord } from '@victframework/runtime';

type TrustedTurn = Omit<AgentReasoningScope,'workspaceId'>;
type ResolveWorkspace = (turn:TrustedTurn)=>string|undefined;
const same=(a:AgentReasoningScope,b:AgentReasoningScope)=>
  a.actorId===b.actorId&&a.threadId===b.threadId&&a.turnId===b.turnId&&
  a.streamId===b.streamId&&a.workspaceId===b.workspaceId;

/** The existing VICT sideband only; never attach this to the chat ledger or snapshots. */
export function createPlanSummaryPort(options:{
  readonly source:MastraProviderSummaryBinding['source'];
  readonly route:MastraProviderSummaryBinding['route'];
  readonly resolveWorkspaceId:ResolveWorkspace;
  readonly displayKind?:'reasoning'|'summary';
  readonly diagnosticKind?:'reasoning'|'summary';
  /** Authentic per-session selection/authority revision; an unavailable configured revision revokes the scope. */
  readonly resolveScopeRevision?:(scope:AgentReasoningScope)=>string|undefined;
  readonly observeReasoning?:(event:import('@victframework/contracts').AgentReasoningEvent)=>void;
}){
  const {source,route,resolveWorkspaceId}=options;
  if(options.displayKind&&options.diagnosticKind&&options.displayKind!==options.diagnosticKind)throw Error('TORI_DISPLAY_KIND_SCOPE_CONFLICT');
  const live=new AgentReasoningLiveHub<AgentReasoningScope>({authorize:same});
  type AuthorizedScope=Readonly<{scope:AgentReasoningScope;revision:string|undefined}>;
  const active=new Map<string,AuthorizedScope>();
  const completed=new Map<string,{authorized:AuthorizedScope;displayKind:'reasoning'|'summary';text:string}>();
  function matchesTurn(scope:AgentReasoningScope,turn:TrustedTurn){
    return scope.actorId===turn.actorId&&scope.threadId===turn.threadId&&scope.turnId===turn.turnId&&scope.streamId===turn.streamId;
  }
  function isCurrent(authorized:AuthorizedScope){
    try{
      return resolveWorkspaceId(authorized.scope)===authorized.scope.workspaceId&&
        (!options.resolveScopeRevision||
          authorized.revision!==undefined&&options.resolveScopeRevision(authorized.scope)===authorized.revision);
    }catch{return false;}
  }
  const waiting=new Map<string,Set<()=>void>>();
  function wake(streamId:string){
    const readers=waiting.get(streamId);
    waiting.delete(streamId);
    for(const ready of readers??[])ready();
  }
  function whenRegistered(streamId:string,signal:AbortSignal){
    if(active.has(streamId)||signal.aborted)return Promise.resolve();
    return new Promise<void>(resolve=>{
      const readers=waiting.get(streamId)??new Set<()=>void>();
      const done=()=>{
        signal.removeEventListener('abort',done);
        readers.delete(done);
        if(!readers.size&&waiting.get(streamId)===readers)waiting.delete(streamId);
        resolve();
      };
      readers.add(done);waiting.set(streamId,readers);
      signal.addEventListener('abort',done,{once:true});
      if(signal.aborted)done();
    });
  }
  const binding:MastraProviderSummaryBinding={source,route,resolveWorkspaceId,hub:{register(input){
    const scope=Object.freeze({...input});
    let revision:string|undefined;
    try{revision=options.resolveScopeRevision?.(scope);}catch{return;}
    const authorized=Object.freeze({scope,revision});
    if(!isCurrent(authorized)||active.has(scope.streamId)||completed.has(scope.streamId))return;
    const offered=live.register(scope);
    if(!offered)return;
    const publisher=offered;
    active.set(scope.streamId,authorized);
    wake(scope.streamId);
    const segments=new Map<string,{parts:string[];done:boolean}>();
    // The exact qualified summary route is the default; native display is explicit.
    const allowed=options.displayKind??options.diagnosticKind??'summary';
    const retain=options.diagnosticKind!==undefined;
    const used=new Set<string>();
    let finished=false;
    function finish(outcome:Parameters<typeof publisher.finish>[0]){
      if(finished)return;
      finished=true;
      active.delete(scope.streamId);
      const current=isCurrent(authorized);
      publisher.finish(current?outcome:'cancelled');
      if(current&&outcome==='completed'&&retain){
        const text=[...segments.values()].filter(part=>part.done).map(part=>part.parts.join('')).filter(text=>text.trim()).join('\n\n');
        if(text)completed.set(scope.streamId,{authorized,displayKind:allowed,text});
      }
      segments.clear();
    }
    return {publish(input){
      if(finished)return false;
      if(!isCurrent(authorized)){finish('cancelled');return false;}
      const parsed=parseAgentReasoningEvent(input);
      if(!parsed.ok||!same(scope,parsed.event))return false;
      const event=parsed.event;
      if(event.kind==='reasoning.started'){
        if(event.displayKind!==allowed||used.has(event.segmentId))return false;
      }else if(event.kind==='reasoning.delta'||event.kind==='reasoning.ended'){
        const segment=segments.get(event.segmentId);
        if(!segment||segment.done)return false;
      }
      if(!publisher.publish(input))return false;
      if(retain)options.observeReasoning?.(event);
      if(event.kind==='reasoning.started'){
        used.add(event.segmentId);
        segments.set(event.segmentId,{parts:[],done:false});
      }else if(event.kind==='reasoning.delta'){
        if(retain)segments.get(event.segmentId)!.parts.push(event.delta);
      }else if(event.kind==='reasoning.ended'){
        if(event.outcome==='completed')segments.get(event.segmentId)!.done=true;
        else segments.delete(event.segmentId);
      }
      return true;
    },finish};
  }}};
  return {binding,takeSettled(turn:AgentTurnRecord){
    if(turn.admission?.providerId!==route.provider||turn.admission?.modelId!==route.model)return;
    const item=completed.get(turn.streamId);
    if(!item||!matchesTurn(item.authorized.scope,turn))return;
    completed.delete(turn.streamId);
    if(turn.status==='completed'&&isCurrent(item.authorized)&&resolveWorkspaceId(turn)===item.authorized.scope.workspaceId)
      return {displayKind:item.displayKind,text:item.text};
  },async subscribe(turn:AgentTurnRecord,signal:AbortSignal){
    if(signal.aborted||turn.admission?.providerId!==route.provider||turn.admission?.modelId!==route.model)return;
    const workspaceId=resolveWorkspaceId(turn);
    if(!workspaceId)return;
    const scope={workspaceId,actorId:turn.actorId,turnId:turn.turnId,threadId:turn.threadId,streamId:turn.streamId};
    // A subscriber can see the admitted turn before executor registration.
    // Wait only for the current browser connection's registered scope, never for old text.
    await whenRegistered(scope.streamId,signal);
    const registered=active.get(scope.streamId);
    if(signal.aborted||!registered||!same(scope,registered.scope)||!isCurrent(registered))return;
    const subscription=await live.subscribe(scope,scope.streamId,signal);
    if(subscription){
      if(!isCurrent(registered)){subscription.close();return;}
      return {scope,subscription:{
        continuity:subscription.continuity,events:subscription.events,
        mayWrite:(frame:Parameters<typeof subscription.mayWrite>[0])=>{
          if(isCurrent(registered))return subscription.mayWrite(frame);
          subscription.close();return false;
        },
        close:()=>subscription.close(),
      }};
    }
  }};
}
