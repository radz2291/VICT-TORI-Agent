import type { AgentReasoningScope } from '@victframework/contracts';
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
}){
  const {source,route,resolveWorkspaceId}=options;
  const live=new AgentReasoningLiveHub<AgentReasoningScope>({authorize:same});
  const active=new Map<string,AgentReasoningScope>();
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
    return {publish:publisher.publish,finish(outcome){
      active.delete(scope.streamId);
      publisher.finish(outcome);
    }};
  }}};
  return {binding,async subscribe(turn:AgentTurnRecord,signal:AbortSignal){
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
