import assert from 'node:assert/strict';
import test from 'node:test';
import { setImmediate as tick } from 'node:timers/promises';
import { createWorkspacePorts, type WorkspaceRuntime } from '../../src/host/workspace-projection.ts';
import { createOrderedTurnTrace } from '../../src/host/ordered-turn-trace.ts';
import type { NativeConversationDocument, NativeConversationRequest, WorkspaceView } from '../../src/browser/port.ts';
import type { AgentStreamEvent } from '@victframework/contracts';
import type { AgentTurnRecord } from '@victframework/runtime';

for(const native of [false,true]) test((native?'native':'legacy')+' projection keeps the selected run and exact Stop scoped across overlapping sessions',async()=>{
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
  const release={applicationVersion:'v1_compiled',selectionOccurrence:'selection-1',conversationSourceDigest:'v1_digest'};
  const document={release,plan:{sourceDigest:release.conversationSourceDigest},localState:{}} as NativeConversationDocument;
  let mounted=true;
  let claims=0;
  const port=createWorkspacePorts(runtime,{qualificationMode:'synthetic',
    ...(native?{installedConversation:{current:()=>mounted?document:undefined,
      async dispatch(_request,admit){claims++; await admit();return true;},
    }}:{})})('browser-test');
  const scope = async () => {
    const view=await port.read();
    return {release,projectionRevision:view.revision,sessionId:view.sessionId!};
  };
  const send = async (text:string,requestId:string) => {
    if(!native){await port.send(text);return;}
    const request:NativeConversationRequest={...await scope(),actionId:'tori.conversation.send',text,requestId};
    assert.equal(await port.dispatchInstalledConversation!({...request,release:{...release,selectionOccurrence:'old'}}),false);
    assert.equal(await port.dispatchInstalledConversation!({...request,sessionId:'different'}),false);
    assert.equal(await port.dispatchInstalledConversation!(request),true);
    assert.equal(await port.dispatchInstalledConversation!(request),true,'same request must not create a second turn');
  };
  if(native){
    assert.equal((await port.read()).nativeConversation?.mode,'required');
    assert.equal((await port.read()).nativeConversation?.projection?.canSend,true);
    await assert.rejects(port.send(questionA),/TORI_NATIVE_CONVERSATION_REQUIRED/);
    mounted=false;
    assert.deepEqual((await port.read()).nativeConversation,{mode:'required'});
    mounted=true;
  }
  await send(questionA,'0c31a454-dda9-4cf4-b624-8c1096c4ff35');
  await port.selectSession('b');
  await send('Question B','8a9a865c-5321-4cc5-8d99-949dc23f0cd9');
  const delta=(id:string,text:string)=>({kind:'text.delta',streamId:'s-'+id,threadId:'t-'+id,turnId:id,actorId:'owner',delta:text}) as AgentStreamEvent;
  for(const piece of answerPieces)delivered.get('s-a')!(delta('a',piece));
  delivered.get('s-b')!(delta('a','FORGED'));
  delivered.get('s-b')!(delta('b','answer B'));
  // VICT has admitted these receipts; the workspace must not silently drop rows after 64.
  for(let idx=0;idx<70;idx++){
    delivered.get('s-b')!({kind:'tool.requested',actorId:'owner',threadId:'t-b',streamId:'s-b',turnId:'b',
      toolCallId:'tool-'+idx,toolName:'fixture-'+idx} as AgentStreamEvent);
  }
  const second=await port.read();
  assert.equal(second.qualificationMode,'synthetic');
  assert.equal(second.run?.tools.length,70);
  assert.deepEqual(second.messages.map(m=>m.text),['Question B','answer B']);
  if(native){
    const projection=second.nativeConversation?.projection;
    assert.equal(projection?.activeRunId,'b');
    assert.deepEqual(JSON.parse(projection!.transcriptData).messages,second.messages);
    const stop:NativeConversationRequest={...await scope(),actionId:'tori.conversation.stop',runId:'b'};
    await assert.rejects(port.stop(),/TORI_NATIVE_CONVERSATION_REQUIRED/);
    await assert.rejects(port.dispatchInstalledConversation!({...stop,runId:'a'}),/TORI_TURN_UNAVAILABLE/);
    assert.deepEqual(stops,[]);
    assert.equal(await port.dispatchInstalledConversation!(stop),true);
    assert.equal(claims,6);
  }else await port.stop();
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

test('paired native and trace updates project one view with the current Builder decision',async()=>{
  const turn={turnId:'turn',streamId:'stream',threadId:'thread',actorId:'owner',status:'running'} as AgentTurnRecord;
  const approval={approvalId:'fixture-approval',expiresAt:Date.now()+30_000};
  const orderedTrace=createOrderedTurnTrace();
  let deliver:(event:AgentStreamEvent)=>unknown;
  let settle:(result:AgentTurnRecord)=>void;
  let projectionReads=0;
  let decisions=0;
  let pending=true;
  const runtime:WorkspaceRuntime={
    agents:[{id:'tori',title:'Tori'}],
    sessions:()=>[{id:'chat',profileId:'tori',title:'Fictional conversation'}],
    hub:{
      async subscribe(_stream:string,subscriber:{deliver:typeof deliver}){deliver=subscriber.deliver;},
      unsubscribe(){},
    } as WorkspaceRuntime['hub'],
    orderedTrace,
    async history(){return [];},
    async start(){
      orderedTrace.begin(turn);
      return {turn,outcomePromise:new Promise(resolve=>{settle=resolve;})};
    },
    async stop(){settle({...turn,status:'cancelled'});},
    builderPreparation:{
      async read(sessionId,turnId){
        assert.deepEqual([sessionId,turnId],['chat',turn.turnId]);
        return pending?[approval]:[];
      },
      async decide(input,isCurrent){
        assert.equal(input.approvalId,approval.approvalId);
        assert.ok(isCurrent());
        pending=false;
        decisions++;
        return true;
      },
    },
  };
  const port=createWorkspacePorts(runtime,{
    async extensionUi(){
      projectionReads++;
      return {extensionSurfaces:[],extensionReferences:[]};
    },
  })('browser-test');
  const views:WorkspaceView[]=[];
  const unsubscribe=port.subscribe(view=>views.push(view));
  try {
    await port.send('Prepare a fictional entry.');
    await tick();
    const before=projectionReads;
    const awaiting={...turn,kind:'tool.awaiting_approval',toolCallId:'fixture-tool',
      toolName:'tori.builder.prepare'} as AgentStreamEvent;
    const settleTrace=orderedTrace.reserve(awaiting)!;
    deliver!(awaiting);
    await Promise.resolve();
    settleTrace(true);
    await tick();
    assert.equal(projectionReads,before+1);
    assert.deepEqual(views.at(-1)?.builderPreparations,[approval]);
    const decision={sessionId:'chat',turnId:turn.turnId,approvalId:approval.approvalId,decision:'approved' as const};
    assert.equal(await port.decideBuilderPreparation!({...decision,sessionId:'unrelated'}),false);
    assert.equal(await port.decideBuilderPreparation!(decision),true);
    assert.equal(decisions,1);
    await tick();
    assert.deepEqual(views.at(-1)?.builderPreparations,[]);
    const beforeClose=projectionReads;
    deliver!({...turn,kind:'text.delta',delta:'Fictional response.'} as AgentStreamEvent);
    unsubscribe();
    await tick();
    assert.equal(projectionReads,beforeClose);
  } finally {
    unsubscribe();
    settle!({...turn,status:'cancelled'});
  }
});
