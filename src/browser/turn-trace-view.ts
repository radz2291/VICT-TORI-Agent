import type {ConversationEvent} from '@victframework/ui-ai-svelte';
import type {TracePart} from '../host/ordered-turn-trace.ts';

const labels:Readonly<Record<string,string>>=Object.freeze({
  'tori_scene-review_card_offer':'Offer a Scene Review card',
  search_skills:'Find skills',
  load_skill:'Load skill',
  skill_read:'Read skill reference',
});
const validName=(value:string)=>/^[A-Za-z0-9_.-]{1,128}$/.test(value);
function invocationLabel(name:string){
  if(Object.hasOwn(labels,name))return labels[name];
  const text=name.replace(/[._-]+/g,' ').trim();
  return text?text[0].toUpperCase()+text.slice(1):'Tool';
}

export function traceEvents(parts:readonly TracePart[],liveText?:(ids:readonly string[])=>string):ConversationEvent[]{
  const events:ConversationEvent[]=[];
  const called=new Set<string>();
  for(const part of parts){
    if(part.kind==='text'){
      const prior=events.at(-1);
      if(prior?.kind==='text')events[events.length-1]={...prior,text:prior.text+part.text};
      else events.push({kind:'text',id:part.id,text:part.text});
      continue;
    }
    if(part.kind==='thinking'){
      if(!liveText&&(part.state!=='completed'||!part.text.trim()))continue;
      const id=part.id+':thinking';
      events.push({kind:'activity',id,activity:{id,title:part.displayKind==='summary'?'Thinking summary':'Thinking',
        state:part.state,detail:liveText?liveText(part.segmentIds):part.text}});
      continue;
    }
    // The actual host approval control remains independent of this projection.
    // Milestones do not represent additional AI calls.
    if(part.step!=='requested'||called.has(part.toolCallId)||!validName(part.title))continue;
    called.add(part.toolCallId);
    const id=part.id+':tool-call';
    events.push({kind:'activity',id,activity:{id,title:invocationLabel(part.title),state:'completed'}});
  }
  return events;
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
