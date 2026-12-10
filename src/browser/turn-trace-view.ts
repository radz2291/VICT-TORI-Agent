import type {ConversationEvent} from '@victframework/ui-ai-svelte';
import type {TracePart} from '../host/ordered-turn-trace.ts';

export function traceEvents(parts:readonly TracePart[],liveText?:(ids:readonly string[])=>string):ConversationEvent[]{
  return parts.map(part=>{
    if(part.kind==='text')return {kind:'text',id:part.id,text:part.text};
    if(part.kind==='thinking'){
      const id=part.id+':thinking';
      return {kind:'activity',id,activity:{id,title:part.displayKind==='summary'?'Thinking summary':'Thinking',
        state:part.state,detail:liveText?liveText(part.segmentIds):part.text}};
    }
    const suffix={requested:'requested',started:'started',awaiting_approval:'waiting for approval',completed:'returned',failed:'failed'}[part.step];
    const state={requested:'pending',started:'running',awaiting_approval:'pending',completed:'completed',failed:'failed'}[part.step] as 'pending'|'running'|'completed'|'failed';
    return {kind:'activity',id:part.id,activity:{id:part.id,title:part.title+' · '+suffix,state,
      detail:'Tool call '+part.toolCallId+'. Raw request and result are not available in this trace.'}};
  });
}

export function presentTrace(data:string,rows:ReadonlyMap<string,readonly ConversationEvent[]>):string{
  if(!rows.size)return data;
  try{
    const wire=JSON.parse(data);
    if(wire.version!==1||!Array.isArray(wire.messages))return data;
    const messages=wire.messages.map((row:{id:string;role:string})=>{
      const events=row.role==='assistant'?rows.get(row.id):undefined;
      return events?.length?{...row,events}:row;
    });
    return JSON.stringify({...wire,messages});
  }catch{return data;}
}
