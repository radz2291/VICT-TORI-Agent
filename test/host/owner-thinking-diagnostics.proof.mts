import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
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
  return async (command?:object)=>{
    const res=await localFetch(origin+'/api/workspace',{headers:{origin,cookie,'content-type':'application/json'},
      ...(command?{method:'POST',body:JSON.stringify(command)}:{})});
    assert.equal(res.status,200);
    return res.json();
  };
}
let host=await startDisposableBranchTreeReview(dir,assets,options);
try{
  let view=await connect(host.host.server.bootstrapUrl);
  async function send(text:string){
    const initial=await view(),p=initial.nativeConversation.projection;
    await view({action:'native-conversation',actionId:'tori.conversation.send',release:p.release,
      projectionRevision:p.revision,sessionId:p.sessionId,requestId:randomUUID(),text});
    for(let i=0;i<130;i++){
      const state=await view();
      if(state.run?.id!==initial.run?.id){
        if(state.run?.phase==='completed')return state;
        if(state.run?.phase==='failed')throw Error('Fixture dispatch failed');
      }
      await delay(50);
    }
    throw Error('Timed out awaiting completed response');
  }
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
  const after=await view();
  assert.deepEqual(after.savedThinking,first.savedThinking);
  const sibling=await view({action:'create-conversation'});
  assert.deepEqual(sibling.savedThinking,[]);
  await view({action:'select-session',id:first.sessionId});
  const second=await send('Fixture question two after restart.');
  assert.equal(second.savedThinking.length,2);
  assert.equal(second.savedThinking[0].replyId,reply);
  assert.equal(requests,2);
  console.log('PASS: live-style append, reply identity, encrypted SQLite, unauthorized rejection, restart persistence, workspace isolation, next-turn model exclusion.');
}finally{await host.close();globalThis.fetch=localFetch;}
