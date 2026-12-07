
import assert from 'node:assert/strict';
import {randomBytes,randomUUID} from 'node:crypto';
import {mkdtemp,realpath,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {basename,dirname,join} from 'node:path';
import test from 'node:test';
import {startLocalWorkspaceServer} from '../../src/host/local-http.ts';
import {openNativeProviderConfigurationQualification} from '../../src/host/native-fixture.ts';
import {createWorkspacePorts} from '../../src/host/workspace-projection.ts';

test('owner configures a fresh provider connection and selects the actual native fixture model',async()=>{
  const directory=await mkdtemp(join(tmpdir(),'tori-provider-config-'));
  const vaultKey=randomBytes(32);
  const secret='synthetic-fixture-credential';
  let runtime:Awaited<ReturnType<typeof openNativeProviderConfigurationQualification>>|undefined;
  let server:Awaited<ReturnType<typeof startLocalWorkspaceServer>>|undefined;
  const connect=async()=>{
    runtime=await openNativeProviderConfigurationQualification({directory,vaultKey});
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
    const {id:routeId,models}=initial.routes[0];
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
    assert.equal(after.messages.at(-1)?.text,'Synthetic reply from '+modelId);
    const retained=await (await reopened.get(settings)).json();
    assert.deepEqual(retained.defaultSelection,choice);
    const rotated=await reopened.post(settings,{action:'rotate',revision:retained.revision,connectionId,secret:'second-synthetic-secret'});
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
