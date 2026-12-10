import type { BrowserReasoningFrame } from '../host/reasoning-browser-bridge.ts';

export type ReplyThinking = {readonly displayKind:'reasoning'|'summary'; readonly text:string; readonly interrupted?:true};

export type ReasoningView = {
  readonly turnId:string;
  readonly unavailable:boolean;
  readonly segment?:ReplyThinking & {readonly id:string;readonly title:string;readonly running:boolean;
    readonly interrupted?:true};
};

export function acceptReasoning(current:ReasoningView|undefined, turnId:string, frame:BrowserReasoningFrame):ReasoningView|undefined {
  if(frame.turnId!==turnId) return current;
  const same=current?.turnId===turnId?current:undefined;
  const unavailable=same?.unavailable??false;
  if(frame.kind==='unavailable')return {turnId,unavailable:true};
  if(frame.kind==='start'){
    if(same?.segment?.running)return same;
    return {turnId,unavailable,segment:{id:frame.segmentId,displayKind:frame.displayKind,
      title:frame.displayKind==='summary'?'Thinking summary':'Thinking',text:'',running:true}};
  }
  const segment=same?.segment;
  if(!segment?.running||segment.id!==frame.segmentId)return same;
  if(frame.kind==='end')return frame.outcome==='cancelled'?undefined:
    {turnId,unavailable,segment:{...segment,running:false,
      ...(frame.outcome==='interrupted'?{interrupted:true as const}:{})}};
  // The authorized upstream producer already applies its explicit segment safety bound.
  // Preserve all approved deltas exactly instead of clipping a second time in the browser.
  return {turnId,unavailable,segment:{...segment,text:segment.text+frame.text}};
}

/** Same-origin event parser. Do not cast arbitrary parsed JSON to a display frame. */
export function parseBrowserReasoning(raw:string):BrowserReasoningFrame|undefined {
  if(raw.length>32_768)return;
  try {
    const value:unknown=JSON.parse(raw);
    if(!value||typeof value!=='object'||Array.isArray(value))return;
    const row=value as Record<string,unknown>;
    const id=(v:unknown):v is string=>typeof v==='string'&&/^[a-zA-Z0-9._:-]{1,128}$/.test(v);
    const {turnId,kind,segmentId}=row;
    if(!id(turnId))return;
    const count=Object.keys(row).length;
    if(kind==='unavailable'&&count===2)return {turnId,kind};
    if(!id(segmentId)||count!==4)return;
    if(kind==='start'&&(row.displayKind==='reasoning'||row.displayKind==='summary'))
      return {turnId,kind,segmentId,displayKind:row.displayKind};
    if(kind==='delta'&&typeof row.text==='string'&&row.text.length>0&&row.text.length<=4096)
      return {turnId,kind,segmentId,text:row.text};
    if(kind==='end'&&(row.outcome==='completed'||row.outcome==='cancelled'||row.outcome==='interrupted'))
      return {turnId,kind,segmentId,outcome:row.outcome};
  }catch{/* Invalid event; never echo input. */}
}

/** Keep only the currently displayed run's approved Thinking in browser memory. */
export function reconcileReasoning(
  current:ReasoningView|undefined,
  sameSession:boolean,
  run:{readonly id:string;readonly phase:string}|undefined,
):ReasoningView|undefined {
  if(!sameSession||!current||!run||current.turnId!==run.id)return;
  if(run.phase==='running')return current;
  const segment=current.segment;
  if(run.phase==='completed'&&!current.unavailable&&segment?.text.trim()&&(!segment.interrupted||segment.displayKind==='reasoning')){
    return {turnId:run.id,unavailable:false,segment:{...segment,running:false,
      ...(segment.displayKind==='reasoning'&&segment.running?{interrupted:true as const}:{})}};
  }
}

/** Browser-only presentation of approved text; never part of host history or Copy. */
export function presentReplyThinking(data:string, approved:ReadonlyMap<string,ReplyThinking>):string {
  if(!approved.size)return data;
  try{
    const value=JSON.parse(data) as {version:1;messages:Array<{id:string;role:string;text:string;events?:readonly {id:string}[]}>};
    if(value.version!==1||!Array.isArray(value.messages))return data;
    let changed=false;
    const messages=value.messages.map(message=>{
      const detail=message.role==='assistant'?approved.get(message.id):undefined;
      if(!detail||!message.text)return message;
      const id=message.id+':thinking';
      if(message.events?.some(event=>event.id===id))return message;
      changed=true;
      return {...message,events:[{id,kind:'activity',activity:{id,title:detail.displayKind==='summary'?'Thinking summary':detail.interrupted?'Thinking · partial':'Thinking',state:'completed',detail:detail.text}},
        ...(message.events??[{id:message.id+':answer',kind:'text',text:message.text}])]};
    });
    return changed?JSON.stringify({...value,messages}):data;
  }catch{return data;}
}