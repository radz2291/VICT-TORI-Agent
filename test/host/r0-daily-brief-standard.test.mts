import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {mkdtemp,mkdir,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import test from 'node:test';
import {createDeterministicOfflineModel} from '@victframework/mastra';
import {DAILY_BRIEF} from '../../extensions/daily-brief/daily-brief.ts';
import type {Stage02View} from '../../src/browser/stage02-port.ts';
import {createChatGptPlanProvider,PLAN_SIGN_IN_ROUTE} from '../../src/host/chatgpt-plan-provider.ts';
import {PLAN_MODEL_PREFERENCE,PLAN_PROVIDER_ID} from '../../src/host/plan-model-selection.ts';
import {startLocalWorkspaceServer} from '../../src/host/local-http.ts';
import {openStage02Coordinator} from '../../src/host/stage02-preview.ts';

const stageEndpoint='/api/environment/extensions';
const providerEndpoint='/api/environment/connections';
const summary='Fictional Daily Brief from the authorized activity window.';

test('standard Daily Brief consent and activity boundaries with Run now, clock, revocation and reopen',async t=>{
  const directory=await mkdtemp(join(tmpdir(),'tori-r0-brief-proof-'));
  const assetsDir=join(directory,'assets');
  await mkdir(assetsDir);await writeFile(join(assetsDir,'index.html'),'<title>Tori fictional test</title>');
  const vaultKey=randomBytes(32), modelId=PLAN_MODEL_PREFERENCE[0];
  let now='2026-12-15T00:28:00.000Z', tokenTime=1000;
  let beforeToken:(()=>Promise<void>)|undefined;
  let resolveToken:((signal?:AbortSignal)=>Promise<string>)|undefined;
  const wire:string[]=[];
  const reply=createDeterministicOfflineModel({script:new Proxy(Object.create(null),{get:()=>({kind:'text',text:summary})})});
  const plan=createChatGptPlanProvider({
    requireTurnAuthorization:true,now:()=>tokenTime,
    request:(async()=>assert.fail('No external network calls are allowed in this proof')) as typeof fetch,
    createModel({resolveAccessToken}){
      resolveToken=resolveAccessToken;
      return {...reply,provider:PLAN_PROVIDER_ID,modelId,async doStream(input:Parameters<typeof reply.doStream>[0]){
        await beforeToken?.();
        // This actual Plan adapter must release its token before any mock wire call.
        assert.equal(await resolveAccessToken(input.abortSignal),'fictional-only-plan-grant');
        assert.equal(input.tools?.length??0,0,'Daily Brief never carries tools to the summarizer');
        wire.push(JSON.stringify(input.prompt));
        return reply.doStream(input);
      }} as never;
    },
  });
  const options={directory,vaultKey,now:()=>new Date(now),standardLocal:{adapters:[plan.adapter]}};
  async function start(){
    const core=await openStage02Coordinator(options);
    try{
      const server=await startLocalWorkspaceServer({assetsDir,stage02:core.stage02,createWorkspacePort:core.createWorkspacePort,
        get providerConnections(){return core.workspace?.providerConnections;}});
      const origin=server.origin;
      assert.equal((await fetch(origin+stageEndpoint)).status,401);
      const auth=await fetch(server.bootstrapUrl,{redirect:'manual'});
      assert.equal(auth.status,303);
      const cookie=auth.headers.getSetCookie()[0]?.split(';')[0];
      assert.ok(cookie);
      const request=async<T>(path:string,body?:object)=>{
        const response=await fetch(origin+path,{headers:{origin,cookie,'content-type':'application/json'},
          ...(body?{method:'POST',body:JSON.stringify(body)}:{})});
        return {status:response.status,data:await response.json() as T};
      };
      return {core,request,async close(){try{await server.close();}finally{await core.close();}}};
    }catch(error){await core.close();throw error;}
  }
  let app=await start();
  t.after(async()=>{await app.close();await rm(directory,{recursive:true,force:true,maxRetries:8,retryDelay:75});});
  async function stage(){
    const response=await app.request<Stage02View>(stageEndpoint);
    assert.equal(response.status,200);return response.data;
  }
  async function command(body:object){
    return app.request<Stage02View&{error?:string}>(stageEndpoint,{...body,expectedRevision:(await stage()).revision});
  }
  async function configureConnection(){
    const port=app.core.workspace?.providerConnections;
    assert.ok(port);
    const start=await port.view();
    // A fixture grant enters only via the same server-only port used after consent.
    const linked=await port.recordConsentedConnection(start.revision,{routeId:PLAN_SIGN_IN_ROUTE,label:'Fictional Plan',
      modelIds:[modelId],protectedGrant:JSON.stringify({schema:'tori.chatgpt-plan-grant@1',token:'fictional-only-plan-grant',
        expiresAt:61_000,models:[modelId]})});
    const connectionId=linked.connections[0]!.id;
    const enabled=await mutate({action:'set-enabled',revision:linked.revision,connectionId,enabled:true});
    await mutate({action:'set-default',revision:enabled.view.revision,selection:{connectionId,modelId,modeId:'chat-only',tools:[]}});
    return connectionId;
  }
  type ProviderReply={view:{revision:number}};
  async function mutate(body:object){
    const r=await app.request<ProviderReply>(providerEndpoint,body);
    assert.equal(r.status,200,JSON.stringify(r.data));return r.data;
  }
  const connectionId=await configureConnection();
  const prepared=await command({kind:'prepare',action:'enable',extensionId:DAILY_BRIEF.id});
  assert.equal(prepared.status,200,JSON.stringify(prepared.data));
  assert.ok(prepared.data.candidate);
  const enabled=await command({kind:'approve',candidateId:prepared.data.candidate.id});
  assert.equal(enabled.status,200,JSON.stringify(enabled.data));
  assert.equal(enabled.data.entries.find(e=>e.id===DAILY_BRIEF.id)?.state,'enabled');

  const run=()=>command({kind:'run',extensionId:DAILY_BRIEF.id});
  const empty=await run();
  assert.equal(empty.status,200,JSON.stringify(empty.data));
  assert.match(empty.data.activity[0]?.detail??'',/No approved workspace activity/);
  assert.deepEqual(wire,[]);

  for(const [title,at] of [
    ['M-excluded-start','2026-12-14T00:29:00.000Z'],
    ['S-excluded-start','2026-12-14T00:30:00.000Z'],
    ['Both-included-newer','2026-12-14T04:00:00.000Z'],
    ['M-included-end','2026-12-15T00:29:00.000Z'],
    ['S-included-end','2026-12-15T00:30:00.000Z'],
    ['Both-excluded-future','2026-12-15T00:30:00.001Z'],
  ]){
    app.core.environment.recordActivity({id:title,title,at,status:'completed'});
  }

  now='2026-12-15T00:29:00.000Z';
  const manual=await run();
  assert.equal(manual.status,200,JSON.stringify(manual.data));
  assert.ok(manual.data.activity.some(row=>row.detail===summary));
  assert.equal(wire.length,1);
  assert.match(wire[0]!,/M-included-end/);assert.match(wire[0]!,/Both-included-newer/);
  assert.doesNotMatch(wire[0]!,/M-excluded-start|S-included-end|Both-excluded-future|workspaceId/);

  now='2026-12-15T00:30:00.000Z';
  const hasBrief=()=>stage().then(state=>state.activity.filter(row=>row.detail===summary).length);
  // The ordinary timer owns this occurrence; no direct tick to produce it.
  const deadline=performance.now()+12_000;
  while(await hasBrief()<2&&performance.now()<deadline)await delay(50);
  assert.equal(await hasBrief(),2,'native timer must settle the populated brief');
  assert.equal(wire.length,2);
  assert.match(wire[1]!,/S-included-end/);assert.match(wire[1]!,/Both-included-newer/);
  assert.doesNotMatch(wire[1]!,/M-excluded-start|S-excluded-start|Both-excluded-future|workspaceId/);
  await app.core.tick();await app.core.tick();
  assert.equal(wire.length,2,'repeated native tick must not dispatch twice');

  await app.close();app=await start();
  await app.core.tick();
  assert.equal(await hasBrief(),2);
  assert.equal(wire.length,2,'cold restart must not dispatch the same occurrence');

  now='2026-12-15T00:31:00.000Z';
  const entered=Promise.withResolvers<void>(), resume=Promise.withResolvers<void>();
  beforeToken=()=>{entered.resolve();return resume.promise;};
  const pending=run();
  try{
    assert.equal(await Promise.race([entered.promise.then(()=>true),delay(6000,false)]),true,
      'a prepared model waits just before its actual token use');
    const view=await app.request<{revision:number}>(providerEndpoint);
    assert.equal(view.status,200);
    await mutate({action:'set-enabled',revision:view.data.revision,connectionId,enabled:false});
  }finally{beforeToken=undefined;resume.resolve();}
  assert.equal((await pending).status,503);
  assert.equal(wire.length,2,'a revoked connection must stop before model dispatch');
  assert.equal(await hasBrief(),2);
  assert.ok(resolveToken);
  await assert.rejects(resolveToken(),/CONSENT_EXPIRED_OR_UNAVAILABLE/,
    'model authorization cannot outlive the admitted action');
  const connectionView=await app.request<{revision:number}>(providerEndpoint);
  const restored=await mutate({action:'set-enabled',revision:connectionView.data.revision,connectionId,enabled:true});
  await mutate({action:'set-default',revision:restored.view.revision,selection:{connectionId,modelId,modeId:'chat-only',tools:[]}});

  now='2026-12-16T00:30:00.000Z';
  const scheduleEntered=Promise.withResolvers<void>(), scheduleResume=Promise.withResolvers<void>();
  beforeToken=()=>{scheduleEntered.resolve();return scheduleResume.promise;};
  const abandoned=app.core.tick();
  try{
    assert.equal(await Promise.race([scheduleEntered.promise.then(()=>true),delay(6000,false)]),true);
    assert.equal((await command({kind:'disable',extensionId:DAILY_BRIEF.id})).status,200);
    assert.equal((await command({kind:'reenable',extensionId:DAILY_BRIEF.id})).status,200);
  }finally{beforeToken=undefined;scheduleResume.resolve();}
  await abandoned;await app.core.tick();await app.core.tick();
  assert.equal(wire.length,2,'reenabling never revives a brief admitted before revocation or repeats its occurrence');
  assert.equal(await hasBrief(),2);

  now='2026-12-16T00:31:00.000Z';
  app.core.environment.recordActivity({id:'expiry-fixture',title:'Fictional expiry activity',at:now,status:'completed'});
  tokenTime=61_000;
  assert.equal((await run()).status,503);
  assert.equal(wire.length,2,'expired consent must not reach model dispatch');
});
