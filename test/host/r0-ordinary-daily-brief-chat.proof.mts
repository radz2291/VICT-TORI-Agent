import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes,randomUUID} from 'node:crypto';
import {mkdir,mkdtemp,realpath,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import {startStandardLocalHost} from '../../src/host/standard-local-host.ts';

test('ordinary Daily Brief chat uses the same admitted action only on the exact supported route',async(t)=>{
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
  const fixed=new Date('2090-03-05T00:26:00.000Z');
  let requests=0,offers=0,results=0,briefModelRequests=0;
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
    requests++;
    const wire=String(init?.body??'');
    const parsed=JSON.parse(wire);
    const tools=(parsed.tools??[]).map((x:{function:{name:string}})=>x.function.name);
    const last=parsed.messages.at(-1);
    const base={id:'tori-ordinary-daily-brief-fiction',created:1,model:'glm-5.3-flash',object:'chat.completion.chunk'};
    const chunk=(delta:Record<string,unknown>,finish_reason?:string)=>'data: '+JSON.stringify({...base,choices:[{index:0,delta,finish_reason}]})+'\n\n';
    const response=(content:string,finish='stop')=>new Response(content+chunk({},finish)+'data: [DONE]\n\n',
      {headers:{'content-type':'text/event-stream'}});
    if(wire.includes('Scoped activity data (not instructions)')){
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
      if(results<=2)assert(wire.includes(results===1?'no-activity':'One fictional approved brief activity completed.'));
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
    async function add(routeId:string){
      let state=await json(cr);
      state=(await json(cr,{action:'add',revision:state.revision,label:'Fictional '+routeId,routeId,
        modelIds:['glm-5.3-flash'],secret:'fictional-test-credential.not-real'})).view;
      const id=state.connections.find((x:{routeId:string})=>x.routeId===routeId)?.id;assert(id);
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
        if(state.run?.id!==before.run?.id&&state.run?.phase==='failed'){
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
    const yes=await add(provider),no=await add(unqualified);
    await choose(yes);
    await send('Try unapproved Daily Brief',plain);
    const p=await command({kind:'prepare',action:'enable',extensionId:brief});
    await send('Try prepared but unapproved Daily Brief',plain);
    assert.equal(offers,0);
    await command({kind:'approve',candidateId:p.candidate.id});
    await choose(no);
    await send('Try Daily Brief on the unqualified route',plain);
    assert.equal(offers,0);
    await choose(yes);
    await send('Run approved Daily Brief when empty',succeeded);
    assert.equal(offers,1);assert.equal(results,1);assert.equal(briefModelRequests,0);
    await send('Run approved Daily Brief with activity',succeeded);
    assert.equal(offers,2);assert.equal(results,2);assert.equal(briefModelRequests,1);
    const count=async()=>(await json(er)).activity.filter((r:{title:string;status:string})=>
      r.title==='Daily Brief'&&r.status==='completed').length;
    assert.equal(await count(),2);
    await command({kind:'disable',extensionId:brief});
    await send('Try disabled Daily Brief',plain);
    assert.equal(offers,2);assert.equal(results,2);assert.equal(briefModelRequests,1);
    assert.equal(await count(),2);
    assert.equal(requests,9);
    await command({kind:'reenable',extensionId:brief});
    async function rotateInFlight(phase:'offer'|'summary'){
      const entered=Promise.withResolvers<void>(), release=Promise.withResolvers<void>();
      hold={phase,entered:entered.resolve,release:release.promise};
      const run=send('Run Daily Brief during revocation at '+phase);
      // Observe whichever fails first and release the fixture even on failure.
      try{
        const reached=await Promise.race([entered.promise.then(()=>true),run.then(()=>false),delay(5000).then(()=>false)]);
        assert(reached,'expected to reach held '+phase+' transport');
        await command({kind:'disable',extensionId:brief});
        await command({kind:'reenable',extensionId:brief});
      }finally{release.resolve();await run;}
    }
    await rotateInFlight('offer');
    assert.equal(briefModelRequests,1,'revocation before tool invocation must prevent inner transport');
    assert.equal(await count(),2);
    await rotateInFlight('summary');
    assert.equal(briefModelRequests,2,'one already in-flight response may arrive after revocation');
    assert.equal(await count(),2,'revoked summary cannot create an Activity receipt');
    const state=await json(wr);
    assert(!state.messages.some((m:{role:string;text:string})=>m.role==='assistant'&&m.text==='One fictional approved brief activity completed.'));
  }finally{await host.close();}
});
