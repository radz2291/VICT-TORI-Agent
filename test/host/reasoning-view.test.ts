import type { BrowserReasoningFrame } from '../../src/host/reasoning-browser-bridge.ts';
import assert from 'node:assert/strict';
import test from 'node:test';
import { acceptReasoning,parseBrowserReasoning,reconcileReasoning,presentReplyThinking,thinkingText,replyThinkingOf,type ReasoningView,type ReplyThinking } from '../../src/browser/reasoning-view.ts';

test('approved content streams in its segment and is cleared on reconnect or Stop',()=>{
  const base={turnId:'turn',segmentId:'part'};
  let state=acceptReasoning(undefined,'turn',{...base,kind:'start',displayKind:'summary'});
  assert.equal(state?.segment?.title,'Thinking summary');
  state=acceptReasoning(state,'turn',{...base,kind:'delta',text:'First'});
  state=acceptReasoning(state,'turn',{...base,kind:'delta',text:' second'});
  assert.equal(state?.segment?.text,'First second');
  assert.equal(acceptReasoning(state,'turn',{...base,kind:'end',outcome:'cancelled'}),undefined);
  state=acceptReasoning(state,'turn',{turnId:'turn',kind:'unavailable'});
  assert.equal(state?.segment,undefined);
  assert.equal(state?.unavailable,true);
  assert.equal(acceptReasoning(state,'turn',{...base,kind:'delta',text:'old'}),state);
  assert.equal(acceptReasoning(state,'turn',{...base,turnId:'other',kind:'delta',text:'foreign'}),state);
  assert.equal(parseBrowserReasoning(JSON.stringify({...base,kind:'delta',text:'ok',raw:'secret'})),undefined);
  assert.deepEqual(parseBrowserReasoning(JSON.stringify({...base,kind:'delta',text:'ok'})),{...base,kind:'delta',text:'ok'});
});

test('back-to-back start, delta and end frames retain the approved text without treating the segment as still running',()=>{
  const base={turnId:'turn',segmentId:'part'};
  const started=acceptReasoning(undefined,'turn',{...base,kind:'start',displayKind:'summary'});
  const streamed=acceptReasoning(started,'turn',{...base,kind:'delta',text:'Approved live text.'});
  const completed=acceptReasoning(streamed,'turn',{...base,kind:'end',outcome:'completed'});
  assert.deepEqual(completed?.segment,{
    id:'part',displayKind:'summary',title:'Thinking summary',text:'Approved live text.',running:false,
  });
  assert.equal(acceptReasoning(completed,'turn',{turnId:'turn',kind:'unavailable'})?.segment,undefined);
});

test('preserves a full approved segment through the browser parser and marks interruptions',()=>{
  const base={turnId:'turn',segmentId:'summary'};
  let state=acceptReasoning(undefined,'turn',{...base,kind:'start',displayKind:'summary'});
  const chunks=['A'.repeat(4_096),'β'.repeat(4_096),'🙂'.repeat(2_048),'Z'.repeat(4_090)+' exact'];
  for(const text of chunks){
    const frame=parseBrowserReasoning(JSON.stringify({...base,kind:'delta',text}));
    assert.ok(frame);
    state=acceptReasoning(state,'turn',frame);
  }
  const full=chunks.join('');
  assert.equal(full.length,16_384);
  assert.equal(state?.segment?.text,full);
  const interrupted=acceptReasoning(state,'turn',{...base,kind:'end',outcome:'interrupted'});
  assert.equal(interrupted?.segment?.running,false);
  assert.equal(interrupted?.segment?.interrupted,true);
  assert.equal(interrupted?.segment?.text,full);
  const complete=acceptReasoning(state,'turn',{...base,kind:'end',outcome:'completed'});
  assert.equal(complete?.segment?.running,false);
  assert.equal(complete?.segment?.interrupted,undefined);
  assert.equal(parseBrowserReasoning(JSON.stringify({...base,kind:'delta',text:'x'.repeat(4_097)})),undefined);
  assert.equal(acceptReasoning(interrupted,'turn',{...base,kind:'delta',text:'late'}),interrupted);
});

test('completed Thinking stays beside the last answer in the same tab, but never crosses runs or chats',()=>{
  const base={turnId:'turn',segmentId:'part'};
  const started=acceptReasoning(undefined,'turn',{...base,kind:'start',displayKind:'summary'});
  const streamed=acceptReasoning(started,'turn',{...base,kind:'delta',text:'Provider-approved summary'});
  const complete={id:'turn',phase:'completed'};
  assert.equal(reconcileReasoning(streamed,true,{id:'turn',phase:'running'}),streamed);
  assert.equal(reconcileReasoning(streamed,true,complete)?.segment?.text,'Provider-approved summary');
  assert.equal(reconcileReasoning(streamed,true,complete)?.segment?.running,false);
  assert.equal(reconcileReasoning(streamed,false,complete),undefined);
  assert.equal(reconcileReasoning(streamed,true,{id:'next',phase:'running'}),undefined);
  assert.equal(reconcileReasoning(undefined,true,complete),undefined);
  for(const phase of ['cancelled','interrupted','failed'])
    assert.equal(reconcileReasoning(streamed,true,{id:'turn',phase}),undefined);
  const partial=acceptReasoning(streamed,'turn',{...base,kind:'end',outcome:'interrupted'});
  assert.equal(reconcileReasoning(partial,true,complete),undefined);
  assert.equal(reconcileReasoning(started,true,complete),undefined);
});

test('finished Thinking is a separate disclosure on the exact reply, and Copy text stays unchanged',()=>{
  const raw=JSON.stringify({version:1,messages:[
    {id:'user',role:'user',text:'Question'},
    {id:'one',role:'assistant',text:'Answer one'},
    {id:'two',role:'assistant',text:'Answer two',events:[{id:'cutoff',kind:'summary',text:'Cutoff notice'}]},
    {id:'other',role:'assistant',text:'Other response'},
  ]});
  const memory=new Map<string,ReplyThinking>([['one',{displayKind:'summary',text:'Summary one'}],['two',{displayKind:'reasoning',text:'Native text'}],['user',{displayKind:'reasoning',text:'Must not show'}]]);
  const visible=JSON.parse(presentReplyThinking(raw,memory)).messages;
  assert.equal(visible[0].events,undefined);
  assert.equal(visible[1].events[0].activity.detail,'Summary one');
  assert.equal(visible[1].events[1].text,'Answer one');
  assert.equal(visible[1].text,'Answer one');
  assert.equal(visible[1].events[0].activity.title,'Thinking summary');
  assert.equal(visible[2].events[0].activity.title,'Thinking');
  assert.equal(visible[2].events[0].activity.detail,'Native text');
  assert.equal(visible[2].events[1].text,'Cutoff notice');
  assert.equal(visible[3].events,undefined);
  assert.equal(presentReplyThinking(raw,new Map()),raw);
  assert.doesNotMatch(raw,/Summary one|Native text/);
});

test('native Thinking stays attached after completion without widening Stop or failure',()=>{
  const base={turnId:'glm-turn',segmentId:'part'};
  const frame=parseBrowserReasoning(JSON.stringify({...base,kind:'start',displayKind:'reasoning'}));
  assert.ok(frame);
  let state=acceptReasoning(undefined,base.turnId,frame);
  state=acceptReasoning(state,base.turnId,{...base,kind:'delta',text:'First'});
  state=acceptReasoning(state,base.turnId,{...base,kind:'delta',text:' update'});
  const done=reconcileReasoning(state,true,{id:base.turnId,phase:'completed'});
  assert.equal(done?.segment?.displayKind,'reasoning');
  assert.equal(done?.segment?.interrupted,true,'a missing native end cannot look complete');
  assert.equal(done?.segment?.text,'First update');
  assert.equal(done?.segment?.running,false);
  assert.equal(reconcileReasoning(state,true,{id:base.turnId,phase:'cancelled'}),undefined);
  assert.equal(reconcileReasoning(state,false,{id:base.turnId,phase:'completed'}),undefined);
});
test('an interrupted native segment remains visibly partial only if the answer completed',()=>{
  const base={turnId:'turn',segmentId:'part'};
  let state=acceptReasoning(undefined,base.turnId,{...base,kind:'start',displayKind:'reasoning'});
  state=acceptReasoning(state,base.turnId,{...base,kind:'delta',text:'Already shown'});
  state=acceptReasoning(state,base.turnId,{...base,kind:'end',outcome:'interrupted'});
  const completed=reconcileReasoning(state,true,{id:base.turnId,phase:'completed'});
  assert.equal(completed?.segment?.interrupted,true);
  assert.equal(completed?.segment?.text,'Already shown');
  const data=JSON.stringify({version:1,messages:[{id:'reply',role:'assistant',text:'Answer'}]});
  const visible=JSON.parse(presentReplyThinking(data,new Map([['reply',completed!.segment!]])));
  assert.equal(visible.messages[0].events,undefined,'interrupted diagnostic may not be rebound as a reply');
  assert.equal(replyThinkingOf(completed),undefined);
  for(const phase of ['failed','interrupted','cancelled'])
    assert.equal(reconcileReasoning(state,true,{id:base.turnId,phase}),undefined);
});
test('four ChatGPT summaries append in provider order, including interleaved deltas, and stay on their one reply',()=>{
  const turnId='chatgpt-turn';
  let state:ReasoningView|undefined;
  const apply=(frame:BrowserReasoningFrame)=>{state=acceptReasoning(state,turnId,frame);};
  for(const i of [0,1,2,3]){
    const segmentId='part-'+i;
    apply({turnId,segmentId,kind:'start',displayKind:'summary'});
    apply({turnId,segmentId,kind:'delta',text:'Part '+i});
    assert.equal(thinkingText(state),Array.from({length:i+1},(_,j)=>'Part '+j).join('\n\n'));
    if(i!==0)apply({turnId,segmentId,kind:'end',outcome:'completed'});
  }
  apply({turnId,segmentId:'part-0',kind:'delta',text:' continued'});
  apply({turnId,segmentId:'part-0',kind:'end',outcome:'completed'});
  apply({turnId,segmentId:'part-0',kind:'delta',text:' ignore late'});
  const expected='Part 0 continued\n\nPart 1\n\nPart 2\n\nPart 3';
  assert.equal(thinkingText(state),expected);
  const reply=replyThinkingOf(reconcileReasoning(state,true,{id:turnId,phase:'completed'}));
  assert.deepEqual(reply,{displayKind:'summary',text:expected});
  assert.equal(replyThinkingOf(reconcileReasoning(state,true,{id:turnId,phase:'cancelled'})),undefined);
  assert.equal(replyThinkingOf(reconcileReasoning(state,false,{id:turnId,phase:'completed'})),undefined);
  const raw=JSON.stringify({version:1,messages:[{id:'reply',role:'assistant',text:'Answer'},{id:'different',role:'assistant',text:'Another answer'}]});
  const output=JSON.parse(presentReplyThinking(raw,new Map([['reply',reply!]])));
  assert.equal(output.messages[0].events[0].activity.detail,expected);
  assert.equal(output.messages[0].text,'Answer');
  assert.equal(output.messages[1].events,undefined);
});
