import assert from 'node:assert/strict';
import test from 'node:test';
import { setImmediate as tick } from 'node:timers/promises';
import { createWorkspacePorts, type WorkspaceRuntime } from '../../src/host/workspace-projection.ts';
import type { AgentStreamEvent } from '@victframework/contracts';
import type { AgentTurnRecord } from '@victframework/runtime';

test('connected projection keeps selected-run answer and Stop scoped across overlapping sessions',async()=>{
  const sessions=[{id:'a',profileId:'tori',title:'A'},{id:'b',profileId:'reviewer',title:'B'}] as const;
  const agents=[{id:'tori',title:'Tori'},{id:'reviewer',title:'Reviewer'}];
  const questionA='x'.repeat(49_000)+'終';
  const answerPieces=['α'.repeat(31_000),'🙂'.repeat(18_000),' Exact tail.'];
  const answerA=answerPieces.join('');
  const histories=new Map<string,Awaited<ReturnType<WorkspaceRuntime['history']>>>();
  const outcomes=new Map<string,(t:AgentTurnRecord)=>void>();
  const stops:string[]=[];
  const delivered=new Map<string,(e:AgentStreamEvent)=>boolean|Promise<boolean>>();
  const running=(id:string,status:AgentTurnRecord['status']='running')=>({turnId:id,streamId:'s-'+id,threadId:'t-'+id,actorId:'owner',status}) as AgentTurnRecord;
  const hub={
    async subscribe(stream:string, sub:{deliver:(e:AgentStreamEvent)=>boolean|Promise<boolean>}){delivered.set(stream,sub.deliver);},
    unsubscribe(stream:string){delivered.delete(stream);},
  } as WorkspaceRuntime['hub'];
  const runtime:WorkspaceRuntime={
    agents,hub,sessions:()=>sessions,
    async history(id){return histories.get(id)??[];},
    async start(id,text){
      assert.equal(text,id==='a'?questionA:'Question B');
      return {turn:running(id),outcomePromise:new Promise(resolve=>outcomes.set(id,resolve))};
    },
    async stop(id,turn){assert.equal(turn,id);stops.push(id);outcomes.get(id)!(running(id,'cancelled'));},
  };
  const port=createWorkspacePorts(runtime,{qualificationMode:'synthetic'})('browser-test');
  await port.send(questionA);
  await port.selectSession('b');
  await port.send('Question B');
  const delta=(id:string,text:string)=>({kind:'text.delta',streamId:'s-'+id,threadId:'t-'+id,turnId:id,actorId:'owner',delta:text}) as AgentStreamEvent;
  for(const piece of answerPieces)delivered.get('s-a')!(delta('a',piece));
  delivered.get('s-b')!(delta('a','FORGED'));
  delivered.get('s-b')!(delta('b','answer B'));
  const second=await port.read();
  assert.equal(second.qualificationMode,'synthetic');
  assert.deepEqual(second.messages.map(m=>m.text),['Question B','answer B']);
  await port.stop();
  await tick();
  assert.equal((await port.read()).run?.phase,'cancelled');
  await port.selectAgent('tori');
  const active=await port.read();
  assert.deepEqual(active.messages.map(m=>m.text),[questionA,answerA]);
  assert.equal((await port.read()).run?.phase,'running');
  assert.deepEqual(stops,['b']);
  histories.set('a',active.messages);
  outcomes.get('a')!(running('a','completed'));
  await tick();
  const settled=await port.read();
  assert.equal(settled.run?.phase,'completed');
  assert.deepEqual(settled.messages.map(m=>m.text),[questionA,answerA]);
  assert.equal(delivered.size,0);
});
