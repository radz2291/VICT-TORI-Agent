import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdir,mkdtemp,realpath,readdir,writeFile} from 'node:fs/promises';
import {randomBytes} from 'node:crypto';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {readOwnerLocalSettings,startStandardLocalHost} from '../../src/host/standard-local-host.ts';
import {createDedicatedDeletionWorkspace} from '../../src/host/dedicated-deletion-startup.ts';
import {listMastraRouterProviders} from '@victframework/mastra';
import {archivedDeleteEndpoint} from '../../src/browser/archived-delete-port.ts';

test('ordinary loopback profile has one stock conversation/extension host and no fixture provider authority',async(t)=>{
  const directFetch=globalThis.fetch;
  let outbound=0;
  t.mock.method(globalThis,'fetch',async (input:RequestInfo|URL,init?:RequestInit)=>{
    const url=new URL(input instanceof Request?input.url:String(input));
    if(url.protocol!=='http:'||url.hostname!=='127.0.0.1'){
      outbound++;throw Error('No outbound requests in local provider setup proof');
    }
    return directFetch(input,init);
  });
  const scratch=await mkdtemp(join(await realpath(tmpdir()),'tori-r04-local-proof-'));
  const workspaceDirectory=join(scratch,'workspace'),assetsDirectory=join(scratch,'assets');
  await mkdir(workspaceDirectory,{mode:0o700});await mkdir(assetsDirectory);
  const vaultKeyFile=join(scratch,'owner-fixture.key'),settingsFile=join(scratch,'owner-settings.json');
  await writeFile(vaultKeyFile,randomBytes(32),{mode:0o600,flag:'wx'});
  await writeFile(join(assetsDirectory,'index.html'),'<html><body>Fictional host fixture</body></html>');
  await writeFile(settingsFile,JSON.stringify({workspaceDirectory,vaultKeyFile,assetsDirectory}),{mode:0o600,flag:'wx'});
  const settings=readOwnerLocalSettings(settingsFile);
  let at=new Date('2090-03-05T00:34:56.000Z');
  const start=()=>startStandardLocalHost({settings,now:()=>at});
  const mounted=[];
  const route='/api/environment/extensions';
  async function local(host:Awaited<ReturnType<typeof start>>){
    const origin=host.server.origin;
    assert.match(origin,/^http:\/\/127\.0\.0\.1:[0-9]+$/);
    assert.equal((await fetch(origin+'/api/workspace')).status,401);
    const boot=await fetch(host.server.bootstrapUrl,{redirect:'manual'});
    assert.equal(boot.status,303);
    const cookie=boot.headers.get('set-cookie')?.split(';')[0];assert(cookie);
    assert.equal((await fetch(host.server.bootstrapUrl,{redirect:'manual'})).status,401);
    const get=(path:string)=>fetch(origin+path,{headers:{cookie}});
    const post=(path:string,body:unknown,requestOrigin=origin)=>fetch(origin+path,{method:'POST',
      headers:{cookie,origin:requestOrigin,'content-type':'application/json'},body:JSON.stringify(body)});
    const view=await get('/api/workspace').then(r=>r.json());
    assert.equal(view.stage02,true);assert.equal('qualificationMode' in view,false);
    const connections=await get('/api/environment/connections').then(r=>r.json());
    assert.deepEqual(connections.connections,[]);
    assert.equal(connections.canSignIn,true);
    assert.equal(connections.routes.length,listMastraRouterProviders().length+2);
    assert.equal(connections.routes.filter((route:{authorization?:string})=>route.authorization==='sign-in').length,1);
    assert(connections.routes.some((route:{id:string})=>route.id==='mastra-api:zai-coding-plan'));
    assert(!JSON.stringify(connections).includes('stage02-generated-preview'));
    assert(!JSON.stringify(connections).includes('generated-stage02-only'));
    assert.equal((await get(archivedDeleteEndpoint)).status,404);
    return {get,post};
  }
  async function response(r:Response){
    const body=await r.json();assert.equal(r.status,200,JSON.stringify(body));return body;
  }
  const boot=await start();
  try{
    await assert.rejects(start(),/TORI_WORKSPACE_IN_USE/);
    const first=await local(boot);
    const inspectionEndpoint='/api/inspection/native';
    assert.equal((await fetch(boot.server.origin+inspectionEndpoint)).status,401);
    assert.equal((await first.post(inspectionEndpoint,{},'https://wrong.invalid')).status,403);
    assert.equal((await first.post(inspectionEndpoint,{})).status,405);
    const inspectionResponse=await first.get(inspectionEndpoint);
    assert.equal(inspectionResponse.headers.get('cache-control'),'no-store');
    const preInspector=await response(inspectionResponse);
    assert.equal(preInspector.state,'available');
    assert.equal(preInspector.limits.executedTurns,'not-inspected');
    assert.equal(preInspector.deleteOwnerCommand,undefined);
    for(const denied of [workspaceDirectory,vaultKeyFile,'Fictional host fixture','stage02-generated-preview','tori.builder']){
      assert(!JSON.stringify(preInspector).includes(denied));
    }
    const endpoint='/api/environment/connections/sign-in';
    assert.equal((await fetch(boot.server.origin+endpoint,{method:'POST'})).status,401);
    assert.equal((await first.post(endpoint,{},'https://wrong.invalid')).status,403);
    const {authorizationUrl}=await response(await first.post(endpoint,{}));
    const authorization=new URL(authorizationUrl);
    assert.equal(authorization.origin,'https://auth.openai.com');
    assert.equal(authorization.pathname,'/api/accounts/authorize');
    assert.equal(authorization.searchParams.get('redirect_uri'),boot.server.origin+'/auth/callback');
    const stateToken=authorization.searchParams.get('state');assert(stateToken);
    const wrong=await fetch(boot.server.origin+'/auth/callback?state=not-this-session&code=fictional',{redirect:'manual'});
    assert.equal(wrong.headers.get('location'),'/auth/provider-result/not-connected');
    let state=await response(await first.get(route));
    assert(state.entries.some((row:{id:string;state:string})=>row.id==='tori.scene-review'&&row.state==='available'));
    for(const id of ['tori.scene-review','tori.scheduled-job-check']){
      const command={kind:'prepare',action:'enable',extensionId:id,expectedRevision:state.revision};
      assert.equal((await first.post(route,command,'https://wrong.invalid')).status,403);
      state=await response(await first.post(route,command));
      assert.equal(state.candidate?.extensionId,id);
      assert.notEqual(state.entries.find((row:{id:string})=>row.id===id)?.state,'enabled');
      const approval={kind:'approve',candidateId:state.candidate.id,expectedRevision:state.revision};
      state=await response(await first.post(route,approval));
      assert.equal(state.entries.find((row:{id:string})=>row.id===id)?.state,'enabled');
      mounted.push(id);
    }
    const postInspector=await response(await first.get(inspectionEndpoint));
    assert.notEqual(postInspector.selection.releaseVersion,preInspector.selection.releaseVersion);
    assert.equal(postInspector.deleteOwnerCommand,undefined);
    // The same browser session cannot complete stale consent into the new
    // native provider port after the coordinator mounted another release.
    const stale=await fetch(boot.server.origin+'/auth/callback?'+new URLSearchParams({state:stateToken,code:'fictional'}),
      {redirect:'manual'});
    assert.equal(stale.headers.get('location'),'/auth/provider-result/not-connected');
    assert.equal(outbound,0);
    at=new Date('2090-03-05T00:35:01.000Z');
    await boot.tick();await boot.tick();
    state=await response(await first.get(route));
    assert.equal(state.activity.filter((row:{title:string;status:string})=>row.title==='Scheduled Job Check'&&row.status==='completed').length,1);
  }finally{await boot.close();}
  const reopened=await start();
  try{
    const second=await local(reopened);
    await reopened.tick();
    const state=await response(await second.get(route));
    for(const id of mounted)assert.equal(state.entries.find((row:{id:string})=>row.id===id)?.state,'enabled');
    assert.equal(state.activity.filter((row:{title:string;status:string})=>row.title==='Scheduled Job Check'&&row.status==='completed').length,1);
  }finally{await reopened.close();}
  assert.equal(outbound,0);
});

test('a separately sealed archive namespace cannot be opened by the ordinary host',async()=>{
  const scratch=await mkdtemp(join(await realpath(tmpdir()),'tori-r04-sealed-proof-'));
  const workspaceDirectory=createDedicatedDeletionWorkspace(join(scratch,'dedicated'),'branch-tree-review');
  const assetsDirectory=join(scratch,'assets'),vaultKeyFile=join(scratch,'owner-fixture.key');
  await mkdir(assetsDirectory);
  await writeFile(vaultKeyFile,randomBytes(32),{mode:0o600,flag:'wx'});
  await assert.rejects(startStandardLocalHost({settings:{workspaceDirectory,assetsDirectory,vaultKeyFile}}),
    /TORI_DEDICATED_DELETE_UNAVAILABLE/);
  assert.deepEqual(await readdir(workspaceDirectory),['tori-dedicated-delete-mode']);
});
