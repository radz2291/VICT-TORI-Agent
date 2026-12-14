import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes,randomUUID} from 'node:crypto';
import {mkdir,mkdtemp,readFile,realpath,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import {startStandardLocalHost} from '../../src/host/standard-local-host.ts';
import {archivedDeleteEndpoint} from '../../src/browser/archived-delete-port.ts';

test('ordinary owner preserves long input and output and retains only reply-bound approved Thinking across cold reopen',async(t)=>{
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
  const longText='R04 fixture: '+String.fromCharCode(0x96ea).repeat(3090)+'x'.repeat(6099);
  const longReply=String.fromCharCode(0x6d77).repeat(48000)+'R04 fixture public output tail!';
  assert.equal(longText.length,9202);
  assert.equal(Buffer.byteLength(longText),15382);
  assert.equal(Buffer.byteLength(longReply),144031);
  const wireSawExact=(value:unknown,expected:string):boolean=>value===expected||
    (!!value&&typeof value==='object'&&Object.values(value).some(part=>wireSawExact(part,expected)));
  let mockedRequests=0;
  const localFetch=globalThis.fetch;
  t.mock.method(globalThis,'fetch',async(input:RequestInfo|URL,init?:RequestInit)=>{
    const url=new URL(input instanceof Request?input.url:String(input));
    if(url.protocol==='http:'&&url.hostname==='127.0.0.1')return localFetch(input,init);
    assert.equal(url.href,'https://api.z.ai/api/coding/paas/v4/chat/completions');
    const wire=String(init?.body??'');
    assert(!wire.includes(approved),'approved display must not feed a subsequent turn');
    mockedRequests++;
    if(mockedRequests===1)assert(wireSawExact(JSON.parse(wire),longText),'provider receives full accepted user input');
    const base={id:'tori-ordinary-retention-fixture',created:1,model:'glm-5.3-flash',object:'chat.completion.chunk'};
    const chunk=(delta:Record<string,unknown>,finish_reason?:string)=>'data: '+JSON.stringify({...base,choices:[{index:0,delta,finish_reason}]})+'\n\n';
    const content=mockedRequests===1?longReply:publicText;
    const replyParts=content.match(/[\s\S]{1,4803}/g)??[];
    const encoder=new TextEncoder();
    const stream=new ReadableStream({
      start(controller){controller.enqueue(encoder.encode(chunk({role:'assistant',reasoning_content:approved})));},
      async pull(controller){
        const part=replyParts.shift();
        if(part!==undefined){await delay(12);controller.enqueue(encoder.encode(chunk({content:part})));return;}
        controller.enqueue(encoder.encode(chunk({},'stop')+'data: [DONE]\n\n'));
        controller.close();
      },
    });
    return new Response(stream,{headers:{'content-type':'text/event-stream'}});
  });
  type Host=Awaited<ReturnType<typeof startStandardLocalHost>>;
  async function session(host:Host){
    const origin=host.server.origin;
    assert.equal((await fetch(origin+'/api/workspace')).status,401);
    const bootstrap=await fetch(host.server.bootstrapUrl,{redirect:'manual'});assert.equal(bootstrap.status,303);
    const cookie=bootstrap.headers.getSetCookie()[0]?.split(';')[0];assert(cookie);
    const request=(path:string,body?:unknown)=>fetch(origin+path,{headers:{origin,cookie,'content-type':'application/json'},
      ...(body?{method:'POST',body:JSON.stringify(body)}:{})});
    assert.equal((await request(archivedDeleteEndpoint)).status,404);
    const json=async(path:string,body?:unknown)=>{
      const response=await request(path,body),value=await response.json();
      assert(response.ok,JSON.stringify({path,status:response.status,value}));return value;
    };
    return {json,request,view:(body?:unknown)=>json('/api/workspace',body)};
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
    for(let i=0;i<80;i++){
      const state=await browser.view();
      if(state.run?.id!==before.run?.id&&state.run?.phase==='failed')throw Error('Fictional provider turn failed');
      if(state.run?.id!==before.run?.id&&state.run?.phase==='completed')return state;
      await delay(25);
    }
    throw Error('Fictional provider turn did not settle');
  }
  let host=await startStandardLocalHost({settings});
  try{
    const browser=await session(host);
    await configure(browser);
    await browser.view({action:'create-conversation'});
    const oversizedProjection=(await browser.view()).nativeConversation.projection;
    const rejected=await browser.request('/api/workspace',{action:'native-conversation',actionId:'tori.conversation.send',
      release:oversizedProjection.release,projectionRevision:oversizedProjection.revision,sessionId:oversizedProjection.sessionId,
      requestId:randomUUID(),text:'x'.repeat(24*1024+1)});
    assert.equal(rejected.status,413);
    assert.deepEqual(await rejected.json(),{error:'BODY_TOO_LARGE'});
    assert.equal(mockedRequests,0);
    const first=await send(browser,longText);
    assert.equal(first.qualificationMode,undefined);
    assert.equal(first.savedThinking?.length,1);
    const row=first.savedThinking[0];
    assert.equal(row.text,approved);
    assert.deepEqual(row.ordered.map((p:{kind:string})=>p.kind),['thinking','text']);
    assert(first.messages.some((m:{id:string;text:string;role:string})=>m.id===row.replyId&&m.text===longReply&&m.role==='assistant'));
    assert(!JSON.stringify(first.messages).includes(approved));
    assert(!JSON.stringify(first.nativeConversation.projection.transcriptData).includes(approved));
    await host.close();
    assert(!(await readFile(join(workspaceDirectory,'workspaces.sqlite'))).includes(Buffer.from(approved)));
    host=await startStandardLocalHost({settings});
    const cold=await session(host);
    const reopened=await cold.view({action:'select-session',id:first.sessionId});
    assert.deepEqual(reopened.savedThinking,first.savedThinking);
    assert(reopened.messages.some((m:{role:string;text:string})=>m.role==='user'&&m.text===longText));
    assert(reopened.messages.some((m:{role:string;text:string})=>m.role==='assistant'&&m.text===longReply));
    assert.equal(mockedRequests,1,'restart must not redispatch the completed turn');
    const sibling=await cold.view({action:'create-conversation'});
    assert.deepEqual(sibling.savedThinking,[]);
    await cold.view({action:'select-session',id:first.sessionId});
    const second=await send(cold,'Fictional question two after reopen.');
    assert.equal(second.savedThinking.length,2);
    assert.deepEqual(second.savedThinking[0],row);
    assert.notEqual(second.savedThinking[1].replyId,row.replyId);
    assert.equal(mockedRequests,2);
  }finally{await host.close();}
});
