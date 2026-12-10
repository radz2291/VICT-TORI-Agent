import assert from 'node:assert/strict';
import { randomBytes,randomUUID } from 'node:crypto';
import { mkdtemp,realpath,rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join,basename,dirname } from 'node:path';
import test from 'node:test';
import { createDeterministicOfflineModel } from '@victframework/mastra';
import { openOwnerConfiguredNativeConversation } from '../../src/host/native-fixture.ts';
import { createWorkspacePorts } from '../../src/host/workspace-projection.ts';
import { startLocalWorkspaceServer } from '../../src/host/local-http.ts';
import { createChatManagementAdapter, CHAT_PERMISSION, CHAT_RESOURCE } from '../../src/host/chat-management.ts';
import type { WorkspaceView } from '../../src/browser/port.ts';
import { openWorkspaceStore } from '../../src/workspace/store.ts';

test('native adapter rejects foreign actor, grants, resource, malformed and destructive requests',async()=>{
  let writes=0;
  const adapter=createChatManagementAdapter({ownerActorId:'owner',canMutate:id=>id==='known',mutate(){writes++;return true;}});
  const context={actor:'owner',permissions:[CHAT_PERMISSION],effect:'write' as const};
  const request={id:'known',resourceId:CHAT_RESOURCE,op:'rename',input:{title:'Planning',expectedRevision:0}};
  for(const [change,authority] of [
    [request,{...context,actor:'foreign'}], [request,{...context,permissions:[]}],
    [request,{...context,effect:'read' as const}], [{...request,id:'foreign-chat'},context],
    [{...request,resourceId:'other'},context], [{...request,op:'delete'},context],
    [{...request,input:{title:'Planning',expectedRevision:'0'}},context],
    [{...request,input:{title:'Planning',expectedRevision:0,actor:'owner'}},context],
  ] as const)assert.equal((await adapter.mutate(change,authority)).ok,false);
  assert.equal(writes,0);
  assert.deepEqual(await adapter.mutate(request,context),{ok:true,row:{accepted:true}});
  assert.equal(writes,1);
});

test('installed local owner lifecycle preserves chat ID, responder, model and transcript through archive and restart',async()=>{
  const directory=await mkdtemp(join(tmpdir(),'tori-chat-management-'));
  const vaultKey=randomBytes(32);
  let entered!:()=>void;
  let release!:()=>void;
  const running=new Promise<void>(resolve=>entered=resolve);
  const barrier=new Promise<void>(resolve=>release=resolve);
  const browser=()=>openOwnerConfiguredNativeConversation({directory,vaultKey,sharedConversation:true,modeId:'chat-only',
    adapters:[{routeId:'chat-cycle',providerId:'offline-fixture',models:[{id:'first'},{id:'second'}],
      async probe(){return 'passed' as const;},
      prepare(modelId){
        const model=createDeterministicOfflineModel({script:new Proxy(Object.create(null),{
          get:()=>({kind:'text',text:'Restorable public example'}),
        })});
        return {...model,modelId,async doStream(request){
          if(JSON.stringify(request.prompt.at(-1)).includes('hold-run')){entered(); await barrier;}
          return model.doStream(request);
        }};
      },
    }],
  });
  let runtime:Awaited<ReturnType<typeof browser>>|undefined;
  let server:Awaited<ReturnType<typeof startLocalWorkspaceServer>>|undefined;
  let cookie='';
  let origin='';
  async function open(){
    runtime=await browser();
    server=await startLocalWorkspaceServer({assetsDir:directory,createWorkspacePort:createWorkspacePorts(runtime,
      {installedConversation:runtime.installedConversation})});
    origin=server.origin;
    const bootstrap=await fetch(server.bootstrapUrl,{redirect:'manual'});
    cookie=bootstrap.headers.getSetCookie()[0]?.split(';')[0]??'';
    assert.ok(cookie);
  }
  const read=async()=>await (await fetch(origin+'/api/workspace',{headers:{Cookie:cookie}})).json() as WorkspaceView;
  const post=(body:object,headers:Record<string,string>={})=>fetch(origin+'/api/workspace',{method:'POST',
    headers:{Cookie:cookie,Origin:origin,'Content-Type':'application/json',...headers},body:JSON.stringify(body)});
  function cmd(sessionId:string,operation:string,expectedRevision:number,title?:string){
    return {action:'manage-conversation',sessionId,operation,expectedRevision,...(title===undefined?{}:{title})};
  }
  async function send(body:string){
    const current=(await read()).nativeConversation!.projection!;
    return post({action:'native-conversation',actionId:'tori.conversation.send',sessionId:current.sessionId,
      release:current.release,projectionRevision:current.revision,requestId:randomUUID(),text:body});
  }
  async function settled(){
    for(let n=0;n<100;n++){
      const view=await read();
      if(view.run?.phase==='completed')return view;
      await new Promise(resolve=>setTimeout(resolve,45));
    }
    throw Error('Expected an installed settled turn');
  }
  try{
    await open();
    const settings=runtime!.providerConnections!;
    const added=await settings.mutate({action:'add',revision:0,routeId:'chat-cycle',label:'Test fixture',
      modelIds:['first','second'],secret:'fixture-only'});
    const connectionId=added.view.connections[0]!.id;
    const enabled=await settings.mutate({action:'set-enabled',revision:added.view.revision,connectionId,enabled:true});
    await settings.mutate({action:'set-default',revision:enabled.view.revision,
      selection:{connectionId,modelId:'first',modeId:'chat-only',tools:[]}});
    const view0=await read();
    assert.equal(view0.chatManagement?.[0]?.revision,0);
    const id=view0.sessionId!;
    const alternate=view0.oneMessageModels!.models.find(row=>row.title.startsWith('second'))!;
    assert.equal((await post({action:'select-conversation-model',sessionId:id,id:alternate.id,
      settingsRevision:view0.oneMessageModels!.revision,projectionRevision:view0.revision})).status,200);
    const beforeRun=await read();
    assert.equal((await post({action:'select-agent',id:'tori.reviewer',sessionId:id,responderRevision:beforeRun.responderRevision})).status,200);
    assert.equal((await post(cmd(id,'rename',0,'First project chat'),{Cookie:''})).status,401);
    assert.equal((await post(cmd(id,'rename',0,'First project chat'),{Origin:'http://outside.invalid'})).status,403);
    assert.equal((await post(cmd('foreign-chat','archive',0))).status,409);
    assert.equal((await post({...cmd(id,'rename',0,'First project chat'),actorId:'fixture-owner'})).status,400);
    assert.equal((await post(cmd(id,'delete',0))).status,400);
    assert.equal((await post(cmd(id,'rename',0,'First project chat'))).status,200);
    assert.equal((await post(cmd(id,'rename',0,'Replay changes nothing'))).status,409);
    assert.equal((await read()).sessionId,id);
    const active=await send('hold-run example');
    assert.equal(active.status,200);
    await running;
    assert.equal((await post(cmd(id,'archive',1))).status,409);
    assert.equal((await post(cmd(id,'rename',1,'Not while busy'))).status,409);
    release();
    const previous=await settled();
    assert.equal(previous.sessionId,id);
    assert.ok(previous.messages.some(row=>row.text==='Restorable public example'));
    const oldIntent={...previous.nativeConversation!.projection!,requestId:randomUUID()};
    assert.equal((await post(cmd(id,'archive',1))).status,200);
    const archived=await read();
    assert.equal(archived.sessionId,null);
    assert.deepEqual(archived.messages,[]);
    assert.deepEqual(archived.chatManagement?.[0],{id,title:'First project chat',archived:true,revision:2,busy:false});
    assert.equal((await post({action:'select-session',id})).ok,false);
    assert.equal((await post({action:'native-conversation',actionId:'tori.conversation.send',sessionId:id,
      release:oldIntent.release,projectionRevision:oldIntent.revision,requestId:oldIntent.requestId,text:'late archived send'})).ok,false);
    assert.equal((await post(cmd(id,'archive',1))).status,409);
    await server!.close();server=undefined;
    await runtime!.close();runtime=undefined;
    await open();
    assert.equal((await read()).chatManagement?.[0]?.archived,true);
    assert.equal((await post(cmd(id,'restore',1))).status,409);
    assert.equal((await post(cmd(id,'restore',2))).status,200);
    assert.equal((await post(cmd(id,'restore',2))).status,409);
    const restored=await read();
    assert.equal(restored.sessionId,id);
    assert.equal(restored.sessions[0]?.title,'First project chat');
    assert.equal(restored.agentId,'tori.reviewer');
    assert.equal(restored.conversationModel?.id,alternate.id);
    assert.deepEqual(restored.messages,previous.messages);
    assert.equal(restored.chatManagement?.[0]?.revision,3);
    assert.equal((await post({action:'create-conversation'})).status,200);
    const newChat=await read();
    assert.notEqual(newChat.sessionId,id);
    assert.equal(newChat.sessions.length,2);
    const actor={actorId:'tori.native.owner'};
    const store=openWorkspaceStore(join(directory,'workspaces.sqlite'),{ownerActorId:actor.actorId,sharedConversation:true});
    try{
      const {id:workspaceId}=store.ensureDefaultWorkspace(actor);
      assert.equal(store.readChatCreationOrigin(actor,{workspaceId,sessionId:id}),'unverified');
      assert.equal(store.readChatCreationOrigin(actor,{workspaceId,sessionId:newChat.sessionId!}),'owner-created');
    }finally{store.close();}
    assert.equal((await post({action:'select-session',id})).status,200);
    assert.deepEqual((await read()).messages,previous.messages);
  }finally{
    release();vaultKey.fill(0);
    try{await server?.close();}finally{try{await runtime?.close();}finally{
      const resolved=await realpath(directory);
      if(dirname(resolved)===await realpath(tmpdir())&&basename(resolved).startsWith('tori-chat-management-'))
        await rm(resolved,{recursive:true,force:true}).catch(error=>{
          if(process.platform!=='win32'||!['EPERM','EBUSY'].includes(error?.code))throw error;
        });
    }}
  }
});