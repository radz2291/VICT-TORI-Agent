import assert from 'node:assert/strict';
import test from 'node:test';
import {randomBytes,randomUUID} from 'node:crypto';
import {mkdtemp,mkdir,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import {startStandardLocalHost} from '../../src/host/standard-local-host.ts';

test('ordinary Skills inventory and independent Tools grants admit exact native filmmaking references',async t=>{
  const root=await mkdtemp(join(tmpdir(),'tori-ordinary-skills-settings-'));
  const workspaceDirectory=join(root,'workspace'),assetsDirectory=join(root,'assets'),vaultKeyFile=join(root,'fixture.key');
  await mkdir(workspaceDirectory,{mode:0o700});await mkdir(assetsDirectory);
  await writeFile(vaultKeyFile,randomBytes(32),{mode:0o600});
  await writeFile(join(assetsDirectory,'index.html'),'<html>Fictional Tori skill proof</html>');
  const originalFetch=globalThis.fetch;
  const calls:{tools:string[];prompt:string}[]=[];
  let scene:'plain'|'film'='plain',step=0;
  t.mock.method(globalThis,'fetch',async(input,init)=>{
    const url=new URL(input instanceof Request?input.url:String(input));
    if(url.hostname==='127.0.0.1'&&url.protocol==='http:')return originalFetch(input,init);
    assert.equal(url.href,'https://api.z.ai/api/coding/paas/v4/chat/completions');
    const body=JSON.parse(String(init?.body)),tools=(body.tools??[]).map(tool=>tool.function.name).sort();
    assert.equal(body.model,'glm-5.3-flash');
    calls.push({tools,prompt:JSON.stringify(body.messages)});
    const chunk=(delta,finish_reason)=>'data: '+JSON.stringify({id:'fictional-skills-settings',model:body.model,
      object:'chat.completion.chunk',created:1,choices:[{index:0,delta,finish_reason}]})+'\n\n';
    const reply=(delta,finish='stop')=>new Response(chunk(delta,null)+chunk({},finish)+'data: [DONE]\n\n',
      {headers:{'content-type':'text/event-stream'}});
    const call=(name,args)=>reply({tool_calls:[{index:0,id:randomUUID(),type:'function',
      function:{name,arguments:JSON.stringify(args)}}]},'tool_calls');
    const phase=step++;
    if(scene==='film'&&phase===0){
      assert.deepEqual(tools,['load_skill','search_skills']);
      assert.doesNotMatch(calls.at(-1)!.prompt,/FILM_PROMPT_CANARY|FILM_REF_PRIMARY/);
      return call('search_skills',{query:'camera continuity test'});
    }
    if(scene==='film'&&phase===1)return call('load_skill',{skillName:'camera-continuity'});
    if(scene==='film'&&phase===2){
      assert(tools.includes('skill_read'));
      assert.match(calls.at(-1)!.prompt,/FILM_PROMPT_CANARY/);
      return call('skill_read',{skillName:'camera-continuity',path:'camera/test.md'});
    }
    return reply({role:'assistant',content:'Fictional settings result.'});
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
    const settings='/api/environment/connections',skills='/api/environment/skills',tools='/api/environment/tools',workspace='/api/workspace';
    let config=await ok(settings);
    config=(await ok(settings,{action:'add',revision:config.revision,label:'Fictional GLM',routeId:'mastra-api:zai-coding-plan',
      modelIds:['glm-5.3-flash'],secret:'obviously-fictional.not-a-key'})).view;
    const connectionId=config.connections[0].id;
    config=(await ok(settings,{action:'set-enabled',revision:config.revision,connectionId,enabled:true})).view;
    await ok(settings,{action:'set-default',revision:config.revision,selection:{connectionId,modelId:'glm-5.3-flash',modeId:'chat-only',tools:[]}});
    const bundle={skillMd:'---\nname: camera-continuity\ndescription: Prepare a camera continuity test.\n---\nFILM_PROMPT_CANARY\n',
      references:[{path:'camera/test.md',text:'FILM_REF_PRIMARY'},{path:'lights/test.md',text:'FILM_REF_UNSELECTED'}]};
    const {preview}=await ok(skills,{operation:'preview',source:'imported-text',bundle});
    const {name,digest}=preview;
    const info=await ok(skills);
    await ok(skills,{operation:'save',expectedRevision:info.revision,source:'imported-text',bundle,reviewedDigest:digest});
    async function skill(operation,extra){
      return ok(skills,{operation,name,digest,expectedRevision:(await ok(skills)).revision,...extra});
    }
    await skill('set-enabled',{enabled:true});
    await skill('set-assignment',{profileId:'tori',enabled:true});
    async function grant(name,enabled=true){
      const current=await ok(tools),toolId='tori.native-helper.'+name,row=current.tools.find(x=>x.id===toolId);
      assert(row?.available);
      return ok(tools,{action:'set-agent-grant',revision:current.revision,toolId,toolRevision:row.revision,profileId:'tori',enabled});
    }
    async function send(mode:string,topic:string){
      scene=mode as 'plain'|'film';step=0;
      const offset=calls.length,prior=await ok(workspace),p=prior.nativeConversation.projection;
      await ok(workspace,{action:'native-conversation',actionId:'tori.conversation.send',release:p.release,sessionId:p.sessionId,
        projectionRevision:p.revision,requestId:randomUUID(),text:topic});
      for(let i=0;i<100;i++){
        const view=await ok(workspace);
        if(view.run?.id!==prior.run?.id&&['completed','failed'].includes(view.run?.phase)){
          assert.equal(view.run.phase,'completed');
          return calls.slice(offset);
        }
        await delay(20);
      }
      assert.fail('Ordinary tool-helper reply did not settle');
    }
    assert.deepEqual((await send('plain','Assigned skill, no helper grants.'))[0].tools,[]);
    await grant('search_skills');await grant('load_skill');
    assert.deepEqual((await send('plain','Missing independent read grant.'))[0].tools,[]);
    await grant('skill_read');
    const outputs=await send('film','Help with a camera continuity test.');
    assert.equal(outputs.length,4);
    assert.match(outputs.at(-1)!.prompt,/FILM_REF_PRIMARY/);
    assert.doesNotMatch(outputs.at(-1)!.prompt,/FILM_REF_UNSELECTED/);
    await grant('load_skill',false);
    const plain=await send('plain','Reply without loading a skill.');
    assert.deepEqual(plain[0].tools,[]);
    assert.doesNotMatch(plain[0].prompt,/FILM_PROMPT_CANARY|FILM_REF_PRIMARY/);
  }finally{await host?.close();await rm(root,{recursive:true,force:true});}
});
