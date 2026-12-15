import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash,randomBytes,randomUUID} from 'node:crypto';
import {mkdtemp,mkdir,writeFile,rm,realpath} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import {EMBEDDING_MODELS,PROVIDER_REGISTRY} from '@mastra/core/llm';
import {listMastraRouterProviders} from '@victframework/mastra';
import {createOwnerSettings,isNativeRegistryModelIdentifier,isOwnerModelIdentifier,isOwnerSettingsIdentifier,type SettingsRecord} from '../../src/settings/owner-settings.ts';
import {startStandardLocalHost} from '../../src/host/standard-local-host.ts';

const connections='/api/environment/connections',workspace='/api/workspace';
const model='glm-5.3-flash';
const notices=['fixture-provider-account-a','fixture-provider-account-b'] as const;
const choices=(connectionId:string,modelId=model)=>({connectionId,modelId,modeId:'chat-only',tools:[]});
const routeId=(provider:string)=>provider==='openai'?'openai-api':'mastra-api:'+provider;
const onceId=(connectionId:string,modelId:string)=>'once.'+createHash('sha256').update(JSON.stringify([connectionId,modelId])).digest('hex');
const selectModel='text-embedding-3-small';
const tilde='~anthropic/claude-sonnet-latest';
const tildeAccount='fictional-openrouter-exact';

test('ordinary Settings exposes the exact native registry and keeps same-route accounts and purpose separate',async(t)=>{
  const root=await mkdtemp(join(await realpath(tmpdir()),'tori-provider-purpose-'));
  const workspaceDirectory=join(root,'workspace'),assetsDirectory=join(root,'assets'),vaultKeyFile=join(root,'fixture.key');
  await mkdir(workspaceDirectory,{mode:0o700});await mkdir(assetsDirectory);
  await writeFile(vaultKeyFile,randomBytes(32),{mode:0o600});await writeFile(join(assetsDirectory,'index.html'),'<html>Fictional profile</html>');
  const direct=globalThis.fetch;
  const wire:{account:number;note:boolean}[]=[];
  const tildeWire:string[]=[];
  t.mock.method(globalThis,'fetch',async(input,init)=>{
    const url=new URL(input instanceof Request?input.url:String(input));
    if(url.origin.startsWith('http://127.0.0.1:'))return direct(input,init);
    if(url.href==='https://openrouter.ai/api/v1/chat/completions'){
      const request=new Request(input,init);
      assert.equal(request.method,'POST');
      assert.equal(request.headers.get('authorization'),'Bearer '+tildeAccount);
      const body=await request.clone().json();
      assert.equal(body.model,tilde);
      tildeWire.push(body.model);
      const frame=(delta,finish_reason)=>'data: '+JSON.stringify({id:'fixture-native-tilde',model:tilde,
        object:'chat.completion.chunk',created:1,choices:[{index:0,delta,finish_reason}]})+'\n\n';
      return new Response(frame({role:'assistant',content:'Fictional exact-model reply.'},null)+frame({},'stop')+'data: [DONE]\n\n',
        {headers:{'content-type':'text/event-stream'}});
    }
    assert.equal(url.href,'https://api.z.ai/api/coding/paas/v4/chat/completions');
    const req=JSON.parse(String(init?.body));assert.equal(req.model,model);
    const header=new Headers(init?.headers??(input instanceof Request?input.headers:undefined)).get('authorization');
    const account=notices.findIndex(secret=>header==='Bearer '+secret);
    assert.ok(account>=0,'the SDK request must use an exact fictional credential');
    wire.push({account,note:JSON.stringify(req.messages).includes('Fictional route-check note.')});
    const frame=(delta,finish_reason)=>'data: '+JSON.stringify({id:'fixture-provider-purpose',model,
      object:'chat.completion.chunk',created:1,choices:[{index:0,delta,finish_reason}]})+'\n\n';
    return new Response(frame({role:'assistant',content:'Fictional provider reply '+wire.length+'.'},null)+frame({},'stop')+'data: [DONE]\n\n',
      {headers:{'content-type':'text/event-stream'}});
  });
  let host,origin:string,cookie:string;
  async function open(){
    host=await startStandardLocalHost({settings:{workspaceDirectory,assetsDirectory,vaultKeyFile}});
    origin=host.server.origin;
    const boot=await fetch(host.server.bootstrapUrl,{redirect:'manual'});assert.equal(boot.status,303);
    cookie=boot.headers.getSetCookie()[0].split(';')[0];
  }
  const raw=(path,body?)=>fetch(origin+path,{headers:{origin,cookie,'content-type':'application/json'},
    ...(body?{method:'POST',body:JSON.stringify(body)}:{})});
  const ok=async(path,body?)=>{const r=await raw(path,body);const y=await r.json();assert.ok(r.ok,JSON.stringify({path,status:r.status,y}));return y;};
  try{
    await open();
    let state=await ok(connections);
    const eligible=listMastraRouterProviders();
    const expected=eligible.map(({providerId,modelIds})=>[routeId(providerId),modelIds] as const);
    assert.equal(expected.flatMap(([,ids])=>ids).length,9374);
    const special=['chatgpt-plan','custom-openai-compatible'];
    assert.equal(state.routes.length,expected.length+special.length);
    const settingsRoutes=new Map(state.routes.map(({id,models})=>[id,models]));
    assert.deepEqual(state.routes.filter(({id})=>special.includes(id)).map(({id})=>id).sort(),special);
    let registryAliases=0;
    for(const [id,ids] of expected){
      assert.deepEqual(settingsRoutes.get(id).map(model=>model.id),ids,id);
      const provider=id==='openai-api'?'openai':id.slice('mastra-api:'.length);
      for(const {id:modelId,purpose,admission} of settingsRoutes.get(id)){
        assert.equal(admission,isNativeRegistryModelIdentifier(modelId)?undefined:'unsupported-id');
        if(modelId.includes('~')){assert.equal(admission,undefined);registryAliases++;}
        assert.equal(purpose,EMBEDDING_MODELS.some(e=>e.provider===provider&&e.id===modelId)?'embedding':'unknown');
      }
    }
    assert.equal(registryAliases,76);
    assert.ok(Object.keys(PROVIDER_REGISTRY).length>=eligible.length);
    async function add(id:string,label:string,modelIds:string[],secret:string){
      state=(await ok(connections,{action:'add',revision:state.revision,label,routeId:id,modelIds,secret})).view;
      const result=state.connections.find(c=>c.label===label).id;
      state=(await ok(connections,{action:'set-enabled',revision:state.revision,connectionId:result,enabled:true})).view;
      return result;
    }
    const a=await add('mastra-api:zai-coding-plan','Fixture Coding Plan A',[model],notices[0]);
    const b=await add('mastra-api:zai-coding-plan','Fixture Coding Plan B',[model],notices[1]);
    const cf='@cf/meta/llama-3.2-11b-vision-instruct';
    const edge=await add('mastra-api:cloudflare-workers-ai','Fixture Cloudflare candidate',[cf],'fictional-edge-account');
    assert.ok(state.connections.find(c=>c.id===edge).modelIds.includes(cf));
    assert.equal(state.connections.find(c=>c.id===edge).capabilities[cf].chat,'unverified');
    assert.ok(settingsRoutes.get('mastra-api:openrouter').some(m=>m.id===tilde));
    assert.equal(isOwnerModelIdentifier(tilde),false);
    assert.equal(isOwnerSettingsIdentifier('capability~id'),false);
    assert.equal((await raw(connections,{action:'add',revision:state.revision,label:'Wrong route for exact alias',
      routeId:'mastra-api:zai-coding-plan',modelIds:[tilde],secret:'fictional-wrong-route'})).status,400);
    assert.equal((await raw(connections,{action:'add',revision:state.revision,label:'Unregistered altered alias',
      routeId:'mastra-api:openrouter',modelIds:[tilde+'-fictional'],secret:'fictional-unregistered'})).status,400);
    assert.equal((await raw(connections,{action:'add-custom',revision:state.revision,label:'Custom alias should remain refused',
      routeId:'custom-openai-compatible',modelId:tilde,endpoint:'https://api.openai.com/v1',secret:'fictional-custom'})).status,400);
    const router=await add('mastra-api:openrouter','Fictional OpenRouter',[tilde],tildeAccount);
    const e=await add('openai-api','Fixture OpenAI',[selectModel,'gpt-4o'],'fictional-embedding-account');
    const eCap=state.connections.find(c=>c.id===e).capabilities;
    assert.equal(eCap[selectModel].chat,'unsupported');
    assert.equal(eCap['gpt-4o'].chat,'unverified');
    assert.equal((await ok(connections,{action:'test',revision:state.revision,connectionId:e,modelId:selectModel})).check,'unsupported');
    assert.equal((await raw(connections,{action:'set-default',revision:state.revision,selection:choices(e,selectModel)})).status,409);
    assert.equal(wire.length,0);
    const view=await ok(workspace),sessionId=view.sessionId;
    assert.ok(view.oneMessageModels.models.some(m=>m.id===onceId(e,'gpt-4o')));
    assert.ok(view.oneMessageModels.models.some(m=>m.id===onceId(edge,cf)));
    assert.ok(!view.oneMessageModels.models.some(m=>m.id===onceId(e,selectModel)));
    state=(await ok(connections,{action:'set-default',revision:state.revision,selection:choices(b)})).view;
    async function send(text:string,extra={}){
      const p=(await ok(workspace)).nativeConversation.projection;
      return raw(workspace,{action:'native-conversation',actionId:'tori.conversation.send',release:p.release,
        sessionId:p.sessionId,projectionRevision:p.revision,requestId:randomUUID(),text,...extra});
    }
    async function settle(){
      for(let i=0;i<120;i++){const view=await ok(workspace);
        if(view.run&&['completed','failed'].includes(view.run.phase)){assert.equal(view.run.phase,'completed');return;}
        await delay(20);
      }
      assert.fail('Turn did not settle');
    }
    async function chooseChat(connectionId:string|null,modelId=model){
      const current=await ok(workspace);
      await ok(workspace,{action:'select-conversation-model',sessionId,id:connectionId?onceId(connectionId,modelId):null,
        settingsRevision:current.oneMessageModels.revision,projectionRevision:current.nativeConversation.projection.revision});
    }
    // This ordinary shared profile exposes the durable chat picker, not
    // the separate fixture-only one-message override.
    assert.equal((await send('Reject an ordinary one-message override.',{modelChoice:{id:onceId(a,model),settingsRevision:state.revision}})).status,409);
    assert.equal(wire.length,0);
    await chooseChat(a);
    assert.equal((await send('Use the exact conversation account A.')).status,200);
    await settle();
    await chooseChat(null);
    assert.equal((await send('Use the previously saved default account B.')).status,200);
    await settle();
    const notes='/api/environment/working-memory';
    const initialNote=await ok(notes+'?'+new URLSearchParams({sessionId}));
    const enabled=await ok(notes,{sessionId,action:'set-enabled',revision:initialNote.revision,enabled:true});
    await ok(notes,{sessionId,action:'replace',revision:enabled.revision,text:'Fictional route-check note.'});
    const noteTicket=(await ok(workspace)).nativeConversation.projection.workingMemoryChoice.ticket;
    assert.equal((await send('Use the saved note with the exact account B.',{workingMemoryTicket:noteTicket})).status,200);
    await settle();
    state=(await ok(connections,{action:'set-enabled',revision:state.revision,connectionId:b,enabled:false})).view;
    assert.equal((await send('Refuse an old note ticket after disabling B.',{workingMemoryTicket:noteTicket})).status,409);
    assert.ok((await send('No fallback when the default was removed.')).status===409);
    assert.deepEqual(wire,[{account:0,note:false},{account:1,note:false},{account:1,note:true}]);
    assert.equal((await ok(connections)).defaultSelection,undefined);
    assert.equal((await raw(connections,{action:'set-default',revision:state.revision,selection:choices(a,tilde)})).status,409);
    state=(await ok(connections,{action:'set-default',revision:state.revision,selection:choices(router,tilde)})).view;
    assert.equal(state.defaultSelection.modelId,tilde);
    const nativeReply=await send('Reply on this exact native registry alias.');
    assert.equal(nativeReply.status,200,await nativeReply.text());
    await settle();
    assert.deepEqual(tildeWire,[tilde]);
    state=(await ok(connections,{action:'set-enabled',revision:state.revision,connectionId:router,enabled:false})).view;
    assert.equal((await send('No fallback from revoked named-registry connection.')).status,409);
    assert.deepEqual(tildeWire,[tilde]);
    assert.doesNotMatch(JSON.stringify(await ok(connections)),/fixture-provider-account|fictional-embedding-account|credentialRef/);
  }finally{await host?.close();await rm(root,{recursive:true,force:true});}
});

test('a legacy saved embedding selection is readable but cannot resolve as a chat bind',async()=>{
  const legacy:SettingsRecord={revision:5,instructions:'',connections:[{id:'legacy',revision:2,label:'Legacy option',
    routeId:'openai-api',enabled:true,modelIds:[selectModel],credentialRef:'old-protected-ref'}],
    defaultSelection:choices('legacy',selectModel)};
  let saves=0,probes=0;
  const settings=createOwnerSettings({repository:{async load(){return legacy;},async compareAndSet(){saves++;return true;}},
    credentials:{async put(){assert.fail();},async retire(){assert.fail();}},
    catalog:{routes:[{id:'openai-api',models:[{id:selectModel,purpose:'embedding'}]}],modes:[{id:'chat-only',capabilities:[]}]},
    async probe(){probes++;return 'passed';}});
  assert.deepEqual((await settings.view()).defaultSelection,legacy.defaultSelection);
  await assert.rejects(settings.resolveAppliedSelection(5),/TORI_SELECTION_UNAVAILABLE/);
  await assert.rejects(settings.setDefault(5,legacy.defaultSelection),/TORI_SELECTION_UNAVAILABLE/);
  assert.equal(await settings.test(5,'legacy',selectModel),'unsupported');
  assert.equal(saves,0);assert.equal(probes,0);
});
