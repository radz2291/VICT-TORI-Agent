import assert from 'node:assert/strict';
import {mkdir,mkdtemp,readdir,symlink,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {randomBytes,randomUUID} from 'node:crypto';
import {createDisposableBranchTreeReviewDirectory,startDisposableBranchTreeReview} from '../../src/host/dedicated-branch-tree-launcher.ts';

import {createMastraApiCatalogAdapters} from '../../src/host/mastra-api-catalog.ts';
import {createCustomProviderAdapter} from '../../src/host/custom-provider.ts';

const assets=resolve(process.argv[2]!);
const unauthorized=await mkdtemp(join(tmpdir(),'tori-unsupported-owner-local-'));
await writeFile(join(unauthorized,'untouched.txt'),'sentinel',{flag:'wx'});
const malformed=join(tmpdir(),'tori-guarded-tree-'+randomBytes(12).toString('hex'));
await mkdir(malformed);
await writeFile(join(malformed,'dedicated-review-provider-mode'),'unknown');
await assert.rejects(startDisposableBranchTreeReview(unauthorized,assets,{mode:'owner-local'}));
assert.deepEqual(await readdir(unauthorized),['untouched.txt']);
await assert.rejects(startDisposableBranchTreeReview(malformed,assets,{mode:'owner-local'}));
assert.deepEqual(await readdir(malformed),['dedicated-review-provider-mode']);
const directory=createDisposableBranchTreeReviewDirectory('owner-local');
const before=await readdir(directory);
const alias=join(tmpdir(),'tori-guarded-tree-'+randomBytes(12).toString('hex'));
await symlink(directory,alias,process.platform==='win32'?'junction':'dir');
await assert.rejects(startDisposableBranchTreeReview(alias,assets,{mode:'owner-local'}));
assert.deepEqual(await readdir(directory),before);
let credentialRead=0;
await assert.rejects(startDisposableBranchTreeReview(directory,assets,{mode:'owner-local',
  async readDevelopmentCredential(){credentialRead++;return 'must-not-use';}}));
await assert.rejects(startDisposableBranchTreeReview(directory,assets,{mode:'synthetic'}));
assert.equal(credentialRead,0);
assert.deepEqual(await readdir(directory),before);
const actualFetch=globalThis.fetch;
const external=[];
globalThis.fetch=(input,init)=>{
  const url=new URL(typeof input==='string'?input:input instanceof URL?input.href:input.url);
  if(url.protocol!=='http:'||url.hostname!=='127.0.0.1'){
    external.push(url.origin);
    return Promise.reject(new Error('OUTBOUND_FORBIDDEN_BY_TEST'));
  }
  return actualFetch(input,init);
};
async function verify(start){
  const origin=new URL(start.host.server.bootstrapUrl).origin;
  const boot=await fetch(start.host.server.bootstrapUrl,{redirect:'manual'});
  assert.equal(boot.status,303);
  const cookie=boot.headers.getSetCookie()[0]?.split(';')[0];
  assert.ok(cookie);
  const headers={Cookie:cookie,Origin:origin,'Content-Type':'application/json'};
  const json=async(path,action)=>{
    const response=await fetch(origin+path,{headers,...(action?{method:'POST',body:JSON.stringify(action)}:{})});
    return {status:response.status,body:await response.json()};
  };
  const settings=await json('/api/environment/connections');
  assert.equal(settings.status,200);
  assert.equal(settings.body.canSignIn,true);
  assert.deepEqual(settings.body.connections,[]);
  assert.equal(settings.body.defaultSelection,undefined);
  assert.ok(settings.body.routes.some(route=>route.id==='chatgpt-plan'));
  assert.ok(settings.body.routes.some(route=>route.id==='mastra-api:zai-coding-plan'&&route.models.some(model=>model.id==='glm-5.3-flash')));
  assert.deepEqual(settings.body.routes.map(route=>route.id).sort(),
    [createCustomProviderAdapter().routeId,...createMastraApiCatalogAdapters().map(route=>route.routeId),'chatgpt-plan'].sort());
  assert.ok(!settings.body.routes.some(route=>['offline-tree-review','offline-fixture'].includes(route.id)));
  const initial=await json('/api/workspace');
  const v=initial.body, projection=v.nativeConversation.projection;
  assert.equal(initial.status,200); assert.equal(v.qualificationMode,undefined);
  assert.deepEqual(v.messages,[]); assert.equal(v.run,null);
  const send=await json('/api/workspace',{action:'native-conversation',actionId:'tori.conversation.send',
    sessionId:projection.sessionId,projectionRevision:projection.revision,release:projection.release,
    text:'AUTHORITY_TEST_MUST_NOT_REACH_PROVIDER',requestId:randomUUID()});
  assert.equal(send.status,409);
  assert.equal((await json('/api/workspace')).body.run,null);
  assert.deepEqual((await json('/api/workspace')).body.messages,[]);
  assert.deepEqual(external,[]);
  return {session:v.sessionId, release:projection.release.releaseVersion,
    routes:settings.body.routes.length};
}
let started;
try{
  started=await startDisposableBranchTreeReview(directory,assets,{mode:'owner-local'});
  const first=await verify(started);
  await started.close(); started=undefined;
  started=await startDisposableBranchTreeReview(directory,assets,{mode:'owner-local'});
  const reopened=await verify(started);
  assert.deepEqual(reopened,first);
  console.log('PASS fresh generated owner-local workspace, '+first.routes+' real Settings routes, no connections/default/fixture/egress, refusal before write, guarded reload with same release.');
}finally{
  if(started)await started.close();
  globalThis.fetch=actualFetch;
}
