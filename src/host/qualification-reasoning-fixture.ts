import { setTimeout as delay } from 'node:timers/promises';
import { AGENT_REASONING_SCHEMA, type AgentReasoningPayload, type AgentReasoningScope } from '@victframework/contracts';
import { AgentReasoningLiveHub } from '@victframework/runtime';
import type { WorkspaceRuntime } from './workspace-projection.ts';

/** Explicit browser qualification only. Never attach this to a real provider. */
export function withSyntheticBrowserReasoning(runtime:WorkspaceRuntime):WorkspaceRuntime {
  const liveHub=new AgentReasoningLiveHub<{actorId:string;threadId:string;turnId:string}>({
    authorize:(principal,scope)=>principal.actorId===scope.actorId &&
      principal.threadId===scope.threadId && principal.turnId===scope.turnId,
  });
  const runs=new Map<string,{scope:AgentReasoningScope;controller:AbortController;sessionId:string;
    publisher:NonNullable<ReturnType<typeof liveHub.register>>;started:boolean}>();
  const finish=(id:string, outcome:'completed'|'interrupted'|'cancelled')=>{
    const fixture=runs.get(id);
    if(!fixture)return;
    runs.delete(id);
    fixture.controller.abort();
    fixture.publisher.finish(outcome);
  };
  return {
    agents:runtime.agents,hub:runtime.hub,
    sessions:()=>runtime.sessions(),history:id=>runtime.history(id),
    async start(sessionId,text,request){
      const result=await runtime.start(sessionId,text,request);
      const {turn}=result;
      const scope={actorId:turn.actorId,threadId:turn.threadId,turnId:turn.turnId,streamId:turn.streamId,
        workspaceId:'tori.synthetic.qualification'};
      const publisher=liveHub.register(scope);
      if(publisher) {
        runs.set(turn.turnId,{scope,publisher,controller:new AbortController(),sessionId,started:false});
        void result.outcomePromise.then(
          settled=>finish(turn.turnId,settled.status==='cancelled'?'cancelled':settled.status==='completed'?'completed':'interrupted'),
          ()=>finish(turn.turnId,'interrupted'),
        );
      }
      return result;
    },
    async stop(sessionId,turnId){
      if(runs.get(turnId)?.sessionId===sessionId)finish(turnId,'cancelled');
      return runtime.stop(sessionId,turnId);
    },
    async subscribeReasoning(turn,signal){
      const fixture=runs.get(turn.turnId);
      if(!fixture||fixture.scope.threadId!==turn.threadId||fixture.scope.streamId!==turn.streamId)return;
      const {scope,controller,publisher}=fixture;
      const subscription=await liveHub.subscribe(turn,scope.streamId,signal);
      if(!subscription)return;
      if(!fixture.started){
        fixture.started=true;
        const segmentId='synthetic-summary';
        let seq=0;
        const publish=(event:AgentReasoningPayload)=>publisher.publish({...scope,
          schema:AGENT_REASONING_SCHEMA,seq:++seq,...event});
        void(async()=>{
          try{
            const signal=controller.signal;
            if(!publish({kind:'reasoning.started',segmentId,displayKind:'summary'}))return;
            await delay(250,undefined,{signal});
            if(!publish({kind:'reasoning.delta',segmentId,delta:'Synthetic summary for browser qualification.'}))return;
            await delay(800,undefined,{signal});
            if(!publish({kind:'reasoning.delta',segmentId,delta:' This is not model reasoning.'}))return;
            publish({kind:'reasoning.ended',segmentId,outcome:'completed'});
          }catch{/* The authoritative turn can end or cancel before the fixture finishes. */}
        })();
      }
      return {scope,subscription};
    },
  };
}
