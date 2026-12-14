import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes,randomUUID} from 'node:crypto';
import {mkdir,mkdtemp,readFile,realpath,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import {startStandardLocalHost} from '../../src/host/standard-local-host.ts';
import {archivedDeleteEndpoint} from '../../src/browser/archived-delete-port.ts';

test('ordinary same-selection credential rotation revokes pending Thinking',async(t)=>{
  const scratch=await mkdtemp(join(await realpath(tmpdir()),'tori-r04-retention-proof-'));
  const workspaceDirectory=join(scratch,'workspace'),assetsDirectory=join(scratch,'assets');
  const vaultKeyFile=join(scratch,'fictional-vault.key');
  await mkdir(workspaceDirectory,{mode:0o700});
  await mkdir(assetsDirectory,{mode:0o700});
  await writeFile(join(assetsDirectory,'index.html'),'<html>Fictional test only</html>');
  await writeFile(vaultKeyFile,randomBytes(32),{mode:0o600,flag:'wx'});
  const settings={workspaceDirectory,assetsDirectory,vaultKeyFile};
  const approved='Synthetic display-only canary 7c230e.';
  const publicText='Fictional public response.';
  const heldPublic='Fictional public response from the held request.';
  const nextQuestion='Fictional fourth question after rotating.';
  let nextWireCaptured=false;
  let mockedRequests=0;
  const early='Fictional pre-rotation approved display.';
  const late='Fictional post-rotation display must be revoked.';
  let finishRevokedStream:()=>void=()=>{};
  let beginMockedStream!:()=>void;
  const streamStarted=new Promise<void>(resolve=>beginMockedStream=resolve);
  const localFetch=globalThis.fetch;
  t.mock.method(globalThis,'fetch',async(input:RequestInfo|URL,init?:RequestInit)=>{
    const url=new URL(input instanceof Request?input.url:String(input));
    if(url.protocol==='http:'&&url.hostname==='127.0.0.1')return localFetch(input,init);
    assert.equal(url.href,'https://api.z.ai/api/coding/paas/v4/chat/completions');
    const wire=String(init?.body??'');
    assert(!wire.includes(approved),'approved display must not feed a subsequent turn');
    assert(!wire.includes(early)&&!wire.includes(late),'neither revoked segment may appear on any subsequent wire');
    if(wire.includes(nextQuestion)){
      assert(wire.includes(heldPublic),'the fourth request still receives the ordinary public reply');
      assert.equal(nextWireCaptured,false,'ordinary follow-up must have one wire dispatch');
      nextWireCaptured=true;
    }
    mockedRequests++;
    const base={id:'tori-ordinary-retention-fixture',created:1,model:'glm-5.3-flash',object:'chat.completion.chunk'};
    const chunk=(delta:Record<string,unknown>,finish_reason?:string)=>'data: '+JSON.stringify({...base,choices:[{index:0,delta,finish_reason}]})+'\n\n';
    if(wire.includes('Rotate this fictional connection')&&!wire.includes(nextQuestion)){
      const encoder=new TextEncoder();
      return new Response(new ReadableStream<Uint8Array>({start(controller){
        controller.enqueue(encoder.encode(chunk({role:'assistant',reasoning_content:early})));
        finishRevokedStream=()=>{
          controller.enqueue(encoder.encode(chunk({reasoning_content:late})+
            chunk({content:heldPublic})+chunk({},'stop')+'data: [DONE]\n\n'));
          controller.close();
        };
        beginMockedStream();
      }}),{headers:{'content-type':'text/event-stream'}});
    }
    return new Response(chunk({role:'assistant',reasoning_content:approved})+
      chunk({content:publicText})+chunk({},'stop')+'data: [DONE]\n\n',{headers:{'content-type':'text/event-stream'}});
  });
  type Host=Awaited<ReturnType<typeof startStandardLocalHost>>;
  async function session(host:Host){
    const origin=host.server.origin;
    assert.equal((await fetch(origin+'/api/workspace')).status,401);
    const bootstrap=await fetch(host.server.bootstrapUrl,{redirect:'manual'});assert.equal(bootstrap.status,303);
    const cookie=bootstrap.headers.getSetCookie()[0]?.split(';')[0];assert(cookie);
    const request=(path:string,body?:unknown,signal?:AbortSignal)=>fetch(origin+path,{signal,headers:{origin,cookie,'content-type':'application/json'},
      ...(body?{method:'POST',body:JSON.stringify(body)}:{})});
    assert.equal((await request(archivedDeleteEndpoint)).status,404);
    const json=async(path:string,body?:unknown)=>{
      const response=await request(path,body),value=await response.json();
      assert(response.ok,JSON.stringify({path,status:response.status,value}));return value;
    };
    return {json,view:(body?:unknown)=>json('/api/workspace',body),async events(){
      const abort=new AbortController();
      const response=await request('/api/workspace/events',undefined,abort.signal);
      assert.equal(response.status,200);
      assert.match(response.headers.get('content-type')??'',/^text\/event-stream/);
      assert(response.body);
      const reader=response.body.getReader(),decoder=new TextDecoder();
      const frames:string[]=[];
      let partial='';
      const drain=(async()=>{
        while(true){
          const {done,value}=await reader.read();
          if(done)return;
          partial+=decoder.decode(value,{stream:true});
          const split=partial.split('\n\n');
          partial=split.pop()!;
          frames.push(...split);
        }
      })().catch(error=>{if(!abort.signal.aborted)throw error;});
      return {frames,async close(){abort.abort();await drain;}};
    }};
  }
  type Browser=Awaited<ReturnType<typeof session>>;
  async function configure(browser:Browser){
    const endpoint='/api/environment/connections';
    let connections=await browser.json(endpoint);assert.deepEqual(connections.connections,[]);
    connections=(await browser.json(endpoint,{action:'add',revision:connections.revision,label:'Fictional coding-plan test',
      routeId:'mastra-api:zai-coding-plan',modelIds:['glm-5.3-flash'],secret:'fictional-test-credential.not-real'})).view;
    const connectionId=connections.connections[0].id;
    connections=(await browser.json(endpoint,{action:'set-enabled',revision:connections.revision,connectionId,enabled:true})).view;
    assert.equal(connections.connections[0].capabilities['glm-5.3-flash'].thinking,'supported');
    await browser.json(endpoint,{action:'set-default',revision:connections.revision,
      selection:{connectionId,modelId:'glm-5.3-flash',modeId:'chat-only',tools:[]}});
  }
  async function send(browser:Browser,text:string){
    const before=await browser.view(), projection=before.nativeConversation.projection;
    await browser.view({action:'native-conversation',actionId:'tori.conversation.send',release:projection.release,
      projectionRevision:projection.revision,sessionId:projection.sessionId,requestId:randomUUID(),text});
    for(let i=0;i<200;i++){
      const state=await browser.view();
      if(state.run?.id!==before.run?.id&&state.run?.phase==='failed')throw Error('Fictional provider turn failed');
      if(state.run?.id!==before.run?.id&&state.run?.phase==='completed')return state;
      await delay(25);
    }
    throw Error('Fictional provider turn did not settle');
  }
  let host=await startStandardLocalHost({settings});
  let events:Awaited<ReturnType<Browser['events']>>|undefined;
  try{
    const browser=await session(host);
    await configure(browser);
    await browser.view({action:'create-conversation'});
    const first=await send(browser,'Fictional question one.');
    assert.equal(first.qualificationMode,undefined);
    assert.equal(first.savedThinking?.length,1);
    const row=first.savedThinking[0];
    assert.equal(row.text,approved);
    assert.deepEqual(row.ordered.map((p:{kind:string})=>p.kind),['thinking','text']);
    assert(first.messages.some((m:{id:string;text:string;role:string})=>m.id===row.replyId&&m.text===publicText&&m.role==='assistant'));
    assert(!JSON.stringify(first.messages).includes(approved));
    assert(!JSON.stringify(first.nativeConversation.projection.transcriptData).includes(approved));
    await host.close();
    assert(!(await readFile(join(workspaceDirectory,'workspaces.sqlite'))).includes(Buffer.from(approved)));
    host=await startStandardLocalHost({settings});
    const cold=await session(host);
    const reopened=await cold.view({action:'select-session',id:first.sessionId});
    assert.deepEqual(reopened.savedThinking,first.savedThinking);
    const sibling=await cold.view({action:'create-conversation'});
    assert.deepEqual(sibling.savedThinking,[]);
    await cold.view({action:'select-session',id:first.sessionId});
    const second=await send(cold,'Fictional question two after reopen.');
    assert.equal(second.savedThinking.length,2);
    assert.deepEqual(second.savedThinking[0],row);
    assert.notEqual(second.savedThinking[1].replyId,row.replyId);
    assert.equal(mockedRequests,2);
    events=await cold.events();
    const pending=send(cold,'Rotate this fictional connection while the turn runs.');
    try{
      const entered=await Promise.race([streamStarted.then(()=>true),delay(3000,false)]);
      assert(entered,'the exact mock transport must already have accepted the turn');
      await delay(100);
      const endpoint='/api/environment/connections';
      const before=await cold.json(endpoint);
      const rotated=(await cold.json(endpoint,{action:'rotate',revision:before.revision,
        connectionId:before.connections[0].id,secret:'fictional-new-credential.not-real'})).view;
      assert.deepEqual(rotated.defaultSelection,before.defaultSelection,'same selection kept');
      assert.equal(rotated.connections[0].id,before.connections[0].id);
      assert(rotated.connections[0].revision>before.connections[0].revision);
    }finally{finishRevokedStream();}
    const revoked=await pending;
    assert.deepEqual(revoked.savedThinking,second.savedThinking);
    assert(!JSON.stringify(revoked).includes(late));
    assert.equal(revoked.messages.filter((m:{role:string;text:string})=>m.role==='assistant'&&m.text===heldPublic).length,1);
    assert.equal(mockedRequests,3);
    for(let i=0;i<80&&!events.frames.some(frame=>frame.startsWith('event: workspace')&&
      frame.includes(heldPublic)&&frame.includes('"phase":"completed"'));i++)await delay(25);
    assert(events.frames.some(frame=>frame.startsWith('event: workspace')&&
      frame.includes(heldPublic)&&frame.includes('"phase":"completed"')),'SSE delivers the completed public reply');
    assert(!events.frames.some(frame=>frame.includes(late)),'SSE must not deliver post-rotation diagnostic text');

    const next=await send(cold,nextQuestion);
    assert.equal(nextWireCaptured,true);
    assert.equal(mockedRequests,4);
    assert.equal(next.savedThinking.length,3,'the new connection may retain its own approved reply only');
    assert(!JSON.stringify(next.savedThinking).includes(early)&&!JSON.stringify(next.savedThinking).includes(late));
  }finally{finishRevokedStream=()=>{};await events?.close();await host.close();}
});
