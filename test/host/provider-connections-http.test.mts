
import assert from 'node:assert/strict';
import {randomBytes,randomUUID} from 'node:crypto';
import {mkdtemp,realpath,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {basename,dirname,join} from 'node:path';
import test from 'node:test';
import {startLocalWorkspaceServer} from '../../src/host/local-http.ts';
import {openOwnerConfiguredNativeConversation} from '../../src/host/native-fixture.ts';
import {createDeterministicOfflineModel} from '@victframework/mastra';
import {createWorkspacePorts} from '../../src/host/workspace-projection.ts';

test('owner configures and switches registered providers without changing the installed release or session',async()=>{
  const directory=await mkdtemp(join(tmpdir(),'tori-provider-config-'));
  const vaultKey=randomBytes(32);
  const secret='synthetic-fixture-credential';
  let runtime:Awaited<ReturnType<typeof openOwnerConfiguredNativeConversation>>|undefined;
  const modelCalls:string[]=[];
  const adapters=['tori-test-a','tori-test-b'].map((providerId,index)=>({
    routeId:'test-route-'+index,providerId,models:[{id:'model-one'},{id:'model-two'}],
    ...(index===0?{authorization:'sign-in' as const}:{}),
    async probe(_modelId:string,value:string){return value===secret?'passed' as const:'invalid-credential' as const;},
    prepare(modelId:string,value:string){
      assert.equal(value,secret);
      modelCalls.push(providerId+'/'+modelId);
      const response={kind:'text' as const,text:providerId+' reply from '+modelId};
      return {...createDeterministicOfflineModel({script:new Proxy(Object.create(null),{get:()=>response})}),provider:providerId,modelId};
    },
  }));
  let server:Awaited<ReturnType<typeof startLocalWorkspaceServer>>|undefined;
  const connect=async()=>{
    runtime=await openOwnerConfiguredNativeConversation({directory,vaultKey,adapters,modeId:'chat-only'});
    server=await startLocalWorkspaceServer({
      assetsDir:directory,providerConnections:runtime.providerConnections,
      createWorkspacePort:createWorkspacePorts(runtime,{installedConversation:runtime.installedConversation,qualificationMode:'synthetic'}),
    });
    assert.equal((await fetch(server.origin+'/api/environment/connections')).status,401);
    const boot=await fetch(server.bootstrapUrl,{redirect:'manual'});
    assert.equal(boot.status,303);
    const cookie=boot.headers.getSetCookie()[0]?.split(';')[0];
    assert.ok(cookie);
    const origin=server.origin;
    const get=async(path:string)=>fetch(origin+path,{headers:{Cookie:cookie}});
    const post=async(path:string,body:Record<string,unknown>,from=origin)=>fetch(origin+path,{
      method:'POST',headers:{Cookie:cookie,Origin:from,'Content-Type':'application/json'},body:JSON.stringify(body),
    });
    return {get,post};
  };
  const settings='/api/environment/connections';
  const workspace='/api/workspace';
  try{
    const session=await connect();
    const initial=await (await session.get(settings)).json();
    assert.equal(initial.defaultSelection,undefined);
    assert.deepEqual(initial.connections,[]);
    assert.equal((await (await session.get(workspace)).json()).nativeConversation.projection.canSend,false);
    assert.equal(initial.routes.length,2);
    const {id:routeId,models}=initial.routes[1];
    const modelIds=models.map(({id}:{id:string})=>id);
    assert.equal(modelIds.length,2);
    const add={action:'add',revision:initial.revision,label:'User-selected synthetic connection',routeId,modelIds,secret};
    assert.equal((await session.post(settings,add,'http://unrelated.invalid')).status,403);
    assert.equal((await session.post(settings,{...add,endpoint:'https://unapproved.invalid'})).status,400);
    const saved=await session.post(settings,add);
    assert.equal(saved.status,200);
    const savedText=await saved.text();
    assert.doesNotMatch(savedText,/synthetic-fixture-credential|credentialRef|instructions/);
    const added=JSON.parse(savedText).view;
    const connectionId=added.connections[0].id;
    assert.equal(added.connections[0].enabled,false);
    const probed=await session.post(settings,{action:'test',revision:added.revision,connectionId,modelId:modelIds[0]});
    assert.equal(probed.status,200);
    assert.equal((await probed.json()).check,'passed');
    assert.equal((await session.post(settings,{action:'rotate',revision:initial.revision,connectionId,secret})).status,409);
    const enabled=(await (await session.post(settings,{action:'set-enabled',revision:added.revision,connectionId,enabled:true})).json()).view;
    const modelId=modelIds[1];
    const choice={connectionId,modelId,modeId:initial.modes[0].id,tools:[]};
    const selected=await session.post(settings,{action:'set-default',revision:enabled.revision,selection:choice});
    assert.equal(selected.status,200);
    const selection=(await selected.json()).view;
    assert.equal(selection.defaultSelection.modelId,modelId);
    const before=await (await session.get(workspace)).json();
    const projection=before.nativeConversation.projection;
    assert.equal(projection.canSend,true);
    const reply=await session.post(workspace,{
      action:'native-conversation',actionId:'tori.conversation.send',release:projection.release,
      sessionId:projection.sessionId,projectionRevision:projection.revision,requestId:randomUUID(),
      text:'Exercise the model selected by the owner, not a preset.',
    });
    assert.equal(reply.status,200);
    await server!.close(); await runtime!.close(); server=undefined;runtime=undefined;
    const reopened=await connect();
    const after=await (await reopened.get(workspace)).json();
    assert.equal(after.sessionId,before.sessionId);
    assert.equal(after.messages.at(-1)?.text,'tori-test-b reply from '+modelId);
    assert.ok(modelCalls.length>0);
    assert.deepEqual([...new Set(modelCalls)],['tori-test-b/'+modelId]);
    const retained=await (await reopened.get(settings)).json();
    assert.deepEqual(retained.defaultSelection,choice);
    assert.equal(initial.routes[0].authorization,'sign-in');
    const alternate=await reopened.post(settings,{...add,revision:retained.revision,
      label:'Second authorized synthetic account',routeId:initial.routes[0].id});
    assert.equal(alternate.status,400,'browser cannot manufacture a consented connection');
    assert.equal((await (await reopened.get(settings)).json()).revision,retained.revision);
    const alternateView=await runtime!.providerConnections!.recordConsentedConnection(retained.revision,{
      routeId:initial.routes[0].id,label:'Second authorized synthetic account',modelIds,protectedGrant:secret,
    });
    assert.doesNotMatch(JSON.stringify(alternateView),/synthetic-fixture-credential|credentialRef/);
    const alternateId=alternateView.connections.find((row:{routeId:string})=>row.routeId===initial.routes[0].id).id;
    assert.equal((await reopened.post(settings,{action:'rotate',revision:alternateView.revision,connectionId:alternateId,secret})).status,400);
    assert.equal((await reopened.post(settings,{action:'set-models',revision:alternateView.revision,connectionId:alternateId,modelIds})).status,400);
    const ready=(await (await reopened.post(settings,{action:'set-enabled',revision:alternateView.revision,
      connectionId:alternateId,enabled:true})).json()).view;
    const withOptions=await (await reopened.get(workspace)).json();
    const options=withOptions.oneMessageModels;
    assert.equal(options.models.length,4);
    assert.equal(options.revision,ready.revision);
    const selectedOnce=options.models.find((option:{title:string})=>option.title===modelIds[0]+' · Second authorized synthetic account');
    assert.ok(selectedOnce, 'the one-message picker identifies a model and its saved connection');
    const modelChoice={id:selectedOnce.id,settingsRevision:options.revision};
    const projectionOnce=withOptions.nativeConversation.projection;
    const oneSend={action:'native-conversation',actionId:'tori.conversation.send',
      release:projectionOnce.release,sessionId:projectionOnce.sessionId,projectionRevision:projectionOnce.revision,
      requestId:randomUUID(),text:'Use the alternative once.',modelChoice};
    assert.equal((await reopened.post(workspace,oneSend)).status,200);
    assert.equal((await reopened.post(workspace,oneSend)).status,200,'replaying an acknowledged turn is idempotent');
    const projectedOnce=await (await reopened.get(workspace)).json();
    assert.equal(projectedOnce.messages.at(-1).text,'tori-test-a reply from '+modelIds[0]);
    assert.deepEqual((await (await reopened.get(settings)).json()).defaultSelection,choice);
    assert.equal((await reopened.post(workspace,{...oneSend,requestId:randomUUID(),modelChoice:undefined,
      text:'Return to the saved default without changing Settings.'})).status,200);
    assert.equal((await (await reopened.get(workspace)).json()).messages.at(-1).text,'tori-test-b reply from '+modelId);
    const switched=await reopened.post(settings,{action:'set-default',revision:ready.revision,
      selection:{...choice,connectionId:alternateId}});
    assert.equal(switched.status,200);
    const nextSelection=(await switched.json()).view;
    const callsBeforeStale=modelCalls.length;
    const stale=await reopened.post(workspace,{...oneSend,requestId:randomUUID(),text:'A stale choice must never dispatch.'});
    assert.equal(stale.status,409);
    assert.deepEqual(await stale.json(),{error:'MODEL_CHOICE_UNAVAILABLE'});
    assert.equal(modelCalls.length,callsBeforeStale);
    const alternateWorkspace=await (await reopened.get(workspace)).json();
    const nextProjection=alternateWorkspace.nativeConversation.projection;
    assert.deepEqual(nextProjection.release,after.nativeConversation.projection.release);
    assert.equal(nextProjection.sessionId,projection.sessionId);
    assert.equal((await reopened.post(workspace,{action:'native-conversation',actionId:'tori.conversation.send',
      release:nextProjection.release,sessionId:nextProjection.sessionId,projectionRevision:nextProjection.revision,
      requestId:randomUUID(),text:'Use the other provider for this next turn.'})).status,200);
    const switchedHistory=(await (await reopened.get(workspace)).json()).messages;
    assert.deepEqual(switchedHistory.filter((item:{role:string})=>item.role==='assistant').map((item:{text:string})=>item.text),
      ['tori-test-b reply from '+modelId,'tori-test-a reply from '+modelIds[0],'tori-test-b reply from '+modelId,'tori-test-a reply from '+modelId]);
    assert.deepEqual([...new Set(modelCalls)],['tori-test-b/'+modelId,'tori-test-a/'+modelIds[0],'tori-test-a/'+modelId]);

    const restored=await reopened.post(settings,{action:'set-default',revision:nextSelection.revision,selection:choice});
    assert.equal(restored.status,200);
    const restoredView=(await restored.json()).view;
    const rotated=await reopened.post(settings,{action:'rotate',revision:restoredView.revision,connectionId,secret:'second-synthetic-secret'});
    assert.equal(rotated.status,200);
    const rotatedText=await rotated.text();
    assert.doesNotMatch(rotatedText,/second-synthetic-secret|credentialRef/);
    const next=JSON.parse(rotatedText).view;
    const disabled=await reopened.post(settings,{action:'set-enabled',revision:next.revision,connectionId,enabled:false});
    assert.equal(disabled.status,200);
    assert.equal((await disabled.json()).view.defaultSelection,undefined);
    assert.equal((await (await reopened.get(workspace)).json()).nativeConversation.projection.canSend,false);
  }finally{
    vaultKey.fill(0);
    try{await server?.close();}finally{
      try{await runtime?.close();}finally{
        const target=await realpath(directory);
        if(dirname(target)!==await realpath(tmpdir())||!basename(target).startsWith('tori-provider-config-'))
          throw Error('Unexpected test cleanup target');
        await rm(target,{recursive:true,force:true}).catch(error=>{
          if(process.platform!=='win32'||!['EPERM','EBUSY'].includes(error?.code))throw error;
        });
      }
    }
  }
});
