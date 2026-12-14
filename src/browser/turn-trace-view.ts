import type {ConversationEvent} from '@victframework/ui-ai-svelte';
import type {TracePart} from '../host/ordered-turn-trace.ts';

const toolLabels: Readonly<Record<string,string>> = {
  'tori_builder_prepare':'Prepare extension',
  'tori_scene-review_card_offer':'Offer a Scene Review card',
  search_skills:'Find skills',
  load_skill:'Load skill',
  skill_read:'Read skill reference',
};

const toolStates = {
  requested:'pending', started:'running', awaiting_approval:'pending', completed:'completed', failed:'failed',
} as const;

function humanize(name:string){
  const text=name.replace(/[._-]+/g,' ').trim();
  return text ? text[0].toUpperCase()+text.slice(1) : 'Tool';
}

function callLabel(name:string){
  const generated=/^tori_([a-z0-9-]+)-[a-f0-9]{32}_save$/.exec(name);
  return Object.hasOwn(toolLabels,name) ? toolLabels[name] :
    generated ? 'Save '+humanize(generated[1])+' entry' : humanize(name);
}

export function traceEvents(parts:readonly TracePart[],liveText?:(ids:readonly string[])=>string):ConversationEvent[]{
  const events:ConversationEvent[]=[];
  const called=new Set<string>();
  const diagnostics:string[]=[];
  let firstCallId:string|undefined;
  for(const part of parts){
    if(part.kind==='text'){
      events.push({kind:'text',id:part.id,text:part.text});
      diagnostics.push('Assistant text');
    }else if(part.kind==='thinking'){
      const id=part.id+':thinking',title=part.displayKind==='summary'?'Thinking summary':'Thinking';
      events.push({kind:'activity',id,activity:{id,title,state:part.state,detail:liveText?liveText(part.segmentIds):part.text}});
      diagnostics.push(title);
    }else{
      diagnostics.push(part.title+' · '+part.step+' ('+part.toolCallId+')');
      if(called.has(part.toolCallId))continue;
      called.add(part.toolCallId);
      firstCallId??=part.id;
      const id=part.id+':tool-call';
      events.push({kind:'activity',id,activity:{id,title:callLabel(part.title),state:toolStates[part.step]}});
    }
  }
  if(firstCallId){
    const id=firstCallId+':diagnostics';
    events.push({kind:'activity',id,activity:{id,title:'Response details',state:'completed',detail:diagnostics.join('\n')}});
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
