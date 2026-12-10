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
  readonly diagnosticKind?:'reasoning'|'summary';
  readonly observeReasoning?:(event:import('@victframework/contracts').AgentReasoningEvent)=>void;
}){
  const {source,route,resolveWorkspaceId}=options;
  const live=new AgentReasoningLiveHub<AgentReasoningScope>({authorize:same});
  const active=new Map<string,AgentReasoningScope>();
  const completed=new Map<string,{scope:AgentReasoningScope;displayKind:'reasoning'|'summary';text:string}>();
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
  const binding:MastraProviderSummaryBinding={source,route,resolveWorkspaceId,hub:{register(scope){
    if(resolveWorkspaceId(scope)!==scope.workspaceId||active.has(scope.streamId))return;
    const publisher=live.register(scope);
    if(!publisher)return;
    active.set(scope.streamId,Object.freeze({...scope}));
    wake(scope.streamId);
    const segments=new Map<string,{parts:string[];done:boolean}>();
    const allowed=options.diagnosticKind;
    let finished=false;
    return {publish(input){
      if(finished||!publisher.publish(input))return false;
      if(!allowed)return true;
      const parsed=parseAgentReasoningEvent(input);
      if(!parsed.ok||!same(scope,parsed.event))return true;
      const event=parsed.event;
      options.observeReasoning?.(event);
      if(event.kind==='reasoning.started'&&event.displayKind===allowed)
        segments.set(event.segmentId,{parts:[],done:false});
      else if(event.kind==='reasoning.delta'){
        const segment=segments.get(event.segmentId);
        if(segment&&!segment.done)segment.parts.push(event.delta);
      }else if(event.kind==='reasoning.ended'){
        const segment=segments.get(event.segmentId);
        if(segment&&event.outcome==='completed')segment.done=true;
        else segments.delete(event.segmentId);
      }
      return true;
    },finish(outcome){
      if(finished)return;
      finished=true;
      active.delete(scope.streamId);
      publisher.finish(outcome);
      if(outcome==='completed'&&allowed){
        const text=[...segments.values()].filter(part=>part.done).map(part=>part.parts.join('')).filter(text=>text.trim()).join('\n\n');
        if(text)completed.set(scope.streamId,{scope:Object.freeze({...scope}),displayKind:allowed,text});
      }
      segments.clear();
    }};
  }}};
  return {binding,takeSettled(turn:AgentTurnRecord){
    const item=completed.get(turn.streamId);
    if(!item||!same(item.scope,{...turn,workspaceId:item.scope.workspaceId}))return;
    completed.delete(turn.streamId);
    if(turn.status==='completed'&&resolveWorkspaceId(turn)===item.scope.workspaceId)return {displayKind:item.displayKind,text:item.text};
  },async subscribe(turn:AgentTurnRecord,signal:AbortSignal){
    if(signal.aborted||turn.admission?.providerId!==route.provider||turn.admission?.modelId!==route.model)return;
    const workspaceId=resolveWorkspaceId(turn);
    if(!workspaceId)return;
    const scope={workspaceId,actorId:turn.actorId,turnId:turn.turnId,threadId:turn.threadId,streamId:turn.streamId};
    // A subscriber can see the admitted turn before executor registration.
    // Wait only for the current browser connection's registered scope, never for old text.
    await whenRegistered(scope.streamId,signal);
    const registered=active.get(scope.streamId);
    if(signal.aborted||!registered||!same(scope,registered))return;
    const subscription=await live.subscribe(scope,scope.streamId,signal);
    if(subscription)return {scope,subscription};
  }};
}
