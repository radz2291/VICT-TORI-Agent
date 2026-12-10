import { parseAgentReasoningEvent } from '@victframework/contracts';
import type { AgentReasoningEvent, AgentReasoningScope } from '@victframework/contracts';
import type { AgentReasoningLiveSubscription } from '@victframework/runtime';

type Frame = AgentReasoningEvent;
export type BrowserReasoningFrame =
  | {readonly turnId:string;readonly kind:'unavailable'}
  | {readonly turnId:string;readonly kind:'start';readonly segmentId:string;readonly displayKind:'reasoning'|'summary'}
  | {readonly turnId:string;readonly kind:'delta';readonly segmentId:string;readonly text:string}
  | {readonly turnId:string;readonly kind:'end';readonly segmentId:string;readonly outcome:'completed'|'cancelled'|'interrupted'};

const keys = ['actorId','workspaceId','threadId','turnId','streamId'] as const;

function project(frame:Frame):BrowserReasoningFrame {
  const {turnId}=frame;
  switch(frame.kind){
    case 'reasoning.unavailable':return {turnId,kind:'unavailable'};
    case 'reasoning.started':return {turnId,kind:'start',segmentId:frame.segmentId,displayKind:frame.displayKind};
    case 'reasoning.delta':return {turnId,kind:'delta',segmentId:frame.segmentId,text:frame.delta};
    case 'reasoning.ended':return {turnId,kind:'end',segmentId:frame.segmentId,outcome:frame.outcome};
  }
}

/**
 * Per-connection live drain; no snapshots, replay cursor, or text buffers.
 * Attach only after the installed hub authorizes this exact actor and run.
 * A writer waiting on socket backpressure pauses this subscriber only.
 */
export async function drainBrowserReasoning(options:{
  readonly scope:AgentReasoningScope;
  readonly subscription:AgentReasoningLiveSubscription;
  readonly isCurrent:()=>boolean;
  readonly write:(frame:BrowserReasoningFrame)=>boolean|Promise<boolean>;
}):Promise<void> {
  const {scope,subscription,isCurrent,write}=options;
  const identity=Object.freeze({...scope});
  const segments=new Set<string>();
  let seen=0;
  try {
    if(!isCurrent()) return;
    if(subscription.continuity==='transient-not-replayed'){
      const written=write({turnId:identity.turnId,kind:'unavailable'});
      if(!(typeof written==='boolean'?written:await written))return;
    }
    for await (const frame of subscription.events) {
      const parsed=parseAgentReasoningEvent(frame);
      if(!isCurrent()) return;
      if(!parsed.ok || !keys.every(key=>parsed.event[key]===identity[key]) || parsed.event.seq<=seen) return;
      const event=parsed.event;
      seen=event.seq;
      if(!subscription.mayWrite(frame)) continue;
      if(event.kind==='reasoning.started') segments.add(event.segmentId);
      if(event.kind==='reasoning.delta' && !segments.has(event.segmentId)) continue;
      if(event.kind==='reasoning.ended' && !segments.delete(event.segmentId)) continue;
      const written=write(project(event));
      if(!(typeof written==='boolean'?written:await written))return;
    }
  } finally {subscription.close();}
}
