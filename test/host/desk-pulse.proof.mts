import assert from 'node:assert/strict';
import {rm} from 'node:fs/promises';
import {mkdirSync,mkdtempSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import test from 'node:test';
import type {Stage02View} from '../../src/browser/stage02-port.ts';
import {startStage02Preview} from '../../src/host/stage02-preview.ts';

test('Desk Pulse selected inspection and Activity receipt',async t=>{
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
  const cmd=async(body:object)=>request<Stage02View&{error?:string}>(endpoint,{...body,expectedRevision:(await stage()).revision});
  const id='tori.desk-pulse';

  async function enable(extensionId:string){
    const prep=await cmd({kind:'prepare',extensionId,action:'enable'});
    assert.equal(prep.status,200,JSON.stringify(prep.data));
    assert.ok(prep.data.candidate?.releaseVersion&&prep.data.candidate.lockDigest.startsWith('sha256:'));
    assert.equal(prep.data.entries.find(x=>x.id===extensionId)?.state,'available');
    const result=await cmd({kind:'approve',candidateId:prep.data.candidate.id});
    assert.equal(result.status,200,JSON.stringify(result.data));
    assert.equal(result.data.entries.find(x=>x.id===extensionId)?.state,'enabled');
  }
  await enable(id);
  const mounted=await app.inspect();
  assert.equal(mounted?.layers.source.state,'matched');
  assert.equal(mounted?.layers.assembly.state,'matched');
  const topology=JSON.stringify(mounted);
  assert.ok(topology.includes(id+'.run')&&topology.includes(id+'.workflow')&&topology.includes(id+'.inspect'));
  assert.equal(mounted?.relations.filter(x=>x.kind==='triggers').length,0);
  const run=await cmd({kind:'run',extensionId:id});
  assert.equal(run.status,200);
  assert.equal(run.data.activity[0]?.status,'completed');
  assert.ok(run.data.activity[0]?.runId);
  console.log('PASS: selected source and assembly matched; action, workflow and capability visible; native run receipt in Activity');
});
