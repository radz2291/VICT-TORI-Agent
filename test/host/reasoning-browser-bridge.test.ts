import assert from 'node:assert/strict';
import test from 'node:test';
import { AGENT_REASONING_SCHEMA } from '@victframework/contracts';
import { AgentReasoningLiveHub } from '@victframework/runtime';
import { drainBrowserReasoning, type BrowserReasoningFrame } from '../../src/host/reasoning-browser-bridge.ts';

const scope={actorId:'owner',workspaceId:'private',threadId:'thread',turnId:'turn',streamId:'stream'};

test('projects only approved native text and strips server-only identity from browser frames',async()=>{
  const hub=new AgentReasoningLiveHub<string>({authorize:(principal,s)=>principal===s.actorId});
  const publisher=hub.register(scope)!;
  assert.equal(await hub.subscribe('other',scope.streamId),undefined);
  const sub=await hub.subscribe('owner',scope.streamId);
  assert.ok(sub);
  const observed:BrowserReasoningFrame[]=[];
  const done=drainBrowserReasoning({scope,subscription:sub,isCurrent:()=>true,write:frame=>{observed.push(frame);return true;}});
  const e={...scope,schema:AGENT_REASONING_SCHEMA,segmentId:'one'};
  assert.equal(publisher.publish({...e,seq:1,kind:'reasoning.started',displayKind:'summary',private:'private-canary'}),false);
  assert.ok(publisher.publish({...e,seq:1,kind:'reasoning.started',displayKind:'summary'}));
  assert.ok(publisher.publish({...e,seq:2,kind:'reasoning.delta',delta:'First approved part.'}));
  assert.ok(publisher.publish({...e,seq:3,kind:'reasoning.delta',delta:' Second approved part.'}));
  assert.ok(publisher.publish({...e,seq:4,kind:'reasoning.ended',outcome:'completed'}));
  publisher.finish('completed');
  await done;
  assert.deepEqual(observed.map(frame=>frame.kind),['start','delta','delta','end']);
  assert.deepEqual(observed.flatMap(frame=>frame.kind==='delta'?[frame.text]:[]),
    ['First approved part.',' Second approved part.']);
  assert.doesNotMatch(JSON.stringify(observed),/actorId|threadId|workspaceId|streamId|private-canary/);
});

test('reconnect does not display an in-progress orphan delta or previously sent text',async()=>{
  const hub=new AgentReasoningLiveHub<string>({authorize:(p,s)=>p===s.actorId});
  const publisher=hub.register(scope)!;
  const e={...scope,schema:AGENT_REASONING_SCHEMA,segmentId:'segment'};
  assert.ok(publisher.publish({...e,seq:1,kind:'reasoning.started',displayKind:'summary'}));
  assert.ok(publisher.publish({...e,seq:2,kind:'reasoning.delta',delta:'already gone'}));
  const sub=await hub.subscribe('owner',scope.streamId);
  assert.ok(sub);
  const observed:BrowserReasoningFrame[]=[];
  const done=drainBrowserReasoning({scope,subscription:sub,isCurrent:()=>true,write:frame=>{observed.push(frame);return true;}});
  assert.ok(publisher.publish({...e,seq:3,kind:'reasoning.delta',delta:'no start received here'}));
  publisher.finish('cancelled');
  await done;
  assert.deepEqual(observed,[{turnId:scope.turnId,kind:'unavailable'}]);
  assert.equal(await hub.subscribe('owner',scope.streamId),undefined);
});

test('selection change closes the old stream without forwarding a queued frame',async()=>{
  const hub=new AgentReasoningLiveHub<string>({authorize:()=>true});
  const publisher=hub.register(scope)!;
  const sub=await hub.subscribe('owner',scope.streamId);
  assert.ok(sub);
  let current=true;
  const done=drainBrowserReasoning({scope,subscription:sub,isCurrent:()=>current,write:()=>assert.fail('Stale output')});
  assert.ok(publisher.publish({...scope,schema:AGENT_REASONING_SCHEMA,seq:1,kind:'reasoning.started',segmentId:'s',displayKind:'summary'}));
  current=false;
  await done;
  publisher.finish('cancelled');
});

test('paused browser writes neither disconnect nor forward queued text after the run is revoked',async()=>{
  for(const revoked of [false,true]){
    const hub=new AgentReasoningLiveHub<string>({authorize:()=>true});
    const publisher=hub.register(scope)!;
    const sub=await hub.subscribe('owner',scope.streamId);
    assert.ok(sub);
    let current=true;
    const frames:BrowserReasoningFrame[]=[];
    const entered=Promise.withResolvers<void>(), drained=Promise.withResolvers<boolean>();
    const done=drainBrowserReasoning({scope,subscription:sub,isCurrent:()=>current,write(frame){
      frames.push(frame);
      if(frame.kind==='start'){entered.resolve();return drained.promise;}
      return true;
    }});
    const e={...scope,schema:AGENT_REASONING_SCHEMA,segmentId:'native'};
    assert.ok(publisher.publish({...e,seq:1,kind:'reasoning.started',displayKind:'reasoning'}));
    await entered.promise;
    assert.ok(publisher.publish({...e,seq:2,kind:'reasoning.delta',delta:'Pending write.'}));
    assert.ok(publisher.publish({...e,seq:3,kind:'reasoning.ended',outcome:'completed'}));
    assert.deepEqual(frames.map(frame=>frame.kind),['start']);
    current=!revoked;
    publisher.finish(revoked?'cancelled':'completed');
    drained.resolve(!revoked);
    await done;
    assert.deepEqual(frames.map(frame=>frame.kind),revoked?['start']:['start','delta','end']);
  }
});
