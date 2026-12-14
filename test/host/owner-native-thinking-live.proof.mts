
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {resolve} from 'node:path';
import {createDisposableBranchTreeReviewDirectory,startDisposableBranchTreeReview} from '../../src/host/dedicated-branch-tree-launcher.ts';
import {acceptReasoning,parseBrowserReasoning,reconcileReasoning} from '../../src/browser/reasoning-view.ts';
const assetPath=resolve(process.argv[2]!);

const fixture=process.argv[3]==='--provider-fixture';
const originalFetch=globalThis.fetch;
const fixturePiece='Tori test Thinking canary '.repeat(24);
const fixtureFrames=48;
if(fixture){
  globalThis.fetch=async(input,init)=>{
    const url=new URL(typeof input==='string'?input:input instanceof URL?input.href:input.url);
    if(url.protocol==='http:'&&url.hostname==='127.0.0.1')return originalFetch(input,init);
    assert.equal(url.href,'https://api.z.ai/api/coding/paas/v4/chat/completions');
    const base={id:'tori-thinking-test',created:1,model:'glm-5.3-flash',object:'chat.completion.chunk'};
    const providerFrames=[
      ...Array.from({length:fixtureFrames},(_,i)=>({...base,choices:[{index:0,delta:{...(i===0?{role:'assistant'}:{}),reasoning_content:fixturePiece}}]})),
      {...base,choices:[{index:0,delta:{content:'Generated test reply.'}}]},
      {...base,choices:[{index:0,delta:{},finish_reason:'stop'}],usage:{prompt_tokens:5,completion_tokens:6,total_tokens:11}},
    ];
    let i=0, cancelled=false;
    const encoder=new TextEncoder();
    return new Response(new ReadableStream<Uint8Array>({
      async pull(controller){
        await new Promise(resolve=>setTimeout(resolve,14));
        if(cancelled)return;
        if(i===providerFrames.length){
          controller.enqueue(encoder.encode('data: [DONE]\n\n'));
          controller.close();
          return;
        }
        controller.enqueue(encoder.encode('data: '+JSON.stringify(providerFrames[i++])+'\n\n'));
      },
      cancel(){cancelled=true;},
    }),{headers:{'content-type':'text/event-stream'}});
  };
}

const keyPath=process.env.TORI_REVIEW_DEV_KEY_FILE!;
if(!fixture)assert.ok(keyPath,'Use the approved local development credential file.');
const controller=new AbortController();
const timer=setTimeout(()=>controller.abort(new Error('REVIEW_PROBE_TIMEOUT')),120_000);
let ready;
try{
  ready=await startDisposableBranchTreeReview(createDisposableBranchTreeReviewDirectory('glm-development'),assetPath,{
    mode:'glm-development',async readDevelopmentCredential(){if(fixture)return 'not-a-real.fixture-key';return (await readFile(keyPath,'utf8')).split(/\r?\n/,1)[0]!.trim();},
  });
  const boot=await fetch(ready.host.server.bootstrapUrl,{redirect:'manual',signal:controller.signal});
  assert.equal(boot.status,303);
  const cookie=boot.headers.getSetCookie()[0]?.split(';')[0];
  assert.ok(cookie);
  const origin=new URL(ready.host.server.bootstrapUrl).origin;
  const headers={Cookie:cookie,Origin:origin,'Content-Type':'application/json'};
  async function request(body?:unknown){
    const response=await fetch(origin+'/api/workspace',{headers,signal:controller.signal,
      ...(body?{method:'POST',body:JSON.stringify(body)}:{})});
    return {status:response.status,value:await response.json()};
  }
  const latest=async()=>(await request()).value;
  const scope=(view:any)=>{const {sessionId,revision,release}=view.nativeConversation.projection;return {sessionId,projectionRevision:revision,release};};
  const res=await fetch(origin+'/api/workspace/events',{headers,signal:controller.signal});
  assert.equal(res.status,200); const reader=res.body!.getReader(); const decoder=new TextDecoder();
  let buffer='';
  async function next(){
    while(!buffer.includes('\n\n')){
      const {value,done}=await reader.read();
      if(done)throw new Error('STREAM_ENDED');
      buffer+=decoder.decode(value,{stream:true});
    }
    const i=buffer.indexOf('\n\n'), frame=buffer.slice(0,i);
    buffer=buffer.slice(i+2);
    const [type,data]=frame.split('\n',2);
    return {type,data:data?.slice(6)};
  }
  async function run(stop:boolean, prompt:string){
    const sent=await request({action:'native-conversation',actionId:'tori.conversation.send',...scope(await latest()),text:prompt,requestId:randomUUID()});
    assert.ok(sent.status===200||sent.status===202,'Send refused: '+sent.status);
    let id:string|undefined, deltas=0, units=0, outcome, state, stopped=false, final, ended=false;
    while(!final){
      const ev=await next();
      if(ev.type==='event: workspace'&&ev.data){
        const view=JSON.parse(ev.data);
        if(view.run?.phase==='running')id??=view.run.id;
        if(id&&view.run?.id===id&&view.run.phase!=='running'&&view.run.phase!=='queued')final=view;
      }else if(ev.type==='event: reasoning'&&ev.data){
        const parsed=parseBrowserReasoning(ev.data);
        assert.ok(parsed,'Bad reasoning frame');
        if(id&&id===parsed.turnId){
          if(parsed.kind==='start')assert.equal(parsed.displayKind,'reasoning');
          if(parsed.kind==='end'){ended=true;outcome=parsed.outcome;}
          if(parsed.kind==='delta'){deltas++;units+=parsed.text.length;}
          state=acceptReasoning(state,id,parsed);
          if(stop&&deltas>=2&&!stopped){
            const view=await latest();
            const activeRunId=view.nativeConversation.projection.activeRunId;
            assert.equal(activeRunId,id,'Stop must target a still active run');
            const reply=await request({action:'native-conversation',actionId:'tori.conversation.stop',...scope(view),runId:id});
            assert.ok(reply.status===200||reply.status===202,'Stop refused: '+reply.status);
            state=undefined;stopped=true;
          }
        }
      }
    }
    assert.ok(deltas>=2,'Fewer than two native Thinking updates before terminal: '+deltas);
    const kept=reconcileReasoning(state,true,final.run);
    if(stop){
      assert.ok(stopped);
      assert.equal(final.run.phase,'cancelled');
      assert.equal(kept,undefined);
      const stoppedReply=final.messages.find((message:any)=>message.role==='assistant'&&message.replyToRun===id);
      assert.ok(!stoppedReply||!final.savedThinking?.some((entry:any)=>entry.replyId===stoppedReply.id));
    }else{
      assert.equal(final.run.phase,'completed');
      assert.ok(kept?.segment?.text.trim(),JSON.stringify({deltas,units,outcome,segmentInterrupted:state?.segment?.interrupted,unavailable:state?.unavailable,running:state?.segment?.running}));
      const matching=final.messages.filter((m:any)=>m.role==='assistant'&&m.replyToRun===id);
      assert.equal(matching.length,1);
      assert.ok(matching[0].text.trim());
      if(fixture){
        assert.equal(kept?.segment?.interrupted,undefined);
        assert.equal(deltas,fixtureFrames);
        assert.equal(units,fixtureFrames*fixturePiece.length);
        assert.ok(units>16_384);
        const {savedThinking,...ordinary}=final;
        assert.ok(!JSON.stringify(ordinary).includes(fixturePiece));
        const diagnostic=savedThinking?.find((entry:any)=>entry.replyId===matching[0].id);
        assert.equal(diagnostic?.displayKind,'reasoning');
        assert.equal(diagnostic.text,fixturePiece.repeat(fixtureFrames));
      }
    }
    return {deltas,phase:final.run.phase,ended,units,outcome,retained:!!kept};
  }
  const normal=await run(false,'Compute 17 plus 26. Give only the number.');
  const stopped=await run(true,'Find and justify the minimum number of comparisons needed to find both the minimum and maximum of 37 distinct items, and then give a general proof for odd and even n.');
  await reader.cancel();
  console.log(JSON.stringify({provider:'zai-coding-plan',model:'glm-5.3-flash',mode:fixture?'provider-wire fixture':'live provider',normal,stopped}));
}finally{clearTimeout(timer);controller.abort();try{if(ready)await ready.close();}finally{globalThis.fetch=originalFetch;}}
