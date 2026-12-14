import type {TracePart} from './ordered-turn-trace.ts';
import type {ThinkingDiagnostic,ThinkingReply} from '../workspace/thinking-diagnostics.ts';

export type ThinkingAuthority=Readonly<{workspaceId:string;sessionId:string;revision:string}>;
type ReplyRow=Readonly<{id:string;role:string;text:string;replyToRun?:string}>;
type CompletedDisplay=Readonly<{displayKind:'reasoning'|'summary';text:string}>;

const equal=(a:ThinkingAuthority,b:ThinkingAuthority|undefined)=>!!b&&
  a.workspaceId===b.workspaceId&&a.sessionId===b.sessionId&&a.revision===b.revision;

/** Commit Tori's separate owner-only display record, never the chat or model history. */
export async function settleReplyScopedThinking(options:{
  readonly sessionId:string;
  readonly turnId:string;
  readonly completed:boolean;
  readonly readAuthority:()=>ThinkingAuthority|undefined;
  readonly retained?:CompletedDisplay;
  readonly captured?:readonly TracePart[];
  readonly readReplies:()=>Promise<readonly ReplyRow[]>;
  readonly save:(reply:ThinkingReply,value:ThinkingDiagnostic)=>void;
}){
  if(!options.completed||(!options.retained&&!options.captured?.length))return;
  const before=options.readAuthority();
  if(!before||before.sessionId!==options.sessionId)return;
  const replies=(await options.readReplies()).filter(row=>row.role==='assistant'&&row.replyToRun===options.turnId);
  if(replies.length!==1||!equal(before,options.readAuthority()))return;
  const row=replies[0]!;
  const approved=options.retained;
  const thinking=options.captured?.filter((part):part is Extract<TracePart,{kind:'thinking'}>=>part.kind==='thinking');
  const coherent=!!approved&&!!thinking?.length&&thinking.every(part=>part.state==='completed'&&part.displayKind===approved.displayKind)&&
    thinking.map(part=>part.text).join('\n\n')===approved.text;
  // A trace captured before revocation is not independent permission to retain Thinking.
  const captured=options.captured?.filter(part=>part.kind!=='thinking'||coherent);
  const observedText=captured?.filter(part=>part.kind==='text').map(part=>part.text).join('');
  const ordered=captured?.some(part=>part.kind!=='text')&&observedText===row.text?captured:undefined;
  if(approved||ordered)options.save({id:row.id,turnId:options.turnId},
    {...(approved??{displayKind:'trace' as const,text:''}),...(ordered?{ordered}:{})});
}
