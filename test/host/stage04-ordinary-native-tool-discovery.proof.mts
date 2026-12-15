import assert from 'node:assert/strict';
import test from 'node:test';
import {randomBytes,randomUUID} from 'node:crypto';
import {mkdtemp,mkdir,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {setTimeout as delay} from 'node:timers/promises';
import {startStandardLocalHost} from '../../src/host/standard-local-host.ts';

test('ordinary owner settings grants native search/load separately and revoked loaded Scene Review has zero effect',async t=>{
  const root=await mkdtemp(join(tmpdir(),'tori-ordinary-native-tool-search-'));
  const workspaceDirectory=join(root,'workspace'),assetsDirectory=join(root,'assets'),vaultKeyFile=join(root,'fixture.key');
  await mkdir(workspaceDirectory,{mode:0o700});await mkdir(assetsDirectory);
  await writeFile(vaultKeyFile,randomBytes(32),{mode:0o600});
  await writeFile(join(assetsDirectory,'index.html'),'<html>Fictional Tori tool discovery</html>');
  const originalFetch=globalThis.fetch,wires:string[][]=[];
  const scene='tori_scene-review_card_offer',helpers=['load_tool','search_tools'];
  let runMode:'eager'|'search'|'revoked'|'none'='none',step=0,revoke:undefined|(()=>Promise<unknown>);
  t.mock.method(globalThis,'fetch',async(input,init)=>{
    const url=new URL(input instanceof Request?input.url:String(input));
    if(url.hostname==='127.0.0.1'&&url.protocol==='http:')return originalFetch(input,init);
    assert.equal(url.href,'https://api.z.ai/api/coding/paas/v4/chat/completions');
    const body=JSON.parse(String(init?.body)),tools=(body.tools??[]).map(tool=>tool.function.name).sort();
    wires.push(tools);assert.equal(body.model,'glm-5.3-flash');
    const chunk=(delta,finish_reason)=>'data: '+JSON.stringify({id:'fictional-discovery',model:body.model,
      object:'chat.completion.chunk',created:1,choices:[{index:0,delta,finish_reason}]})+'\n\n';
    const reply=(delta,finish='stop')=>new Response(chunk(delta,null)+chunk({},finish)+'data: [DONE]\n\n',
      {headers:{'content-type':'text/event-stream'}});
    const call=(name,args)=>reply({tool_calls:[{index:0,id:randomUUID(),type:'function',
      function:{name,arguments:JSON.stringify(args)}}]},'tool_calls');
    const phase=step++;
    if(runMode==='none')assert.deepEqual(tools,[]);
    if(runMode==='eager')assert.deepEqual(tools,[scene]);
    if(runMode==='search'||runMode==='revoked'){
      if(phase===0){assert.deepEqual(tools,helpers);return call('search_tools',{query:'scene review'});}
      if(phase===1){
        assert.deepEqual(tools,helpers);
        assert.match(JSON.stringify(body.messages.at(-1)),/tori_scene-review_card_offer/);
        return call('load_tool',{toolName:scene});
      }
      if(phase===2){
        assert.deepEqual(tools,[...helpers,scene]);
        if(runMode==='revoked')await revoke?.();
        return call(scene,{note:'Fictional framing.'});
      }
      if(phase===3){
        const payload=JSON.stringify(body.messages.at(-1));
        if(runMode==='revoked')assert.doesNotMatch(payload,/"?offered"?[:\\]+"?true/);
        else assert.match(payload,/offered/);
      }
    }
    return reply({role:'assistant',content:'Fictional discovery result.'});
  });
  let host;
  try{
    host=await startStandardLocalHost({settings:{workspaceDirectory,assetsDirectory,vaultKeyFile}});
    const origin=host.server.origin;
    const boot=await fetch(host.server.bootstrapUrl,{redirect:'manual'});assert.equal(boot.status,303);
    const cookie=boot.headers.getSetCookie()[0].split(';')[0];
    const ok=async(path,body?)=>{
      const res=await fetch(origin+path,{headers:{origin,cookie,'content-type':'application/json'},
        ...(body?{method:'POST',body:JSON.stringify(body)}:{})});
      const value=await res.json();assert(res.ok,JSON.stringify({path,status:res.status,value}));return value;
    };
    const settings='/api/environment/connections',extensions='/api/environment/extensions',tools='/api/environment/tools',workspace='/api/workspace';
    const initial=await ok(tools);
    assert(!initial.tools.some(x=>x.id==='tori.scene-review.card.offer'));
    assert(initial.tools.some(x=>x.id==='tori.native-helper.search_tools'&&x.available));
    let state=await ok(extensions);
    state=await ok(extensions,{kind:'prepare',action:'enable',extensionId:'tori.scene-review',expectedRevision:state.revision});
    await ok(extensions,{kind:'approve',candidateId:state.candidate.id,expectedRevision:state.revision});
    let config=await ok(settings);
    config=(await ok(settings,{action:'add',revision:config.revision,label:'Fictional GLM',routeId:'mastra-api:zai-coding-plan',
      modelIds:['glm-5.3-flash'],secret:'obviously-fictional.not-a-key'})).view;
    const connectionId=config.connections[0].id;
    config=(await ok(settings,{action:'set-enabled',revision:config.revision,connectionId,enabled:true})).view;
    await ok(settings,{action:'set-default',revision:config.revision,selection:{connectionId,modelId:'glm-5.3-flash',modeId:'chat-only',tools:[]}});
    async function grant(toolId,profileId,enabled=true){
      const current=await ok(tools),exact=current.tools.find(x=>x.id===toolId);assert(exact,toolId);
      return ok(tools,{action:'set-agent-grant',revision:current.revision,toolId,toolRevision:exact.revision,profileId,enabled});
    }
    async function send(mode){
      runMode=mode;step=0;
      const prior=await ok(workspace),p=prior.nativeConversation.projection;
      await ok(workspace,{action:'native-conversation',actionId:'tori.conversation.send',release:p.release,sessionId:p.sessionId,
        projectionRevision:p.revision,requestId:randomUUID(),text:'Fictional scene review, '+mode+'.'});
      for(let i=0;i<100;i++){
        const view=await ok(workspace);
        if(view.run?.id!==prior.run?.id&&['completed','failed'].includes(view.run?.phase))return view.run;
        await delay(20);
      }
      assert.fail('Native hub did not settle');
    }
    const count=()=>{
      const db=new DatabaseSync(join(workspaceDirectory,'chat-extension-cards.sqlite'),{readOnly:true});
      try{
        const table=db.prepare("SELECT name FROM sqlite_schema WHERE type='table' AND name LIKE '%card%'").get()?.name;
        assert.equal(table,'tori_chat_extension_card');
        return Number(db.prepare('SELECT COUNT(*) AS total FROM tori_chat_extension_card').get()?.total);
      }finally{db.close();}
    };
    await grant('tori.scene-review.card.offer','tori');
    await grant('tori.native-helper.search_tools','tori');
    assert.equal((await send('eager')).phase,'completed');
    await grant('tori.native-helper.load_tool','tori');
    assert.equal((await send('search')).phase,'completed');
    const effects=count();
    assert.equal(effects,1);
    revoke=()=>grant('tori.native-helper.load_tool','tori',false);
    await send('revoked');
    assert.equal(count(),effects);
    assert.equal((await send('eager')).phase,'completed');
    const before=await ok(workspace);
    await ok(workspace,{action:'select-agent',id:'tori.reviewer',sessionId:before.sessionId,responderRevision:before.responderRevision});
    assert.equal((await send('none')).phase,'completed');
    assert(wires.some(row=>row.includes('search_tools')));
  }finally{await host?.close();await rm(root,{recursive:true,force:true});}
});
