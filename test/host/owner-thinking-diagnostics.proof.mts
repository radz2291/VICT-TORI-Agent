import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import { join,resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { createDisposableBranchTreeReviewDirectory,startDisposableBranchTreeReview } from '../../src/host/dedicated-branch-tree-launcher.ts';

const assets=resolve(process.argv[2]||'.');
const dir=createDisposableBranchTreeReviewDirectory('glm-development');
const options={mode:'glm-development' as const,async readDevelopmentCredential(){return 'fixture-only.not-real';}};
const canary='tori-diagnostic-only-native-text-584cf';
let requests=0;
const localFetch=globalThis.fetch;
globalThis.fetch=async(input,init)=>{
  const url=new URL(typeof input==='string'?input:input instanceof URL?input.href:input.url);
  if(url.origin.startsWith('http://127.0.0.1:'))return localFetch(input,init);
  assert.equal(url.href,'https://api.z.ai/api/coding/paas/v4/chat/completions');
  const request=JSON.stringify(JSON.parse(String(init?.body??'{}')));
  assert.ok(!request.includes(canary),'saved diagnostics must not go to any model turn');
  requests++;
  const base={id:'tori-thinking-fixture',created:1,model:'glm-5.3-flash',object:'chat.completion.chunk'};
  const chunk=(delta:Record<string,unknown>,finish_reason?:string)=>'data: '+JSON.stringify({...base,choices:[{index:0,delta,finish_reason}]})+'\n\n';
  if(request.includes('cancel this fixture')){
    const bytes=new TextEncoder().encode(chunk({role:'assistant',reasoning_content:canary}));
    return new Response(new ReadableStream({start(controller){controller.enqueue(bytes);}}),
      {headers:{'content-type':'text/event-stream'}});
  }
  return new Response(chunk({role:'assistant',reasoning_content:canary})+chunk({reasoning_content:' then this second fragment.'})+
    chunk({content:'Fixture final answer.'})+chunk({},'stop')+'data: [DONE]\n\n',{headers:{'content-type':'text/event-stream'}});
};
async function connect(bootstrap:string){
  const origin=new URL(bootstrap).origin;
  assert.equal((await localFetch(origin+'/api/workspace')).status,401);
  const response=await localFetch(bootstrap,{redirect:'manual'});
  assert.equal(response.status,303);
  const cookie=response.headers.getSetCookie()[0]?.split(';')[0];
  assert.ok(cookie);
  const call=async (path:string,command?:object)=>{
    const res=await localFetch(origin+path,{headers:{origin,cookie,'content-type':'application/json'},
      ...(command?{method:'POST',body:JSON.stringify(command)}:{})});
    assert.equal(res.status,200);
    return res.json();
  };
  return Object.assign((command?:object)=>call('/api/workspace',command),{remove:(command?:object)=>call('/api/conversation-deletion',command)});
}
let host=await startDisposableBranchTreeReview(dir,assets,options);
try{
  let view=await connect(host.host.server.bootstrapUrl);
  async function awaitRun(previous?:string,phase='completed'){
    for(let i=0;i<130;i++){
      const state=await view();
      if(state.run?.id!==previous){
        if(state.run?.phase===phase)return state;
        if(state.run?.phase==='failed')throw Error('Fixture dispatch failed');
      }
      await delay(50);
    }
    throw Error('Timed out awaiting completed response');
  }
  async function send(text:string){
    const initial=await view(),p=initial.nativeConversation.projection;
    await view({action:'native-conversation',actionId:'tori.conversation.send',release:p.release,
      projectionRevision:p.revision,sessionId:p.sessionId,requestId:randomUUID(),text});
    return awaitRun(initial.run?.id);
  }
  async function inline(state:any,operation:'save'|'previous'|'next',userText:string,newText?:string){
    const message=state.messages.find((entry:any)=>entry.role==='user'&&entry.text===userText);
    assert.ok(message);
    return view({action:'inline-version',release:state.nativeConversation.projection.release,
      projectionRevision:state.revision,sessionId:state.sessionId,messageId:message.id,operation,
      ...(operation==='save'?{text:newText,requestId:randomUUID()}:{})});
  }
  await view({action:'create-conversation'});
  const first=await send('Fixture question one.');
  assert.equal(first.savedThinking?.length,1);
  assert.equal(first.savedThinking[0].text,canary+' then this second fragment.');
  assert.ok(!JSON.stringify(first.messages).includes(canary));
  assert.ok(!first.nativeConversation.projection.transcriptData.includes(canary));
  const reply=first.savedThinking[0].replyId;
  assert.ok(first.messages.some((entry:{id:string})=>entry.id===reply));
  assert.ok(!readFileSync(join(dir,'workspaces.sqlite')).includes(Buffer.from(canary)));
  await host.close();
  host=await startDisposableBranchTreeReview(dir,assets,options);
  view=await connect(host.host.server.bootstrapUrl);
  const after=await view({action:'select-session',id:first.sessionId});
  assert.deepEqual(after.savedThinking,first.savedThinking);
  const sibling=await view({action:'create-conversation'});
  assert.deepEqual(sibling.savedThinking,[]);
  await view({action:'select-session',id:first.sessionId});
  const second=await send('Fixture question two after restart.');
  assert.equal(second.savedThinking.length,2);
  assert.equal(second.savedThinking[0].replyId,reply);
  assert.deepEqual(second.savedThinking[0].ordered?.map((p:{kind:string})=>p.kind),['thinking','text']);
  await inline(second,'save','Fixture question two after restart.','Fixture second branch.');
  const branch=await awaitRun(second.run.id);
  assert.deepEqual(branch.savedThinking.map((row:any)=>row.replyId).slice(0,1),[reply]);
  assert.notEqual(branch.savedThinking[1].replyId,second.savedThinking[1].replyId);
  const rootAgain=await inline(branch,'previous','Fixture second branch.');
  assert.deepEqual(rootAgain.savedThinking,second.savedThinking);
  const branchAgain=await inline(rootAgain,'next','Fixture question two after restart.');
  assert.deepEqual(branchAgain.savedThinking,branch.savedThinking);
  await inline(branchAgain,'save','Fixture second branch.','Fixture nested branch.');
  const nested=await awaitRun(branch.run.id);
  assert.notEqual(nested.savedThinking[1].replyId,branch.savedThinking[1].replyId);
  const initial=await view(),p=initial.nativeConversation.projection;
  await view({action:'native-conversation',actionId:'tori.conversation.send',release:p.release,
    projectionRevision:p.revision,sessionId:p.sessionId,requestId:randomUUID(),text:'Please cancel this fixture.'});
  let stopping=await awaitRun(initial.run?.id,'running');
  for(let i=0;!stopping.liveTrace?.parts.some((part:any)=>part.kind==='thinking')&&i<100;i++){await delay(20);stopping=await view();}
  assert.ok(stopping.liveTrace?.parts.some((part:any)=>part.kind==='thinking'));
  await view({action:'native-conversation',actionId:'tori.conversation.stop',release:p.release,
    projectionRevision:stopping.revision,sessionId:p.sessionId,runId:stopping.run.id});
  const cancelled=await awaitRun(initial.run.id,'cancelled');
  assert.deepEqual(cancelled.savedThinking,nested.savedThinking);
  await view({action:'select-session',id:sibling.sessionId});
  const keep=await send('Fixture sibling data survives.');
  await view({action:'select-session',id:first.sessionId});
  const scope={chatId:first.sessionId,archiveRevision:1};
  await view({action:'manage-conversation',operation:'archive',sessionId:first.sessionId,expectedRevision:0});
  await view({action:'manage-conversation',operation:'restore',sessionId:first.sessionId,expectedRevision:1});
  const restored=await view({action:'select-session',id:first.sessionId});
  assert.deepEqual(restored.savedThinking,nested.savedThinking);
  await view({action:'manage-conversation',operation:'archive',sessionId:first.sessionId,expectedRevision:2});
  const scope2={...scope,archiveRevision:3};
  const prepared=await view.remove({...scope2,operation:'prepare'});
  assert.equal(prepared.status,'confirmation-required');
  assert.deepEqual(await view.remove({...scope2,operation:'confirm',receiptId:prepared.receiptId}),{status:'deleting'});
  await host.close();
  host=await startDisposableBranchTreeReview(dir,assets,options);
  view=await connect(host.host.server.bootstrapUrl);
  assert.deepEqual(await view.remove({...scope2,operation:'confirm',receiptId:prepared.receiptId}),{status:'deleted'});
  assert.deepEqual((await view({action:'select-session',id:keep.sessionId})).savedThinking,keep.savedThinking);
  const db=new DatabaseSync(join(dir,'workspaces.sqlite'),{readOnly:true});
  try{
    const count=db.prepare('SELECT count(*) AS count FROM tori_thinking_diagnostic WHERE session_id=?');
    assert.equal(count.get(first.sessionId)?.count,0);
    assert.equal(count.get(keep.sessionId)?.count,1);
  }finally{db.close();}
  assert.ok(requests>=6);
  console.log('PASS: chronology, cold restart, nested versions, permanent deletion, sibling data, cancellation, unauthorized rejection, and next-turn model exclusion.');
}finally{await host.close();globalThis.fetch=localFetch;}
