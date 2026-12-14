import assert from 'node:assert/strict';
import test from 'node:test';
import {settleReplyScopedThinking,type ThinkingAuthority} from '../../src/host/reply-bound-thinking.ts';
import type {TracePart} from '../../src/host/ordered-turn-trace.ts';
const a:ThinkingAuthority={workspaceId:'workspace',sessionId:'session',revision:'branch+selection+archive:1'};
const reply={id:'answer',role:'assistant',text:'Public answer',replyToRun:'turn'};
const captured=[
  {id:'thought',kind:'thinking',displayKind:'summary',segmentIds:['s'],text:'approved',state:'completed'},
  {id:'call',kind:'tool',step:'requested',toolCallId:'actual',title:'lookup'},
  {id:'text',kind:'text',text:reply.text},
] as const satisfies readonly TracePart[];
const approved={displayKind:'summary',text:'approved'} as const;
function fixture(){const saved:unknown[]=[];return {saved,args:{sessionId:a.sessionId,turnId:'turn',completed:true,readAuthority:()=>a,
  retained:approved,captured,readReplies:async()=>[reply],save:(...items:unknown[])=>saved.push(items)}};}

test('owner, workspace and exact active selection revision are rechecked after reading the authoritative reply',async()=>{
 for(const changed of [undefined,{...a,workspaceId:'other'},{...a,sessionId:'other'},{...a,revision:'branch+selection+archive:2'}]){
  const {saved,args}=fixture();
  let current:ThinkingAuthority|undefined=a;
  let settle!:()=>void;
  const pending=new Promise<void>(resolve=>{settle=resolve;});
  const running=settleReplyScopedThinking({...args,readAuthority:()=>current,readReplies:async()=>{await pending;return [reply];}});
  current=changed;
  settle();
  await running;
  assert.deepEqual(saved,[]);
 }
});

test('a completed exact owner reply stores approved Thinking; an unapproved or incoherent trace cannot reattach it',async()=>{
 const kept=fixture();
 await settleReplyScopedThinking(kept.args);
 assert.deepEqual(kept.saved,[[{id:reply.id,turnId:'turn'},{...approved,ordered:captured}]]);
 for(const retained of [undefined,{displayKind:'summary',text:'different approved material'} as const]){
  const denied=fixture();
  await settleReplyScopedThinking({...denied.args,retained});
  assert.equal(denied.saved.length,1,'public invocation order may be retained');
  assert.doesNotMatch(JSON.stringify(denied.saved),/"kind":"thinking"|segmentIds/);
 }
});

test('no retention for an interrupted turn, mixed reply ownership, or ambiguous durable reply',async()=>{
 for(const input of [{completed:false},{readReplies:async()=>[{...reply,replyToRun:'other'}]},{readReplies:async()=>[reply,{...reply,id:'another'}]},
  {readAuthority:()=>({...a,sessionId:'other'})}]){
  const {saved,args}=fixture();
  await settleReplyScopedThinking({...args,...input});
  assert.deepEqual(saved,[]);
 }
});
