import assert from 'node:assert/strict';
import {randomBytes,randomUUID} from 'node:crypto';
import {mkdtemp,realpath,rm} from 'node:fs/promises';
import {join,basename,dirname} from 'node:path';
import {tmpdir} from 'node:os';
import test from 'node:test';
import {createDeterministicOfflineModel} from '@victframework/mastra';
import {openOwnerConfiguredNativeConversation} from '../../src/host/native-fixture.ts';
import {createEnvironmentPlanSignIn} from '../../src/host/environment-plan-sign-in.ts';
import {startLocalWorkspaceServer} from '../../src/host/local-http.ts';
import {createWorkspacePorts} from '../../src/host/workspace-projection.ts';
import type {ProviderConnectionsPort} from '../../src/host/provider-connections.ts';

test('consent stays bound to the originating Settings port across mount changes',async()=>{
  const settingsView:Awaited<ReturnType<ProviderConnectionsPort['view']>>={
    revision:1,routes:[],modes:[],connections:[],
  };
  const writes:string[]=[];
  const port=(name:string)=>({
    async view(){return settingsView;},
    async recordConsentedConnection(revision:number){
      assert.equal(revision,settingsView.revision);
      writes.push(name);
      return settingsView;
    },
  });
  const original=port('original');
  const replacement=port('replacement');
  let active=original;
  let exchanges=0;
  const exchange=Promise.withResolvers<void>();
  const signIn=createEnvironmentPlanSignIn({hostId:'mount-test',connections:()=>active,
    begin(){
      const state=randomUUID();
      return {
        authorizationUrl:'https://auth.openai.com/api/accounts/authorize?state='+state,
        cancel(){},
        async finish(){
          if(++exchanges===1)await exchange.promise;
          return {routeId:'chatgpt-plan',label:'Fictional consent',modelIds:['fixture'],protectedGrant:'fictional-grant'};
        },
      };
    },
  });
  const origin='http://127.0.0.1:3000';
  async function start(){
    const {authorizationUrl}=await signIn.start({origin,isActive:()=>true});
    return origin+'/auth/callback?code=fictional&state='+new URL(authorizationUrl).searchParams.get('state');
  }
  try{
    const stale=await start();
    active=replacement;
    assert.equal(await signIn.finish(stale),false);
    assert.equal(exchanges,0);

    active=original;
    const pending=signIn.finish(await start());
    assert.equal(exchanges,1);
    active=replacement;
    exchange.resolve();
    assert.equal(await pending,false);
    assert.deepEqual(writes,[]);
    assert.equal(await signIn.finish(await start()),true);
    assert.deepEqual(writes,['replacement']);
  }finally{
    signIn.close();
  }
});

test('authenticated Environment can save a verified sign-in grant, then use the chosen model without an app restart',async()=>{
  const directory=await mkdtemp(join(tmpdir(),'tori-env-sign-in-'));
  const key=randomBytes(32);
  let runtime:Awaited<ReturnType<typeof openOwnerConfiguredNativeConversation>>|undefined;
  let server:Awaited<ReturnType<typeof startLocalWorkspaceServer>>|undefined;
  const secret='simulated-consent-grant-private';
  const providerId='simulated-consent-provider';
  try{
    runtime=await openOwnerConfiguredNativeConversation({directory,vaultKey:key,modeId:'chat-only',adapters:[{
      routeId:'chatgpt-plan',providerId,authorization:'sign-in',models:[{id:'approved-model'}],
      async probe(){return 'passed';},
      prepare(modelId,value){
        assert.equal(value,secret);
        const response={kind:'text' as const,text:'Reply from the consented adapter.'};
        return {...createDeterministicOfflineModel({script:new Proxy(Object.create(null),{get:()=>response})}),provider:providerId,modelId};
      },
    }]});
    assert.ok(runtime.providerConnections);
    let exchanges=0;
    const signIn=createEnvironmentPlanSignIn({hostId:'test-owner-host',connections:runtime.providerConnections,
      begin({redirectUri}){
        const state=randomBytes(32).toString('hex');
        return {
          authorizationUrl:'https://auth.openai.com/api/accounts/authorize?state='+state,
          cancel(){},
          async finish(callbackUrl){
            const value=new URL(callbackUrl);
            assert.equal(value.origin+value.pathname,redirectUri);
            assert.equal(value.searchParams.get('state'),state);
            exchanges++;
            return {routeId:'chatgpt-plan',label:'Test consent',modelIds:['approved-model'],protectedGrant:secret};
          },
        };
      },
    });
    server=await startLocalWorkspaceServer({assetsDir:directory,providerSignIn:signIn,
      providerConnections:runtime.providerConnections,createWorkspacePort:createWorkspacePorts(runtime,
        {installedConversation:runtime.installedConversation})});
    const origin=server.origin;
    const base=origin+'/api/environment/connections';
    const untrusted=await fetch(base+'/sign-in',{method:'POST',headers:{Origin:origin}});
    assert.equal(untrusted.status,401);
    const boot=await fetch(server.bootstrapUrl,{redirect:'manual'});
    const cookie=boot.headers.getSetCookie()[0]?.split(';')[0];
    assert.ok(cookie);
    const post=(url:string,body?:Record<string,unknown>)=>fetch(url,{method:'POST',headers:{
      Cookie:cookie,Origin:origin,...(body?{'Content-Type':'application/json'}:{}),
    },...(body?{body:JSON.stringify(body)}:{})});
    const get=(url:string)=>fetch(url,{headers:{Cookie:cookie}});
    assert.equal((await fetch(base+'/sign-in',{method:'POST',headers:{Cookie:cookie,Origin:'http://foreign.invalid'}})).status,403);
    const start=await post(base+'/sign-in');
    assert.equal(start.status,200);
    const state=new URL((await start.json()).authorizationUrl).searchParams.get('state');
    assert.ok(state);
    const callback=(value:string)=>fetch(origin+'/auth/callback?code=mock-code&state='+value,{
      redirect:'manual',headers:{'sec-fetch-site':'cross-site'},
    });
    assert.equal((await callback('incorrect-state')).headers.get('location'),'/auth/provider-result/not-connected');
    assert.equal(exchanges,0);
    assert.equal((await callback(state)).headers.get('location'),'/auth/provider-result/connected');
    assert.equal((await callback(state)).headers.get('location'),'/auth/provider-result/not-connected');
    assert.equal(exchanges,1);
    const publicView=await (await get(base)).text();
    assert.doesNotMatch(publicView,/simulated-consent-grant-private|credentialRef|mock-code/);
    const saved=JSON.parse(publicView);
    assert.equal(saved.connections.length,1);
    assert.equal(saved.defaultSelection,undefined);
    const previous=(await (await get(origin+'/api/workspace')).json()).nativeConversation.projection;
    assert.equal(previous.canSend,false);
    const connectionId=saved.connections[0].id;
    const enabled=await post(base,{action:'set-enabled',revision:saved.revision,connectionId,enabled:true});
    assert.equal(enabled.status,200);
    const {view}=await enabled.json();
    const chose=await post(base,{action:'set-default',revision:view.revision,
      selection:{connectionId,modelId:'approved-model',modeId:'chat-only',tools:[]}});
    assert.equal(chose.status,200);
    const ready=(await (await get(origin+'/api/workspace')).json()).nativeConversation.projection;
    assert.deepEqual(ready.release,previous.release);
    assert.equal(ready.sessionId,previous.sessionId);
    assert.equal(ready.canSend,true);
    const send=await post(origin+'/api/workspace',{action:'native-conversation',actionId:'tori.conversation.send',
      release:ready.release,sessionId:ready.sessionId,projectionRevision:ready.revision,requestId:randomUUID(),text:'Hello test'});
    assert.equal(send.status,200);
    const deadline=Date.now()+4000;
    let answer:string|undefined;
    while(Date.now()<deadline){
      const view=await (await get(origin+'/api/workspace')).json();
      answer=view.messages.find((item:{role:string})=>item.role==='assistant')?.text;
      if(answer!==undefined)break;
      await new Promise(resolve=>setTimeout(resolve,30));
    }
    assert.equal(answer,'Reply from the consented adapter.');
  }finally{
    key.fill(0);
    try{await server?.close();}finally{
      try{await runtime?.close();}finally{
        const path=await realpath(directory);
        if(dirname(path)===await realpath(tmpdir())&&basename(path).startsWith('tori-env-sign-in-')){
          await rm(path,{recursive:true,force:true}).catch(error=>{
            if(process.platform!=='win32'||!['EPERM','EBUSY'].includes(error?.code))throw error;
          });
        }
      }
    }
  }
});
