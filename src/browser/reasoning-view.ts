import type { BrowserReasoningFrame } from '../host/reasoning-browser-bridge.ts';

export type ReplyThinking = {readonly displayKind:'reasoning'|'summary'; readonly text:string; readonly interrupted?:true};


type ReasoningSegment = ReplyThinking & {readonly id:string;readonly title:string;readonly running:boolean};

export type ReasoningView = {
  readonly turnId:string;
  readonly unavailable:boolean;
  readonly prior?:readonly ReasoningSegment[];
  readonly segment?:ReasoningSegment;
};

function ordered(view:ReasoningView|undefined):readonly ReasoningSegment[] {
  return view?.segment?[...(view.prior??[]),view.segment]:[];
}

function withSegments(turnId:string,unavailable:boolean,segments:readonly ReasoningSegment[]):ReasoningView {
  const segment=segments.at(-1);
  return {turnId,unavailable,...(segment?{segment}:{}),...(segments.length>1?{prior:segments.slice(0,-1)}:{})};
}

export function thinkingText(view:ReasoningView|undefined,ids?:readonly string[]):string {
  return ordered(view).filter(part=>part.text.trim()&&(!ids||ids.includes(part.id))).map(part=>part.text).join('\n\n');
}

export function replyThinkingOf(view:ReasoningView|undefined):ReplyThinking|undefined {
  if(!view?.segment||view.unavailable)return;
  const completed=ordered(view).filter(part=>!part.running&&!part.interrupted&&part.text.trim());
  const last=completed.at(-1);
  if(last)return {displayKind:last.displayKind,text:completed.map(part=>part.text).join('\n\n')};
}

export function acceptReasoning(current:ReasoningView|undefined, turnId:string, frame:BrowserReasoningFrame):ReasoningView|undefined {
  if(frame.turnId!==turnId) return current;
  const same=current?.turnId===turnId?current:undefined;
  const unavailable=same?.unavailable??false;
  if(frame.kind==='unavailable')return {turnId,unavailable:true};
  const segments=ordered(same);
  const index=segments.findIndex(part=>part.id===frame.segmentId);
  if(frame.kind==='start'){
    if(index!==-1|| (same?.segment&&same.segment.displayKind!==frame.displayKind))return same;
    return withSegments(turnId,unavailable,[...segments,{id:frame.segmentId,displayKind:frame.displayKind,
      title:frame.displayKind==='summary'?'Thinking summary':'Thinking',text:'',running:true}]);
  }
  const part=segments[index];
  if(!part?.running)return same;
  if(frame.kind==='end'&&frame.outcome==='cancelled')return;
  const changed=frame.kind==='end'?{...part,running:false,
    ...(frame.outcome==='interrupted'?{interrupted:true as const}:{})}:{...part,text:part.text+frame.text};
  return withSegments(turnId,unavailable,segments.map((original,i)=>i===index?changed:original));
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

  if(run.phase==='completed'&&!current.unavailable){
    const visible=ordered(current)
      .filter(part=>part.text.trim()&&(!part.interrupted||part.displayKind==='reasoning'))
      .map(part=>({...part,running:false,
        ...(part.running?{interrupted:true as const}:{})}));
    if(visible.length)return withSegments(run.id,false,visible);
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
      if(!detail||detail.interrupted||!message.text)return message;
      const id=message.id+':thinking';
      if(message.events?.some(event=>event.id===id))return message;
      changed=true;
      return {...message,events:[{id,kind:'activity',activity:{id,title:detail.displayKind==='summary'?'Thinking summary':detail.interrupted?'Thinking · partial':'Thinking',state:'completed',detail:detail.text}},
        ...(message.events??[{id:message.id+':answer',kind:'text',text:message.text}])]};
    });
    return changed?JSON.stringify({...value,messages}):data;
  }catch{return data;}
}