import assert from 'node:assert/strict';
import test from 'node:test';
import { acceptReasoning,parseBrowserReasoning } from '../../src/browser/reasoning-view.ts';

test('approved content streams in its segment and is cleared on reconnect or Stop',()=>{
  const base={turnId:'turn',segmentId:'part'};
  let state=acceptReasoning(undefined,'turn',{...base,kind:'start',displayKind:'summary'});
  assert.equal(state?.segment?.title,'Approved reasoning summary');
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
    id:'part',title:'Approved reasoning summary',text:'Approved live text.',running:false,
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
