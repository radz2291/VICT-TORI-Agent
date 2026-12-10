import assert from 'node:assert/strict';
import {rm} from 'node:fs/promises';
import {mkdirSync,mkdtempSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import test from 'node:test';
import type {Stage02View} from '../../src/browser/stage02-port.ts';
import type {WorkspaceView} from '../../src/browser/port.ts';
import {startStage02Preview} from '../../src/host/stage02-preview.ts';

test('installed Stage 2 endpoints select and run both examples with chat, clock and cold restart',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'tori-stage02-product-'));
  const assetsDir=join(dir,'assets');
  mkdirSync(assetsDir);writeFileSync(join(assetsDir,'index.html'),'<title>Generated Tori</title>');
  let fixed=new Date('2026-12-10T00:28:00.000Z');
  const options={directory:dir,assetsDir,vaultKey:new Uint8Array(32).fill(7),now:()=>fixed};
  let app=await startStage02Preview(options);
  t.after(async()=>{await app.close();await rm(dir,{recursive:true,force:true,maxRetries:8,retryDelay:75});});
  const endpoint='/api/environment/extensions';
  assert.equal((await fetch(app.server.origin+endpoint)).status,401);
  const login=async()=>{
    const r=await fetch(app.server.bootstrapUrl,{redirect:'manual'});
    assert.equal(r.status,303);
    const cookie=r.headers.getSetCookie()[0]!.split(';')[0];
    return async function request<T>(path:string,body?:object){
      const origin=app.server.origin;
      const r=await fetch(origin+path,{headers:{cookie,origin,'content-type':'application/json'},
        ...(body?{method:'POST',body:JSON.stringify(body)}:{})});
      return {status:r.status,data:await r.json() as T};
    };
  };
  let request=await login();
  const stage=async()=>{const v=await request<Stage02View>(endpoint);assert.equal(v.status,200);return v.data;};
  const view=async()=>{const w=await request<WorkspaceView>('/api/workspace');assert.equal(w.status,200);return w.data;};
  const cmd=async(body:object)=>request<Stage02View&{error?:string}>(endpoint,{...body,expectedRevision:(await stage()).revision});
  const brief='tori.daily-brief',check='tori.scheduled-job-check';

  async function enable(extensionId:string){
    const prep=await cmd({kind:'prepare',extensionId,action:'enable'});
    assert.equal(prep.status,200,JSON.stringify(prep.data));
    assert.ok(prep.data.candidate?.releaseVersion&&prep.data.candidate.lockDigest.startsWith('sha256:'));
    assert.equal(prep.data.entries.find(x=>x.id===extensionId)?.state,'available');
    const result=await cmd({kind:'approve',candidateId:prep.data.candidate.id});
    assert.equal(result.status,200,JSON.stringify(result.data));
    assert.equal(result.data.entries.find(x=>x.id===extensionId)?.state,'enabled');
  }
  assert.equal((await view()).stage02,true);
  assert.equal((await cmd({kind:'run',extensionId:brief})).status,403);
  await enable(brief);
  await enable(check);
  const mounted=await app.inspect();
  assert.equal(mounted?.layers.source.state,'matched');
  assert.equal(mounted?.layers.assembly.state,'matched');
  assert.equal(mounted?.relations.filter(x=>x.kind==='triggers').length,2);
  const manual=await cmd({kind:'run',extensionId:brief});
  assert.equal(manual.status,200,JSON.stringify(manual.data));
  assert.match(manual.data.activity[0]?.detail??'',/generated rehearsal note is waiting/i);
  const session=await view();
  assert.ok(session.nativeConversation?.projection);
  const send=await request<WorkspaceView>('/api/workspace',{action:'native-conversation',actionId:'tori.conversation.send',
    text:'Run Daily Brief',sessionId:session.sessionId,requestId:crypto.randomUUID(),
    projectionRevision:session.nativeConversation.projection.revision,release:session.nativeConversation.projection.release});
  assert.equal(send.status,200);
  let settled:WorkspaceView|undefined;
  for(let i=0;i<130;i++){
    await delay(30);
    settled=await view();
    if(settled.run?.phase==='completed'||settled.run?.phase==='failed')break;
  }
  assert.equal(settled?.run?.phase,'completed');
  assert.equal((await stage()).activity.filter(x=>x.title==='Daily Brief').length,2);
  async function waitForClockReceipt(title:string,count:number){
    const deadline=performance.now()+10_000;
    let observed=0;
    do{
      observed=(await stage()).activity.filter(row=>row.title===title).length;
      if(observed===count)break;
      await delay(40);
    }while(performance.now()<deadline);
    assert.equal(observed,count,`trusted clock dispatch for ${title}`);
  }
  // Inject wall time only. Native schedules are dispatched by the host's
  // real polling timer, not a test call or a browser mutation endpoint.
  fixed=new Date('2026-12-10T00:30:02.000Z');
  await waitForClockReceipt('Daily Brief',3);
  await app.tick();await app.tick();
  assert.equal((await stage()).activity.filter(x=>x.title==='Daily Brief').length,3);
  fixed=new Date('2026-12-10T00:35:02.000Z');
  await waitForClockReceipt('Scheduled Job Check',1);
  let old=await view();
  await app.close();
  app=await startStage02Preview(options);
  request=await login();
  await app.tick();
  assert.equal((await stage()).activity.length,4);
  assert.deepEqual((await view()).sessions,old.sessions);
  assert.deepEqual((await view()).messages,old.messages);
  assert.equal((await cmd({kind:'pause',extensionId:brief})).status,200);
  assert.equal((await stage()).entries.find(x=>x.id===brief)?.state,'paused');
  const upgrade=await cmd({kind:'prepare',extensionId:brief,action:'upgrade'});
  fixed=new Date('2026-12-10T00:35:03.000Z');
  assert.equal(upgrade.status,200,JSON.stringify(upgrade.data));
  assert.equal(upgrade.data.candidate?.version,'1.1.0');
  assert.equal(upgrade.data.entries.find(x=>x.id===brief)?.version,'1.0.0');
  const upgraded=await cmd({kind:'approve',candidateId:upgrade.data.candidate!.id});
  assert.equal(upgraded.status,200,JSON.stringify(upgraded.data));
  assert.equal(upgraded.data.entries.find(x=>x.id===brief)?.state,'paused');
  assert.equal(upgraded.data.entries.find(x=>x.id===brief)?.version,'1.1.0');
  assert.match(upgraded.data.entries.find(x=>x.id===brief)?.scheduleLabel??'',/08:32/);
  assert.deepEqual((await view()).messages,old.messages);
  fixed=new Date('2026-12-11T00:29:50.000Z');
  const versionBeforeDisable=(await view()).nativeConversation!.projection.release;
  const revisionBeforeDisable=(await stage()).revision;
  const disabled=await cmd({kind:'disable',extensionId:brief});
  assert.equal(disabled.status,200,JSON.stringify(disabled.data));
  assert.equal(disabled.data.entries.find(x=>x.id===brief)?.state,'disabled');
  assert.equal(disabled.data.entries.find(x=>x.id===brief)?.version,'1.1.0');
  assert.equal(disabled.data.entries.find(x=>x.id===check)?.state,'enabled');
  assert.equal((await request(endpoint,{kind:'reenable',extensionId:brief,expectedRevision:revisionBeforeDisable})).status,409);
  assert.equal((await cmd({kind:'run',extensionId:brief})).status,403);
  assert.equal((await cmd({kind:'resume',extensionId:brief})).status,403);
  assert.deepEqual((await view()).nativeConversation!.projection.release,versionBeforeDisable);
  await app.close();
  app=await startStage02Preview(options);
  request=await login();
  assert.equal((await stage()).entries.find(x=>x.id===brief)?.state,'disabled');
  assert.deepEqual((await view()).messages,old.messages);
  const disabledChat=await view();
  const disabledProjection=disabledChat.nativeConversation!.projection;
  assert.equal((await request('/api/workspace',{action:'native-conversation',actionId:'tori.conversation.send',
    text:'Run Daily Brief while disabled',sessionId:disabledChat.sessionId,requestId:crypto.randomUUID(),
    projectionRevision:disabledProjection.revision,release:disabledProjection.release})).status,200);
  for(let i=0;i<130;i++){
    await delay(30);
    const state=await view();
    if(state.run?.phase==='completed'){old=state;break;}
  }
  assert.match(old.messages.at(-1)?.text??'',/generated Tori preview response/);
  assert.equal((await stage()).activity.filter(x=>x.title==='Daily Brief').length,3,'disabled chat cannot dispatch the tool');
  fixed=new Date('2026-12-11T00:32:02.000Z');
  await app.tick();
  assert.equal((await stage()).activity.filter(x=>x.title==='Daily Brief').length,3,'disabled clock cannot dispatch');
  assert.equal((await cmd({kind:'reenable',extensionId:brief})).data.entries.find(x=>x.id===brief)?.state,'paused');
  assert.equal((await cmd({kind:'resume',extensionId:brief})).status,200);
  await app.tick();
  assert.equal((await stage()).activity.filter(x=>x.title==='Daily Brief').length,3,'reenable must not catch up a disabled occurrence');
  fixed=new Date('2026-12-12T00:30:02.000Z');
  await app.tick();
  assert.equal((await stage()).activity.filter(x=>x.title==='Daily Brief').length,3,'old schedule does not dispatch after upgrade');
  fixed=new Date('2026-12-12T00:32:02.000Z');
  await app.tick();await app.tick();
  assert.equal((await stage()).activity.filter(x=>x.title==='Daily Brief').length,4,'new native 08:32 occurrence runs once');
  const remove=await cmd({kind:'prepare',extensionId:brief,action:'remove'});
  fixed=new Date('2026-12-12T00:32:03.000Z');
  assert.equal(remove.status,200,JSON.stringify(remove.data));
  const confirm=await cmd({kind:'approve',candidateId:remove.data.candidate!.id});
  assert.equal(confirm.status,200,JSON.stringify(confirm.data));
  assert.equal(confirm.data.entries.find(x=>x.id===check)?.state,'enabled');
  assert.equal((await cmd({kind:'run',extensionId:brief})).status,403);
  assert.deepEqual((await view()).messages,old.messages);
});
