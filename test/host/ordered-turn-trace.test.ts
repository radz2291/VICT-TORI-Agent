import assert from 'node:assert/strict';
import test from 'node:test';
import {createOrderedTurnTrace} from '../../src/host/ordered-turn-trace.ts';
import {traceEvents,presentTrace} from '../../src/browser/turn-trace-view.ts';
const scope={turnId:'turn',actorId:'owner',threadId:'thread',streamId:'stream'};
test('one sequence carries public tool milestones and Thinking between text blocks',()=>{
 const trace=createOrderedTurnTrace();trace.begin(scope);
 const pub=(event:Omit<any,'seq'>)=>trace.reserve({...scope,...event})!;
 pub({kind:'text.delta',delta:'Before. '})(true);
 pub({kind:'tool.requested',toolName:'lookup',toolCallId:'call1'})(true);
 pub({kind:'tool.started',toolName:'lookup',toolCallId:'call1'})(true);
 const waiting=pub({kind:'tool.completed',toolName:'lookup',toolCallId:'call1'});
 const reason=(event:any)=>trace.reason({...scope,workspaceId:'workspace',seq:1,...event});
 reason({kind:'reasoning.started',segmentId:'thought',displayKind:'summary'});
 reason({kind:'reasoning.delta',segmentId:'thought',delta:'Approved summary.'});
 assert.equal(trace.live(scope)?.length,3);
 waiting(true);
 const draft=trace.live(scope)!;
 assert.equal(draft[4]?.kind,'thinking');
 assert.ok(!JSON.stringify(draft).includes('Approved summary.'));
 const shown=traceEvents(draft,ids=>ids.includes('thought')?'Approved summary.':'');
 assert.equal(shown[2]?.kind,'activity');
 assert.match(shown[2].id,/:thinking$/);
 reason({kind:'reasoning.ended',segmentId:'thought',outcome:'completed'});
 pub({kind:'text.delta',delta:'After.'})(true);
 const done=trace.take(scope,true)!;
 assert.deepEqual(done.map(x=>x.kind),['text','tool','tool','tool','thinking','text']);
 assert.deepEqual(done.filter(x=>x.kind==='tool').map(x=>[x.step,x.toolCallId]),[['requested','call1'],['started','call1'],['completed','call1']]);
 assert.equal(done[4]?.id,draft[4]?.id);
 const events=traceEvents(done);
 const ui=presentTrace(JSON.stringify({version:1,messages:[{id:'reply',role:'assistant',text:'Before. After.'}]}),new Map([['reply',events]]));
 assert.match(ui,/Approved summary/);
 assert.ok(ui.indexOf('"title":"Lookup"')<ui.indexOf('Approved summary.'));
 assert.equal(events.filter(event=>event.id.endsWith(':tool-call')).length,1);
 const details=events.find(event=>event.id.endsWith(':diagnostics'));
 assert.equal(details?.kind,'activity');
 assert.equal(details?.activity.detail,[
   'Assistant text','lookup · requested (call1)','lookup · started (call1)','lookup · completed (call1)',
   'Thinking summary','Assistant text',
 ].join('\n'));
 assert.ok(ui.indexOf('Approved summary.')<ui.lastIndexOf('After.'));
 assert.equal(trace.live(scope),undefined);
});
test('the same action appears once per real call in first-observed order',()=>{
 const parts=[
   {id:'turn:trace:0',kind:'tool',step:'requested',title:'tori_builder_prepare',toolCallId:'first'},
   {id:'turn:trace:1',kind:'text',text:'I can try another brief.'},
   {id:'turn:trace:2',kind:'tool',step:'failed',title:'tori_builder_prepare',toolCallId:'first'},
   {id:'turn:trace:3',kind:'tool',step:'requested',title:'tori_builder_prepare',toolCallId:'second'},
   {id:'turn:trace:4',kind:'tool',step:'awaiting_approval',title:'tori.builder.prepare',toolCallId:'second'},
 ] as const;
 const events=traceEvents(parts);
 assert.deepEqual(events.map(event=>event.id),[
   'turn:trace:0:tool-call','turn:trace:1','turn:trace:3:tool-call','turn:trace:0:diagnostics',
 ]);
 assert.deepEqual(events.flatMap(event=>event.kind==='activity'&&event.id.endsWith(':tool-call')?[event.activity.title]:[]),[
   'Prepare extension','Prepare extension',
 ]);
});
test('cancellation and mismatched owner cannot take or retain an observed trace',()=>{
 const trace=createOrderedTurnTrace();trace.begin(scope);
 assert.equal(trace.live({...scope,actorId:'other'}),undefined);
 trace.reserve({...scope,kind:'text.delta',delta:'Unaccepted.'} as any)?.(false);
 assert.deepEqual(trace.live(scope),[]);
 assert.equal(trace.take(scope,false),undefined);
 assert.equal(trace.live(scope),undefined);
});
