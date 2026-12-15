import assert from 'node:assert/strict';
import test from 'node:test';
import {randomBytes,randomUUID} from 'node:crypto';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createOwnerProviderSetup} from '../../src/host/owner-provider-setup.ts';
import {openOwnerConfiguredNativeConversation} from '../../src/host/native-fixture.ts';
import {skillHelperNames} from '../../src/settings/skill-library.ts';

test('governed skill helper, skill and session grants are separately required on the exact native route',async t=>{
  const directory=await mkdtemp(join(tmpdir(),'tori-ordinary-governed-skills-'));
  const {adapters,providerApprovedSummary,nativeThinking}=createOwnerProviderSetup();
  const calls: {tools:string[];prompt:string}[]=[];
  const fetched=globalThis.fetch;
  let grantEpoch=1;
  const helperGrants=new Set<string>();
  let task='plain',phase=0;
  let release:ReturnType<Awaited<ReturnType<typeof openOwnerConfiguredNativeConversation>>['helperCatalogBinding']>;
  let setup:Awaited<ReturnType<typeof openOwnerConfiguredNativeConversation>>|undefined;
  t.mock.method(globalThis,'fetch',async(input,init)=>{
    const url=new URL(input instanceof Request?input.url:String(input));
    if(url.hostname==='127.0.0.1')return fetched(input,init);
    assert.equal(url.href,'https://api.z.ai/api/coding/paas/v4/chat/completions');
    const body=JSON.parse(String(init?.body));
    const tools=(body.tools??[]).map(x=>x.function.name);
    calls.push({tools,prompt:JSON.stringify(body.messages)});
    const chunk=(delta,finish_reason)=>'data: '+JSON.stringify({id:'fictional-skill-lane',model:body.model,object:'chat.completion.chunk',
      created:1,choices:[{index:0,delta,finish_reason}]})+'\n\n';
    const reply=(delta,finish='stop')=>new Response(chunk(delta,null)+chunk({},finish)+'data: [DONE]\n\n',
      {headers:{'content-type':'text/event-stream'}});
    const call=(name,args)=>reply({tool_calls:[{index:0,id:randomUUID(),type:'function',
      function:{name,arguments:JSON.stringify(args)}}]},'tool_calls');
    const step=phase++;
    if(task==='film'&&step===0){assert.deepEqual(tools,['search_skills','load_skill']);return call('search_skills',{query:'camera continuity rehearsal'});}
    if(task==='film'&&step===1){assert.match(calls.at(-1)!.prompt,/camera-rehearsal/);return call('load_skill',{skillName:'camera-rehearsal'});}
    if(task==='film'&&step===2){assert(tools.includes('skill_read'));assert.match(calls.at(-1)!.prompt,/FILM_INSTRUCTIONS/);
      return call('skill_read',{skillName:'camera-rehearsal',path:'camera/continuity.md'});}
    if(task==='irrelevant'&&step===0)return call('search_skills',{query:'basalt geology zircon'});
    if(task==='irrelevant'&&step===1)assert.match(calls.at(-1)!.prompt,/No eligible skill matched/);
    if(task==='revoked'&&step===0){assert(tools.includes('load_skill'));helperGrants.delete('load_skill');grantEpoch++;
      return call('load_skill',{skillName:'camera-rehearsal'});}
    return reply({role:'assistant',content:'Fictional result.'});
  });
  try{
    setup=await openOwnerConfiguredNativeConversation({directory,vaultKey:randomBytes(32),standardOwnerLocal:true,
    sharedConversation:true,modeId:'chat-only',adapters,providerApprovedSummary,nativeThinking,
    assignedSkillHelperRevision(profile,helper,version,occurrence){
      if(profile==='tori'&&release?.releaseVersion===version&&release.occurrence===occurrence&&helperGrants.has(helper))
        return grantEpoch;
    }});
    release=setup.helperCatalogBinding();
    assert(release&&await release.stillAuthorized());
    const provider=setup.providerConnections!;
    let settings=await provider.view();
    const [modelId]=['glm-5.3-flash'];
    const {view:added}=await provider.mutate({action:'add',revision:settings.revision,label:'Fictional GLM',
      routeId:'mastra-api:zai-coding-plan',modelIds:[modelId],secret:'fictional-credential.not-a-key'});
    const connectionId=added.connections[0]!.id;
    const {view:enabled}=await provider.mutate({action:'set-enabled',revision:added.revision,connectionId,enabled:true});
    await provider.mutate({action:'set-default',revision:enabled.revision,selection:{connectionId,modelId,modeId:'chat-only',tools:[]}});
    const catalog=setup.skillCatalog!;
    const bundle={skillMd:'---\nname: camera-rehearsal\ndescription: Plan camera continuity rehearsal.\n---\nFILM_INSTRUCTIONS\n',
      references:[{path:'camera/continuity.md',text:'FILM_REFERENCE_ONE'},{path:'lighting/note.md',text:'FILM_REFERENCE_TWO'}]};
    const {preview}=catalog.command({operation:'preview',source:'imported-text',bundle});
    const {name,digest}=preview;
    catalog.command({operation:'save',expectedRevision:catalog.view().revision,source:'imported-text',bundle,reviewedDigest:digest});
    const update=(operation,enabled,extra={})=>catalog.command({operation,name,digest,expectedRevision:catalog.view().revision,enabled,...extra});
    update('set-enabled',true);
    update('set-assignment',true,{profileId:'tori'});
    const session=setup.sessions()[0]!.id;
    async function run(kind:string,message:string){
      task=kind;phase=0;
      const before=calls.length;
      const turn=await setup!.start(session,message,{idempotencyKey:randomUUID()});
      const outcome=await turn.outcomePromise;
      assert.equal(outcome.status,'completed',outcome.errorCode);
      return calls.slice(before);
    }
    assert.deepEqual((await run('plain','Film request without granted helpers.'))[0].tools,[]);
    for(const helper of skillHelperNames)helperGrants.add(helper);
    const unrelated=await run('plain','What is a square?');
    assert(unrelated[0].tools.includes('search_skills'));
    assert(!unrelated[0].prompt.includes('FILM_INSTRUCTIONS'));
    const irrelevant=await run('irrelevant','What is a zircon?');
    assert.doesNotMatch(irrelevant.at(-1)!.prompt,/FILM_INSTRUCTIONS|FILM_REFERENCE_ONE/);
    const film=await run('film','Help with camera continuity rehearsal.');
    assert.equal(film.length,4);
    assert.match(film.at(-1)!.prompt,/FILM_REFERENCE_ONE/);
    assert.doesNotMatch(film.at(-1)!.prompt,/FILM_REFERENCE_TWO/);
    const revoked=await run('revoked','Try to load after the helper is removed.');
    assert.doesNotMatch(revoked.at(-1)!.prompt,/FILM_INSTRUCTIONS|FILM_REFERENCE_ONE/);
    helperGrants.add('load_skill');grantEpoch++;
    await setup.selectResponder!(session,'tori.reviewer',setup.sessions()[0]!.responderRevision!);
    assert.deepEqual((await run('plain','The reviewer has no grant.'))[0].tools,[]);
    await setup.selectResponder!(session,'tori',setup.sessions()[0]!.responderRevision!);
    update('set-enabled',false);
    assert.deepEqual((await run('plain','The assigned skill is disabled.'))[0].tools,[]);
    update('set-enabled',true);
    update('set-assignment',false,{profileId:'tori'});
    assert.deepEqual((await run('plain','The skill assignment is removed.'))[0].tools,[]);
    assert.doesNotMatch(JSON.stringify(await setup.history(session)),/FILM_INSTRUCTIONS|FILM_REFERENCE_ONE/);
  }finally{
    await setup?.close();await rm(directory,{recursive:true,force:true});
  }
});
