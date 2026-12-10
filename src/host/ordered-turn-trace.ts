import type { AgentReasoningScope,AgentReasoningEvent } from '@victframework/contracts';
import type { AgentStreamHub } from '@victframework/runtime';

type OrderedPublication=Parameters<AgentStreamHub['publish']>[0];
type Scope=Omit<AgentReasoningScope,'workspaceId'>;
type ToolStep='requested'|'started'|'awaiting_approval'|'completed'|'failed';
export type TracePart =
  | {readonly id:string;readonly kind:'text';readonly text:string}
  | {readonly id:string;readonly kind:'thinking';readonly displayKind:'reasoning'|'summary';readonly segmentIds:readonly string[];readonly text:string;readonly state:'running'|'completed'|'failed'}
  | {readonly id:string;readonly kind:'tool';readonly step:ToolStep;readonly toolCallId:string;readonly title:string};
type Input =
  | {kind:'text';delta:string}
  | {kind:'start';segmentId:string;displayKind:'reasoning'|'summary'}
  | {kind:'delta';segmentId:string;delta:string}
  | {kind:'end';segmentId:string;outcome:'completed'|'cancelled'|'interrupted'}
  | {kind:'tool';toolCallId:string;title:string;step:ToolStep};
type Slot={event:Input;accepted:boolean};
const scopeEqual=(a:Scope,b:Scope)=>a.actorId===b.actorId&&a.threadId===b.threadId&&a.turnId===b.turnId&&a.streamId===b.streamId;

/** Observation at source, never inferred from snapshot arrival or prose. */
export function createOrderedTurnTrace(){
  const listeners=new Set<()=>void>();
  const changed=()=>{for(const callback of listeners)try{callback();}catch{/* Observer only. */}};
  const active=new Map<string,{scope:Scope;slots:Slot[]}>();
  const scoped=(scope:Scope)=>{const trace=active.get(scope.streamId);return trace&&scopeEqual(scope,trace.scope)?trace:undefined;};
  function project(scope:Scope,slots:readonly Slot[],includeApprovedText:boolean){
    const parts:TracePart[]=[];
    const segments=new Map<string,{index:number;active:boolean;hasText?:boolean}>();
    const id=(i:number)=>scope.turnId+':trace:'+i;
    for(const [seq,slot] of slots.entries()){
      // Never show an event later than an unresolved publication.
      if(!slot.accepted)break;
      const x=slot.event;
      const last=parts.at(-1);
      if(x.kind==='text'){
        if(last?.kind==='text')parts[parts.length-1]={...last,text:last.text+x.delta};
        else parts.push({id:id(seq),kind:'text',text:x.delta});
      }else if(x.kind==='tool'){
        parts.push({id:id(seq),kind:'tool',step:x.step,toolCallId:x.toolCallId,title:x.title});
      }else if(x.kind==='start'){
        if(segments.has(x.segmentId))continue;
        const previous=last?.kind==='thinking'&&last.displayKind===x.displayKind?last:undefined;
        if(previous)parts[parts.length-1]={...previous,state:'running',segmentIds:[...previous.segmentIds,x.segmentId]};
        else parts.push({id:id(seq),kind:'thinking',state:'running',displayKind:x.displayKind,segmentIds:[x.segmentId],text:''});
        segments.set(x.segmentId,{index:parts.length-1,active:true});
      }else{
        const entry=segments.get(x.segmentId);
        const block=entry&&parts[entry.index];
        if(!entry?.active||block?.kind!=='thinking')continue;
        if(x.kind==='delta'&&includeApprovedText){
          const hasPrevious=block.segmentIds.indexOf(x.segmentId)>0;
          const priorText=entry.hasText;
          parts[entry.index]={...block,text:block.text+(hasPrevious&&!priorText&&block.text?'\n\n':'')+x.delta};
          entry.hasText=true;
        }else if(x.kind==='end'){
          entry.active=false;
          if(block.segmentIds.every(key=>!segments.get(key)?.active))
            parts[entry.index]={...block,state:x.outcome==='completed'?'completed':'failed'};
        }
      }
    }
    return parts;
  }
  return {
    subscribe(callback:()=>void){listeners.add(callback);return ()=>listeners.delete(callback);},
    begin(scope:Scope){active.set(scope.streamId,{scope:Object.freeze({...scope}),slots:[]});},
    reason(event:AgentReasoningEvent){
      const trace=scoped(event);if(!trace)return;
      switch(event.kind){
        case 'reasoning.started':trace.slots.push({accepted:true,event:{kind:'start',segmentId:event.segmentId,displayKind:event.displayKind}});break;
        case 'reasoning.delta':trace.slots.push({accepted:true,event:{kind:'delta',segmentId:event.segmentId,delta:event.delta}});break;
        case 'reasoning.ended':trace.slots.push({accepted:true,event:{kind:'end',segmentId:event.segmentId,outcome:event.outcome}});break;
      }
      if(event.kind!=='reasoning.delta')changed();
    },
    reserve(raw:OrderedPublication){
      const trace=scoped(raw);if(!trace)return;
      let event:Input;
      switch(raw.kind){
        case 'text.delta':event={kind:'text',delta:raw.delta};break;
        case 'tool.requested':case 'tool.started':case 'tool.awaiting_approval':case 'tool.completed':case 'tool.failed':
          event={kind:'tool',toolCallId:raw.toolCallId,title:raw.toolName,step:raw.kind.slice(5) as ToolStep};break;
        default:return;
      }
      const slot={accepted:false,event};trace.slots.push(slot);
      return (accepted:boolean)=>{
        if(accepted)slot.accepted=true;
        else {const index=trace.slots.indexOf(slot);if(index!==-1)trace.slots.splice(index,1);}
        changed();
      };
    },
    live(scope:Scope){const item=scoped(scope);return item?project(scope,item.slots,false):undefined;},
    take(scope:Scope,completed:boolean){
      const item=scoped(scope);if(!item)return;
      active.delete(scope.streamId);
      if(completed)return project(scope,item.slots,true).filter(part=>part.kind!=='thinking'||part.state==='completed'&&part.text.trim());
    },
  };
}
