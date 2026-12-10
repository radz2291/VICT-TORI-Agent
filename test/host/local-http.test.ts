import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test, { type TestContext } from 'node:test';
import { renderPlanReadyPage } from '../../src/host/chatgpt-plan-return.ts';
import { startLocalWorkspaceServer } from '../../src/host/local-http.ts';
import { AgentReasoningLiveHub } from '@victframework/runtime';
import { AGENT_REASONING_SCHEMA } from '@victframework/contracts';
import type { NativeConversationRequest, WorkspaceView } from '../../src/browser/port.ts';

async function setup(t: TestContext, inspectNative?: Parameters<typeof startLocalWorkspaceServer>[0]["inspectNative"],
  dispatchInstalledConversation?: (request: NativeConversationRequest) => Promise<boolean>,
  selectModel?: (id:string,revision:number)=>Promise<void>) {
  const root = mkdtempSync(join(tmpdir(), 'tori-local-http-test-'));
  mkdirSync(join(root, 'assets'));
  writeFileSync(join(root, 'index.html'), '<title>Synthetic Tori test</title>');
  writeFileSync(join(root, 'assets', 'index-test.js'), 'export const pass = true;');
  writeFileSync(join(root, 'not-allowed.txt'), 'synthetic non-build file');
  const ids = new Set<string>();
  let unsubscribeCount = 0;
  const host = await startLocalWorkspaceServer({ assetsDir: root, inspectNative, createWorkspacePort(id) {
    ids.add(id);
    let view: WorkspaceView = {revision: 1, sessions: [], agents: [], sessionId: null, agentId: null, messages: [], run: null};
    const listeners = new Set<(value: WorkspaceView) => void>();
    const publish = (patch: Partial<WorkspaceView>) => {
      view = { ...view, ...patch, revision: view.revision + 1 };
      for (const listen of listeners) listen(view);
    };
    return {
      ...(dispatchInstalledConversation ? { dispatchInstalledConversation } : {}),
      ...(selectModel ? { selectModel } : {}),
      read: async () => view,
      subscribe: (receive) => { listeners.add(receive); return () => { listeners.delete(receive); unsubscribeCount++; }; },
      selectSession: async (id) => publish({sessionId: id}),
      selectAgent: async (id) => publish({agentId: id}),
      send: async (text) => publish({messages: [{id: 'm1', role: 'user', text}]}),
      stop: async () => publish({run: null}),
    };
  } });
  t.after(async () => { await host.close(); rmSync(root, { recursive: true, force: true }); });
  const authorize = async (url: string) => {
    const response = await fetch(url, { redirect: 'manual' });
    assert.equal(response.status, 303);
    assert.equal(response.headers.get('location'), '/');
    const cookie = response.headers.get('set-cookie')!;
    assert.match(cookie, /; HttpOnly; SameSite=Strict;/);
    assert.equal(cookie.includes(url.split('/').at(-1)!), false);
    return cookie.split(';')[0];
  };
  const get = (cookie?: string, path = '/api/workspace') => fetch(host.origin + path, { headers: cookie ? { Cookie: cookie } : {} });
  const post = (cookie: string | undefined, body: unknown, origin?: string) => fetch(host.origin + '/api/workspace', {
    method: 'POST', headers: { ...(cookie ? {Cookie: cookie} : {}), ...(origin ? {Origin: origin} : {}), 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  return { host, ids, authorize, get, post, unsubscribeCount: () => unsubscribeCount };
}

test('requires a one-use local bootstrap, protects assets and denies an unexpected Host', async (t) => {
  const { host, ids, authorize, get, post } = await setup(t);
  assert.equal(await get().then((r) => r.status), 401);
  assert.equal(await post(undefined, {action: 'stop'}, host.origin).then((r) => r.status), 401);
  assert.equal(await get(undefined, '/').then((r) => r.status), 401);
  const wrongHost = await new Promise<number | undefined>((resolve, reject) => {
    request(host.origin + '/api/workspace', { headers: {Host: 'untrusted.invalid'} }, (r) => { resolve(r.statusCode); r.resume(); }).on('error', reject).end();
  });
  assert.equal(wrongHost, 421);
  const cookie = await authorize(host.bootstrapUrl);
  assert.equal(await fetch(host.bootstrapUrl).then((r) => r.status), 401);
  assert.equal(ids.size, 1);
  assert.match(await get(cookie, '/').then((r) => r.text()), /Synthetic Tori test/);
  assert.equal(await get(cookie, '/assets/index-test.js').then((r) => r.status), 200);
  assert.equal(await get(cookie, '/not-allowed.txt').then((r) => r.status), 404);
  assert.equal(await get(cookie, '/assets/%2e%2e%2fnot-allowed.txt').then((r) => r.status), 404);
});

test('allows only closed same-origin actions, and does not share browser-session selection', async (t) => {
  const { host, ids, authorize, get, post } = await setup(t);
  const a = await authorize(host.bootstrapUrl);
  const b = await authorize(host.issueBootstrapUrl());
  assert.equal(ids.size, 2);
  assert.equal(await post(a, {action: 'select-session', id: 'first'}, 'http://evil.invalid').then((r) => r.status), 403);
  assert.equal(await post(a, {action: 'select-session', id: 'first'}).then((r) => r.status), 403);
  assert.equal(await post(a, {action: 'stop', threadId: 'foreign'}, host.origin).then((r) => r.status), 400);
  assert.equal(await post(a, {action: 'send', text: 'x'.repeat(30_000)}, host.origin).then((r) => r.status), 413);
  const selected = await post(a, {action: 'select-session', id: 'first'}, host.origin).then((r) => r.json());
  assert.equal(selected.sessionId, 'first');
  assert.equal(await get(b).then((r) => r.json()).then((v) => v.sessionId), null);
});

test('streams a named workspace event on connect and after a write; disconnect unsubscribes', async (t) => {
  const { host, authorize, get, post, unsubscribeCount } = await setup(t);
  const cookie = await authorize(host.bootstrapUrl);
  const response = await get(cookie, '/api/workspace/events');
  assert.match(response.headers.get('content-type')!, /^text\/event-stream/);
  const reader = response.body!.getReader();
  const readerText = async () => new TextDecoder().decode((await reader.read()).value);
  try {
    assert.match(await readerText(), /^event: workspace\ndata: \{"revision":1,/);
    const changed = await post(cookie, {action: 'send', text: 'Hi.'}, host.origin).then((r) => r.json());
    assert.equal(changed.messages[0].text, 'Hi.');
    assert.match(await readerText(), /^event: workspace\ndata: \{"revision":2,.*Hi\./);
  } finally { await reader.cancel(); }
  const end = Date.now() + 1500;
  while (!unsubscribeCount() && Date.now() < end) await new Promise((r) => setTimeout(r, 20));
  assert.equal(unsubscribeCount(), 1);
});

test('workspace accepts long turns exactly and applies the same UTF-8 byte limit to fixed and chunked JSON', async (t) => {
  const {host, authorize, get, post} = await setup(t);
  const cookie = await authorize(host.bootstrapUrl);
  const prompt = 'x'.repeat(9_000) + 'é文🙂';
  for (const metadata of [{}, {sessionId:'s1', requestId:'12345678-1234-1234-1234-123456789abc'}]) {
    const accepted = await post(cookie, {action:'send', text:prompt, ...metadata}, host.origin);
    assert.equal(accepted.status, 200);
    assert.equal((await accepted.json()).messages[0].text, prompt);
  }
  const chunked = (chunks: Buffer[]) => new Promise<{status: number | undefined; error: string}>((resolve,reject) => {
    const outgoing = request(host.origin + '/api/workspace', {method:'POST',headers:{
      Cookie:cookie, Origin:host.origin, 'Content-Type':'application/json', 'Transfer-Encoding':'chunked',
    }}, (response) => {
      const body: Buffer[] = [];
      response.on('data',(chunk: Buffer) => body.push(chunk));
      response.on('error',reject);
      response.on('end',() => resolve({status:response.statusCode,error:JSON.parse(Buffer.concat(body).toString()).error}));
    });
    outgoing.on('error',reject);
    for (const chunk of chunks) outgoing.write(chunk);
    outgoing.end();
  });
  const tooLarge = {action:'send',text:'🙂'.repeat(6_200)};
  const fixed = await post(cookie, tooLarge, host.origin);
  assert.equal(fixed.status,413);
  assert.equal((await fixed.json()).error,'BODY_TOO_LARGE');
  const bytes = Buffer.from(JSON.stringify(tooLarge));
  assert.deepEqual(await chunked([bytes.subarray(0,12_000),bytes.subarray(12_000)]),{status:413,error:'BODY_TOO_LARGE'});
  assert.deepEqual(await chunked([Buffer.from('{"action":"send","text":"'),Buffer.from([0xff]),Buffer.from('"}')]),
    {status:400,error:'INVALID_ACTION'});
  assert.equal((await (await get(cookie)).json()).messages[0].text,prompt);
});

test('workspace SSE keeps full snapshots under backpressure and serves the exact settled answer after reconnect', {timeout:10_000}, async (t) => {
  const root = mkdtempSync(join(tmpdir(), 'tori-slow-workspace-'));
  let view: WorkspaceView = {revision:1,sessions:[],agents:[],sessionId:'s',agentId:'a',messages:[],run:null};
  const listeners = new Set<(value: WorkspaceView) => void>();
  const host = await startLocalWorkspaceServer({assetsDir:root,createWorkspacePort:() => ({
    read:async()=>view,
    subscribe(receive){listeners.add(receive);return()=>{listeners.delete(receive);};},
    async selectSession(){}, async selectAgent(){}, async send(){}, async stop(){},
  })});
  t.after(async()=>{await host.close();rmSync(root,{recursive:true,force:true});});
  const signIn = await fetch(host.bootstrapUrl,{redirect:'manual',signal:t.signal});
  assert.equal(signIn.status,303);
  const cookie = signIn.headers.get('set-cookie')!.split(';')[0];
  const openEvents = async () => {
    const response = await fetch(host.origin+'/api/workspace/events',{headers:{Cookie:cookie},signal:t.signal});
    assert.equal(response.status,200);
    const reader = response.body!.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    return {
      async next(): Promise<WorkspaceView> {
        while (!buffer.includes('\n\n')) {
          const chunk = await reader.read();
          assert.equal(chunk.done,false,'SSE disconnected before delivering a complete snapshot');
          buffer += decoder.decode(chunk.value,{stream:true});
        }
        const end = buffer.indexOf('\n\n');
        const frame = buffer.slice(0,end);
        buffer = buffer.slice(end+2);
        assert.match(frame,/^event: workspace\ndata: /);
        return JSON.parse(frame.slice('event: workspace\ndata: '.length));
      },
      cancel:()=>reader.cancel(),
    };
  };
  const publish = (revision: number, text: string, phase: 'running'|'completed') => {
    view = {...view,revision,messages:[{id:'answer',role:'assistant',text}],run:{id:'run',phase,activity:[],tools:[]}};
    for (const receive of listeners) receive(view);
  };
  const large = 'é🙂'.repeat(50_000);
  const events = await openEvents();
  try {
    assert.equal((await events.next()).revision,1);
    // Stop pulling and publish three views before the first oversized write can drain.
    publish(2,large,'running');
    publish(3,large+' intermediate','running');
    publish(4,large+' exact live tail','running');
    const buffered = await events.next();
    assert.equal(buffered.revision,2);
    assert.equal(buffered.messages[0].text,large);
    const latest = await events.next();
    assert.equal(latest.revision,4);
    assert.equal(latest.messages[0].text,large+' exact live tail');
  } finally {await events.cancel();}
  const final = large+' exact settled tail';
  publish(5,final,'completed');
  const recovered = await openEvents();
  try {
    const settled = await recovered.next();
    assert.equal(settled.revision,5);
    assert.equal(settled.run?.phase,'completed');
    assert.equal(settled.messages[0].text,final);
  } finally {await recovered.cancel();}
  const snapshot = await fetch(host.origin+'/api/workspace',{headers:{Cookie:cookie},signal:t.signal});
  assert.equal((await snapshot.json()).messages[0].text,final);
});

test('SSE forwards authorized reasoning only live; GET and reconnect never replay text', async(t)=>{
  const root=mkdtempSync(join(tmpdir(),'tori-reasoning-http-'));
  writeFileSync(join(root,'index.html'),'<title>Synthetic reasoning test</title>');
  const scope={streamId:'stream',actorId:'owner',workspaceId:'private',threadId:'thread',turnId:'turn'};
  const hub=new AgentReasoningLiveHub<string>({authorize:(principal,registered)=>principal===registered.actorId});
  const publisher=hub.register(scope)!;
  let notice:()=>void=()=>{};
  let attached=new Promise<void>(resolve=>{notice=resolve;});
  let ordinal=0;
  const running:WorkspaceView={revision:1,sessions:[],agents:[],sessionId:null,agentId:null,messages:[],
    run:{id:scope.turnId,phase:'running',tools:[],activity:[]}};
  const host=await startLocalWorkspaceServer({assetsDir:root,createWorkspacePort(){
    const principal=++ordinal===1?'owner':'stranger';
    return {
      read:async()=>running,
      subscribe:()=>()=>{},
      async selectSession(){},async selectAgent(){},async send(){},async stop(){},
      async openReasoning(turnId,signal){
        if(turnId!==scope.turnId)return;
        const subscription=await hub.subscribe(principal,scope.streamId,signal);
        notice();
        return subscription?{scope,subscription}:undefined;
      },
    };
  }});
  t.after(async()=>{publisher.finish('cancelled');await host.close();rmSync(root,{recursive:true,force:true});});
  const cookie=async(url:string)=>(await fetch(url,{redirect:'manual'})).headers.get('set-cookie')!.split(';')[0]!;
  const owner=await cookie(host.bootstrapUrl);
  const foreign=await cookie(host.issueBootstrapUrl());
  const open=(who:string,signal:AbortSignal)=>fetch(host.origin+'/api/workspace/events',{headers:{Cookie:who},signal});
  const read=async(reader:ReadableStreamDefaultReader<Uint8Array>, contains:RegExp)=>{
    let text='';
    while(!contains.test(text)){
      const chunk=await reader.read();
      if(chunk.done)break;
      text+=new TextDecoder().decode(chunk.value);
      if(text.length>20000)throw new Error('Unexpectedly large stream');
    }
    assert.match(text,contains);
    return text;
  };
  const controller=new AbortController();
  try{
    const stream=await open(owner,controller.signal);
    const reader=stream.body!.getReader();
    await attached;
    const prefix={...scope,schema:AGENT_REASONING_SCHEMA,segmentId:'part'};
    assert.ok(publisher.publish({...prefix,seq:1,kind:'reasoning.started',displayKind:'summary'}));
    assert.ok(publisher.publish({...prefix,seq:2,kind:'reasoning.delta',delta:'Synthetic live summary.'}));
    const seen=await read(reader,/Synthetic live summary\./);
    assert.match(seen,/event: workspace/);
    assert.match(seen,/event: reasoning/);
    assert.doesNotMatch(seen,/actorId|workspaceId|threadId|streamId/);
    assert.doesNotMatch(await fetch(host.origin+'/api/workspace',{headers:{Cookie:owner}}).then(r=>r.text()),/Synthetic live summary/);
    await reader.cancel();
    const second=await open(owner,controller.signal);
    const next=await read(second.body!.getReader(),/"kind":"unavailable"/);
    assert.doesNotMatch(next,/Synthetic live summary/);
    attached=new Promise(resolve=>{notice=resolve;});
    const denied=await open(foreign,controller.signal);
    const deniedReader=denied.body!.getReader();
    await attached;
    assert.doesNotMatch(await read(deniedReader,/event: workspace/),/event: reasoning|Synthetic live summary/);
  } finally {controller.abort();}
});

test('sign-in return opens from a local page without weakening the cross-site guard',async(t)=>{
  const {host,authorize}=await setup(t);
  const original=await fetch(host.bootstrapUrl,{headers:{'Sec-Fetch-Site':'cross-site'},redirect:'manual'});
  assert.equal(original.status,403);
  const page=renderPlanReadyPage(host.bootstrapUrl);
  const link=page.match(/href="([^"]+)"/)?.[1];
  assert.equal(link,host.bootstrapUrl);
  const local=await fetch(link!,{headers:{'Sec-Fetch-Site':'same-site'},redirect:'manual'});
  assert.equal(local.status,303);
  assert.match(local.headers.get('set-cookie')??'',/SameSite=Strict/);
  assert.throws(()=>renderPlanReadyPage('http://example.com/'),/TORI_PLAN_RETURN_UNAVAILABLE/);
  await assert.rejects(authorize(host.bootstrapUrl));
});


test('native inspection is opt-in, authenticated, read-only and rejects stale evidence', async (t) => {
  const path = '/api/inspection/native';
  let reads = 0;
  const qualification = await setup(t, async () => { reads++; return { state: 'stale' }; });
  assert.equal((await qualification.get(undefined, path)).status, 401);
  const cookie = await qualification.authorize(qualification.host.bootstrapUrl);
  const wrongOrigin = await fetch(qualification.host.origin + path, { headers: {
    Cookie: cookie, Origin: 'https://other.invalid',
  } });
  assert.equal(wrongOrigin.status, 403);
  const unsupportedMethod = await fetch(qualification.host.origin + path, {
    method: 'POST', headers: { Cookie: cookie },
  });
  assert.equal(unsupportedMethod.status, 405);
  assert.equal(unsupportedMethod.headers.get('allow'), 'GET');
  assert.equal((await qualification.get(cookie, path + '?file=other.yaml')).status, 404);
  assert.equal(reads, 0);
  const native = await qualification.get(cookie, path);
  assert.equal(native.status, 409);
  assert.equal(native.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await native.json(), { state: 'stale' });
  assert.equal(reads, 1);
  const ordinary = await setup(t);
  const ordinaryCookie = await ordinary.authorize(ordinary.host.bootstrapUrl);
  assert.equal((await ordinary.get(ordinaryCookie, path)).status, 404);
});

test('native required transport refuses legacy shortcuts and accepts only the exact authenticated envelope', async (t) => {
  const accepted: NativeConversationRequest[] = [];
  const { host, authorize, post } = await setup(t, undefined, async request => {
    if (request.sessionId !== 'private-session') return false;
    if(request.actionId==='tori.conversation.send'&&request.text==='controlled admission fault')
      throw Error('PRIVATE_RUNTIME_DIAGNOSTIC');
    accepted.push(request);
    return true;
  });
  const cookie = await authorize(host.bootstrapUrl);
  const base = { action:'native-conversation', sessionId:'private-session', projectionRevision:8,
    release:{applicationVersion:'v1_abcd',selectionOccurrence:'selection-1',conversationSourceDigest:'v1_source'} };
  const send = { ...base, actionId:'tori.conversation.send', text:'exact text',
    requestId:'0c31a454-dda9-4cf4-b624-8c1096c4ff35' };
  const stop = { ...base, actionId:'tori.conversation.stop', runId:'run-1' };
  const status = (value:unknown) => post(cookie,value,host.origin).then(response=>response.status);
  assert.equal(await post(undefined,send,host.origin).then(response=>response.status),401);
  assert.equal(await post(cookie,send,'http://unrelated.invalid').then(response=>response.status),403);
  assert.equal(await status({action:'send',text:'legacy'}),409);
  assert.equal(await status({action:'stop'}),409);
  assert.equal(await status({...send,actorId:'browser-claim'}),400);
  assert.equal(await status({...send,release:{...base.release,actorId:'browser-claim'}}),400);
  assert.equal(await status({...send,requestId:'invalid'}),400);
  assert.equal(await status({...stop,projectionRevision:-1}),400);
  assert.equal(await status({...stop,sessionId:'wrong-session'}),409);
  const threw=await post(cookie,{...send,text:'controlled admission fault'},host.origin);
  assert.equal(threw.status,409);
  assert.deepEqual(await threw.json(),{error:'CONVERSATION_ACTION_UNAVAILABLE'});
  assert.deepEqual(accepted,[]);
  assert.equal(await status(send),200);
  assert.equal(await status(stop),200);
  assert.deepEqual(accepted.map(({actionId})=>actionId),[send.actionId,stop.actionId]);
});

test('model selection requires authenticated same-origin writes and exact revision', async (t) => {
  let revision=1;
  const selections:string[]=[];
  const {host,authorize,post}=await setup(t,undefined,undefined,async (id,expected)=>{
    if(expected!==revision||id!=='eligible-model')throw Error('PRIVATE_PROVIDER_DETAILS');
    revision++;
    selections.push(id);
  });
  const request={action:'select-model',modelId:'eligible-model',settingsRevision:1};
  assert.equal((await post(undefined,request,host.origin)).status,401);
  const cookie=await authorize(host.bootstrapUrl);
  assert.equal((await post(cookie,request,'http://unrelated.invalid')).status,403);
  assert.equal((await post(cookie,{...request,authority:'forged'},host.origin)).status,400);
  assert.equal((await post(cookie,{...request,settingsRevision:1.1},host.origin)).status,400);
  assert.equal((await post(cookie,request,host.origin)).status,200);
  const stale=await post(cookie,request,host.origin);
  assert.equal(stale.status,409);
  assert.deepEqual(await stale.json(),{error:'MODEL_SELECTION_REJECTED'});
  assert.deepEqual(selections,['eligible-model']);
});
