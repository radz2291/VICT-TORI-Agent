import assert from 'node:assert/strict';
import {randomBytes,randomUUID} from 'node:crypto';
import {mkdtempSync,realpathSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {basename,dirname,join} from 'node:path';
import test from 'node:test';
import {createOpenAiApiProvider,OPENAI_API_ROUTE} from '../../src/host/openai-api-provider.ts';
import {startLocalWorkspaceServer} from '../../src/host/local-http.ts';
import {openOwnerConfiguredNativeConversation} from '../../src/host/native-fixture.ts';
import {createWorkspacePorts} from '../../src/host/workspace-projection.ts';

const secret='sk-project-tori-fixture-never-live';
const modelId='gpt-4.1-mini';
const answer='The API-key connection worked.';
const requestOrigin='https://api.openai.com';
const jsonHeaders={'content-type':'application/json'};

function syntheticStream(){
  const item={id:'msg_fixture',type:'message',role:'assistant',status:'in_progress',content:[]};
  const content={type:'output_text',text:answer,annotations:[]};
  const usage={input_tokens:7,output_tokens:7,total_tokens:14,input_tokens_details:{cached_tokens:0},output_tokens_details:{reasoning_tokens:0}};
  const response={id:'resp_fixture',object:'response',model:modelId,created_at:1,status:'in_progress'};
  const events=[
    {type:'response.created',response},
    {type:'response.output_item.added',output_index:0,item},
    {type:'response.output_text.delta',item_id:item.id,output_index:0,content_index:0,delta:answer},
    {type:'response.output_item.done',output_index:0,item:{...item,status:'completed',content:[content]}},
    {type:'response.completed',response:{...response,status:'completed',usage}},
  ];
  return new Response(events.map(e=>'data: '+JSON.stringify(e)+'\n\n').join(''),{headers:{'content-type':'text/event-stream'}});
}

test('OpenAI API-key route probes only its approved model and does not expose rejected provider data',async()=>{
  let status=200;
  let calls=0;
  const provider=createOpenAiApiProvider({request:async(input,init)=>{
    calls++;
    assert.equal(String(input),requestOrigin+'/v1/models/'+modelId);
    assert.equal(new Headers(init?.headers).get('authorization'),'Bearer '+secret);
    assert.equal(init?.redirect,'error');
    return new Response(JSON.stringify({id:modelId}),{status,headers:jsonHeaders});
  }});
  assert.equal(await provider.probe(modelId,'not-an-api-key'),'invalid-credential');
  assert.equal(await provider.probe('unsupported-model',secret),'unsupported');
  assert.equal(calls,0);
  for(const [code,expected] of [[200,'passed'],[401,'invalid-credential'],[404,'unsupported'],[429,'unavailable']] as const){
    status=code;
    assert.equal(await provider.probe(modelId,secret),expected);
  }
  await assert.rejects(provider.prepare(modelId,secret,{id:'fixture',revision:'1',provider:'openai',
    routerModel:'openai/gpt-5-mini'}),/TORI_OPENAI_API_MODEL_UNAVAILABLE/);
});

test('Environment API-key setup routes a real Mastra SDK request to OpenAI with fake transport',async()=>{
  const base=realpathSync(tmpdir());
  const directory=mkdtempSync(join(base,'tori-openai-api-fixture-'));
  const vaultKey=randomBytes(32);
  let runtime:Awaited<ReturnType<typeof openOwnerConfiguredNativeConversation>>|undefined;
  let server:Awaited<ReturnType<typeof startLocalWorkspaceServer>>|undefined;
  const originalFetch=globalThis.fetch;
  const outbound:string[]=[];
  const intercepted:typeof fetch=async(input,init)=>{
    const request=new Request(input,init);
    const url=new URL(request.url);
    if(url.hostname==='127.0.0.1')return originalFetch(input,init);
    assert.equal(url.origin,requestOrigin);
    assert.equal(request.headers.get('authorization'),'Bearer '+secret);
    outbound.push(request.method+' '+url.pathname);
    if(request.method==='GET'&&url.pathname==='/v1/models/'+modelId)
      return new Response(JSON.stringify({id:modelId}),{headers:jsonHeaders});
    if(request.method==='POST'&&url.pathname==='/v1/responses'){
      const body=await request.json();
      assert.equal(body.model,modelId);
      assert.doesNotMatch(JSON.stringify(body),/sk-project-tori-fixture/);
      return syntheticStream();
    }
    throw Error('Unexpected external route: '+url.origin+url.pathname);
  };
  globalThis.fetch=intercepted;
  try{
    const adapters=[createOpenAiApiProvider({request:intercepted})];
    runtime=await openOwnerConfiguredNativeConversation({directory,vaultKey,adapters,modeId:'chat-only'});
    server=await startLocalWorkspaceServer({assetsDir:directory,providerConnections:runtime.providerConnections,
      createWorkspacePort:createWorkspacePorts(runtime,{qualificationMode:'synthetic',installedConversation:runtime.installedConversation})});
    const boot=await originalFetch(server.bootstrapUrl,{redirect:'manual'});
    assert.equal(boot.status,303);
    const cookie=boot.headers.getSetCookie()[0]!.split(';')[0]!;
    const origin=server.origin;
    const get=async(path:string)=>originalFetch(origin+path,{headers:{Cookie:cookie}});
    const post=async(path:string,body:unknown)=>originalFetch(origin+path,{
      method:'POST',headers:{Cookie:cookie,Origin:origin,'Content-Type':'application/json'},body:JSON.stringify(body),
    });
    const path='/api/environment/connections';
    const workspace='/api/workspace';
    const initial=await (await get(path)).json();
    assert.equal(initial.defaultSelection,undefined);
    assert.equal(initial.routes[0].id,OPENAI_API_ROUTE);
    const addedResponse=await post(path,{action:'add',revision:initial.revision,label:'OpenAI development',
      routeId:OPENAI_API_ROUTE,modelIds:[modelId],secret});
    assert.equal(addedResponse.status,200);
    const addedText=await addedResponse.text();
    assert.ok(!addedText.includes(secret));
    const added=JSON.parse(addedText).view;
    const {id:connectionId}=added.connections[0];
    const probe=await post(path,{action:'test',revision:added.revision,connectionId,modelId});
    assert.equal((await probe.json()).check,'passed');
    const enabledResponse=await post(path,{action:'set-enabled',revision:added.revision,connectionId,enabled:true});
    assert.equal(enabledResponse.status,200);
    const enabled=(await enabledResponse.json()).view;
    const selection={connectionId,modelId,modeId:initial.modes[0].id,tools:[]};
    const selected=await post(path,{action:'set-default',revision:enabled.revision,selection});
    assert.equal(selected.status,200);
    const before=await (await get(workspace)).json();
    const projection=before.nativeConversation.projection;
    const sent=await post(workspace,{action:'native-conversation',actionId:'tori.conversation.send',release:projection.release,
      sessionId:projection.sessionId,projectionRevision:projection.revision,requestId:randomUUID(),text:'Check my chosen API model.'});
    assert.equal(sent.status,200);
    const afterText=await (await get(workspace)).text();
    assert.ok(!afterText.includes(secret));
    assert.equal(JSON.parse(afterText).messages.at(-1)?.text,answer);
    assert.deepEqual(outbound,['GET /v1/models/'+modelId,'POST /v1/responses']);
    await server.close();server=undefined;
    await runtime.close();
    runtime=await openOwnerConfiguredNativeConversation({directory,vaultKey,adapters,modeId:'chat-only'});
    assert.deepEqual((await runtime.providerConnections!.view()).defaultSelection,{...selection,thinking:undefined});
  }finally{
    globalThis.fetch=originalFetch;
    vaultKey.fill(0);
    try{await server?.close();}finally{await runtime?.close();}
    const target=realpathSync(directory);
    if(dirname(target)===base&&basename(target).startsWith('tori-openai-api-fixture-'))
      try{rmSync(target,{recursive:true,force:true,maxRetries:2});}
      catch(error){
        if(process.platform!=='win32'||!['EPERM','EBUSY'].includes((error as NodeJS.ErrnoException).code??''))throw error;
      }
  }
});
