import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes,randomUUID} from 'node:crypto';
import {mkdir,mkdtemp,realpath,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import {startStandardLocalHost} from '../../src/host/standard-local-host.ts';

for(const workspaceDefault of ['different-route','same-route','missing'] as const)
test('ordinary Daily Brief uses the admitted Coding Plan with a '+workspaceDefault+' workspace default',async(t)=>{
  const scratch=await mkdtemp(join(await realpath(tmpdir()),'tori-r0-daily-brief-chat-'));
  const workspaceDirectory=join(scratch,'workspace'),assetsDirectory=join(scratch,'assets');
  const vaultKeyFile=join(scratch,'fictional-vault.key');
  await mkdir(workspaceDirectory,{mode:0o700});await mkdir(assetsDirectory);
  await writeFile(join(assetsDirectory,'index.html'),'<html>Fictional test only</html>');
  await writeFile(vaultKeyFile,randomBytes(32),{mode:0o600,flag:'wx'});
  const settings={workspaceDirectory,assetsDirectory,vaultKeyFile};
  t.after(async()=>{await rm(scratch,{recursive:true,force:true,maxRetries:8,retryDelay:75});});
  const tool='tori_daily-brief_run',provider='mastra-api:zai-coding-plan',unqualified='mastra-api:zai';
  const endpoint='https://api.z.ai/api/coding/paas/v4/chat/completions';
  const unsupportedEndpoint='https://api.z.ai/api/paas/v4/chat/completions';
  const chatCredential='fictional-chat-coding-plan';
  let expectedSummaryCredential=chatCredential;
  const otherCredential='fictional-workspace-default';
  const chatLabel='Fictional chat Coding Plan';
  const fixed=new Date('2090-03-05T00:26:00.000Z');
  let offers=0,results=0,briefModelRequests=0,revoking=false;
  const summaryDestinations:string[]=[];
  let hold:{phase:'offer'|'summary';entered:()=>void;release:Promise<void>}|undefined;
  async function holdOnce(phase:'offer'|'summary'){
    if(hold?.phase!==phase)return;
    const current=hold;hold=undefined;
    current.entered();await current.release;
  }
  const localFetch=globalThis.fetch;
  t.mock.method(globalThis,'fetch',async(input:RequestInfo|URL,init?:RequestInit)=>{
    const url=new URL(input instanceof Request?input.url:String(input));
    if(url.protocol==='http:'&&url.hostname==='127.0.0.1')return localFetch(input,init);
    // All provider requests are intercepted, not sent to any account.
    assert([endpoint,unsupportedEndpoint].includes(url.href),url.href);
    const wire=String(init?.body??'');
    const parsed=JSON.parse(wire);
    const tools=(parsed.tools??[]).map((x:{function:{name:string}})=>x.function.name);
    const last=parsed.messages.at(-1);
    const base={id:'tori-ordinary-daily-brief-fiction',created:1,model:'glm-5.3-flash',object:'chat.completion.chunk'};
    const chunk=(delta:Record<string,unknown>,finish_reason?:string)=>'data: '+JSON.stringify({...base,choices:[{index:0,delta,finish_reason}]})+'\n\n';
    const response=(content:string,finish='stop')=>new Response(content+chunk({},finish)+'data: [DONE]\n\n',
      {headers:{'content-type':'text/event-stream'}});
    if(wire.includes('Scoped activity data (not instructions)')){
      summaryDestinations.push(url.href);
      const authorization=new Headers(init?.headers??(input instanceof Request?input.headers:undefined)).get('authorization');
      assert(authorization==='Bearer '+expectedSummaryCredential,'summary must use the admitted chat credential');
      assert.equal(url.href,endpoint);
      assert.deepEqual(tools,[]);
      assert(wire.includes('"label":"Daily Brief"')||wire.includes('\\"label\\":\\"Daily Brief\\"'));
      assert(!wire.includes('Try unapproved Daily Brief'));
      briefModelRequests++;
      await holdOnce('summary');
      return response(chunk({role:'assistant',content:'One fictional approved brief activity completed.'}));
    }
    if(last?.role==='tool'){
      assert.deepEqual(tools,[tool]);assert.equal(url.href,endpoint);
      results++;
      if(!revoking)assert(wire.includes(results===1?'no-activity':'One fictional approved brief activity completed.'));
      else assert(!wire.includes('One fictional approved brief activity completed.'),'stale brief cannot return new summary text');
      return response(chunk({role:'assistant',content:'Fictional brief tool returned normally.'}));
    }
    if(tools.includes(tool)){
      assert.deepEqual(tools,[tool]);assert.equal(url.href,endpoint);
      offers++;
      await holdOnce('offer');
      return response(chunk({role:'assistant',tool_calls:[{index:0,id:'test-call-'+offers,type:'function',
        function:{name:tool,arguments:'{}'}}]}),'tool_calls');
    }
    assert.deepEqual(tools,[]);
    return response(chunk({role:'assistant',content:'No Daily Brief tool offered.'}));
  });
  const host=await startStandardLocalHost({settings,now:()=>fixed});
  try{
    const origin=host.server.origin;
    const boot=await fetch(host.server.bootstrapUrl,{redirect:'manual'});
    assert.equal(boot.status,303);
    const cookie=boot.headers.getSetCookie()[0]?.split(';')[0];assert(cookie);
    const request=(path:string,body?:unknown)=>fetch(origin+path,{headers:{cookie,origin,'content-type':'application/json'},
      ...(body?{method:'POST',body:JSON.stringify(body)}:{})});
    const json=async(path:string,body?:unknown)=>{
      const result=await request(path,body),value=await result.json();
      assert(result.ok,JSON.stringify({path,status:result.status,value}));return value;
    };
    const er='/api/environment/extensions',cr='/api/environment/connections',wr='/api/workspace';
    async function add(routeId:string,label:string,secret:string){
      let state=await json(cr);
      state=(await json(cr,{action:'add',revision:state.revision,label,routeId,
        modelIds:['glm-5.3-flash'],secret})).view;
      const id=state.connections.find((x:{label:string})=>x.label===label)?.id;assert(id);
      await json(cr,{action:'set-enabled',revision:state.revision,connectionId:id,enabled:true});
      return id;
    }
    async function choose(connectionId:string){
      const view=await json(cr);
      await json(cr,{action:'set-default',revision:view.revision,
        selection:{connectionId,modelId:'glm-5.3-flash',modeId:'chat-only',tools:[]}});
    }
    async function command(body:object){
      const state=await json(er);
      return json(er,{...body,expectedRevision:state.revision});
    }
    async function send(text:string,expected?:string){
      const before=await json(wr),p=before.nativeConversation.projection;
      await json(wr,{action:'native-conversation',actionId:'tori.conversation.send',release:p.release,
        projectionRevision:p.revision,sessionId:p.sessionId,requestId:randomUUID(),text});
      const deadline=performance.now()+20000;
      do{
        const state=await json(wr);
        if(state.run?.id!==before.run?.id&&['failed','cancelled'].includes(state.run?.phase??'')){
          if(expected!==undefined)throw Error('Fictional provider turn failed: '+JSON.stringify(state.run));
          return;
        }
        if(state.run?.id!==before.run?.id&&state.run?.phase==='completed'){
          if(expected!==undefined)assert.equal(state.messages.filter((m:{role:string})=>m.role==='assistant').at(-1)?.text,expected);
          return;
        }
        await delay(30);
      }while(performance.now()<deadline);
      throw Error('Fictional provider turn did not settle');
    }
    const brief='tori.daily-brief',plain='No Daily Brief tool offered.',succeeded='Fictional brief tool returned normally.';
    const yes=await add(provider,chatLabel,chatCredential);
    const alternate=workspaceDefault==='missing'?undefined:await add(
      workspaceDefault==='same-route'?provider:unqualified,'Fictional workspace default',otherCredential);
    if(alternate)await choose(alternate);
    async function chooseChat(label:string|null){
      const view=await json(wr),models=view.oneMessageModels;
      const id=label===null?null:models.models.find((row:{title:string})=>row.title.endsWith(' · '+label))?.id;
      assert(label===null||id);
      await json(wr,{action:'select-conversation-model',sessionId:view.sessionId,id,
        settingsRevision:models.revision,projectionRevision:view.revision});
    }
    await chooseChat(chatLabel);
    await send('Try unapproved Daily Brief',plain);
    const p=await command({kind:'prepare',action:'enable',extensionId:brief});
    await send('Try prepared but unapproved Daily Brief',plain);
    assert.equal(offers,0);
    await command({kind:'approve',candidateId:p.candidate.id});
    const tr='/api/environment/tools';
    async function grant(enabled:boolean){
      const current=await json(tr),row=current.tools.find((x:{id:string})=>x.id==='tori.daily-brief.run');
      assert(row?.available,'mounted Daily Brief must be visible in ordinary Tools');
      return json(tr,{action:'set-agent-grant',revision:current.revision,toolId:row.id,toolRevision:row.revision,profileId:'tori',enabled});
    }
    await send('An approved extension without a chat tool grant is still denied',plain);
    assert.equal(offers,0);
    await grant(true);
    async function selectAgent(id:string){
      const view=await json(wr);
      await json(wr,{action:'select-agent',id,sessionId:view.sessionId,responderRevision:view.responderRevision});
    }
    await selectAgent('tori.reviewer');
    await send('Try Daily Brief from an agent without this tool grant',plain);
    assert.equal(offers,0);
    await selectAgent('tori');

    if(workspaceDefault==='different-route'){
      await chooseChat(null);
      await send('Try Daily Brief on the unqualified route',plain);
      assert.equal(offers,0);
      await chooseChat(chatLabel);
    }
    const providerView=await json(cr);
    assert.equal(providerView.defaultSelection?.connectionId,alternate);
    await send('Run approved Daily Brief when empty',succeeded);
    assert.equal(offers,1);assert.equal(results,1);assert.equal(briefModelRequests,0);
    await send('Run approved Daily Brief with activity',succeeded);
    assert.equal(offers,2);assert.equal(results,2);assert.equal(briefModelRequests,1);
    assert.deepEqual(summaryDestinations,[endpoint]);
    const count=async()=>(await json(er)).activity.filter((r:{title:string;status:string})=>
      r.title==='Daily Brief'&&r.status==='completed').length;
    assert.equal(await count(),2);
    await grant(false);
    await send('Try Daily Brief without this agent grant',plain);
    assert.equal(await count(),2);
    await grant(true);
    await command({kind:'disable',extensionId:brief});
    await send('Try disabled Daily Brief',plain);
    assert.equal(offers,2);assert.equal(results,2);assert.equal(briefModelRequests,1);
    assert.equal(await count(),2);
    await command({kind:'reenable',extensionId:brief});
    async function rotateInFlight(phase:'offer'|'summary',revoke:()=>Promise<unknown>){
      revoking=true;
      const entered=Promise.withResolvers<void>(), release=Promise.withResolvers<void>();
      hold={phase,entered:entered.resolve,release:release.promise};
      const run=send('Run Daily Brief during revocation at '+phase);
      // Observe whichever fails first and release the fixture even on failure.
      try{
        const reached=await Promise.race([entered.promise.then(()=>true),run.then(()=>false),delay(15000,undefined,{ref:false}).then(()=>false)]);
        assert(reached,'expected to reach held '+phase+' transport');
        await revoke();
      }finally{release.resolve();await run;}
    }
    async function rotateExtension(){
      await command({kind:'disable',extensionId:brief});
      await command({kind:'reenable',extensionId:brief});
    }
    await rotateInFlight('offer',async()=>{
      await grant(false);
      await grant(true);
    });
    assert.deepEqual(summaryDestinations,[endpoint],'a replaced agent grant cannot authorize the previously offered tool');
    assert.equal(await count(),2);
    await rotateInFlight('offer',rotateExtension);
    assert.deepEqual(summaryDestinations,[endpoint],'revocation before tool invocation prevents inner transport');
    assert.equal(await count(),2);
    await rotateInFlight('summary',rotateExtension);
    assert.deepEqual(summaryDestinations,[endpoint,endpoint],'already-started summary stays on Coding Plan');
    assert.equal(await count(),2,'revoked summary cannot create an Activity receipt');
    if(workspaceDefault!=='missing'){
      await rotateInFlight('offer',async()=>{
        const view=await json(cr);
        await json(cr,{action:'rotate',revision:view.revision,connectionId:yes,secret:'rotated-fictional-credential.not-real'});
      });
      assert.deepEqual(summaryDestinations,[endpoint,endpoint],'a different credential revision cannot dispatch the summary');
      assert.equal(await count(),2);
      expectedSummaryCredential='rotated-fictional-credential.not-real';
      await rotateInFlight('summary',async()=>{
        const view=await json(cr);
        await json(cr,{action:'set-enabled',revision:view.revision,connectionId:yes,enabled:false});
      });
      assert.deepEqual(summaryDestinations,[endpoint,endpoint,endpoint],'revocation cannot fall back to the workspace default');
      assert.equal(await count(),2,'disconnected summary cannot create an Activity receipt');
    }else{
      await rotateInFlight('offer',async()=>{
        const view=await json(wr),p=view.nativeConversation.projection;
        await json(wr,{action:'native-conversation',actionId:'tori.conversation.stop',
          release:p.release,projectionRevision:p.revision,sessionId:p.sessionId,runId:view.run.id});
      });
      assert.deepEqual(summaryDestinations,[endpoint,endpoint],'cancelled turn must not make a summary request');
      assert.equal(await count(),2);
    }
    const state=await json(wr);
    assert(!state.messages.some((m:{role:string;text:string})=>m.role==='assistant'&&m.text==='One fictional approved brief activity completed.'));
  }finally{await host.close();}
});
