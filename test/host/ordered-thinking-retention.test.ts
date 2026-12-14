import assert from 'node:assert/strict';
import test from 'node:test';
import {AGENT_REASONING_SCHEMA,AGENT_STREAM_SCHEMA,type AgentReasoningEvent} from '@victframework/contracts';
import {createOrderedTurnTrace} from '../../src/host/ordered-turn-trace.ts';

const scope={turnId:'turn',actorId:'owner',threadId:'thread',streamId:'stream'};

function observedTurn(displayKind:'reasoning'|'summary'){
  const trace=createOrderedTurnTrace();
  trace.begin(scope);
  let seq=0;
  const event=()=>({...scope,schema:AGENT_REASONING_SCHEMA,workspaceId:'workspace',seq:++seq});
  return {trace,
    start:(segmentId:string)=>trace.reason({...event(),kind:'reasoning.started',segmentId,displayKind}),
    delta:(segmentId:string,delta:string)=>trace.reason({...event(),kind:'reasoning.delta',segmentId,delta}),
    end:(segmentId:string,outcome:Extract<AgentReasoningEvent,{kind:'reasoning.ended'}>['outcome'])=>
      trace.reason({...event(),kind:'reasoning.ended',segmentId,outcome}),
    text:(delta:string)=>trace.reserve({...scope,schema:AGENT_STREAM_SCHEMA,kind:'text.delta',delta})?.(true),
  };
}

test('retains approved interleaved summaries in provider segment order with stable chronological blocks',()=>{
  const {trace,start,delta,end,text}=observedTurn('summary');
  start('first');delta('first','First');
  start('second');delta('second','Second');
  delta('first',' detail.');end('first','completed');
  delta('second',' detail.');end('second','completed');
  text('Between segments.');
  start('third');delta('third','Later summary.');end('third','completed');
  const live=trace.live(scope)!;
  assert.equal(live.find(part=>part.kind==='thinking')?.text,'');
  const settled=trace.take(scope,true)!;
  assert.deepEqual(settled.map(part=>part.kind),['thinking','text','thinking']);
  assert.deepEqual(settled.map(part=>part.id),live.map(part=>part.id));
  assert.deepEqual(settled.filter(part=>part.kind==='thinking').map(part=>part.text),
    ['First detail.\n\nSecond detail.','Later summary.']);
});

test('retains only completed display segments when a neighboring segment is interrupted',()=>{
  for(const order of ['first-end','second-end']){
    const {trace,start,delta,end}=observedTurn('summary');
    start('first');delta('first','Interrupted content.');
    start('second');delta('second','Complete summary.');
    if(order==='first-end'){
      end('first','interrupted');end('second','completed');
    }else{
      end('second','completed');end('first','interrupted');
    }
    const [settled]=trace.take(scope,true)!;
    assert.equal(settled?.kind,'thinking');
    assert.equal(settled.text,'Complete summary.');
  }
});
