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
