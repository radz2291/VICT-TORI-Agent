import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {mkdir,mkdtemp,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import test from 'node:test';
import {startStage02Preview} from '../../src/host/stage02-preview.ts';

test('Scene Review preview refuses documents and intent before a VICT release is selected',async()=>{
  const root=await mkdtemp(join(tmpdir(),'tori-stage03-unselected-proof-'));
  const directory=join(root,'state'),assetsDir=join(root,'assets');
  const key=randomBytes(32);
  let preview:Awaited<ReturnType<typeof startStage02Preview>>|undefined;
  try{
    await Promise.all([mkdir(directory,{mode:0o700}),mkdir(assetsDir)]);
    await writeFile(join(assetsDir,'index.html'),'<!doctype html><html lang="en"><title>Local test</title>');
    preview=await startStage02Preview({directory,assetsDir,vaultKey:key,
      sceneReview:{questionLifetimeMs:30_000}});
    const origin=new URL(preview.server.bootstrapUrl).origin;
    const handshake=await fetch(preview.server.bootstrapUrl,{redirect:'manual'});
    assert.equal(handshake.status,303);
    const cookie=handshake.headers.get('set-cookie')?.split(';')[0];
    assert.ok(cookie);
    const get=await fetch(origin+'/api/scene-review',{headers:{cookie}});
    assert.equal(get.status,503);
    assert.deepEqual(await get.json(),{error:'UNAVAILABLE'});
    const post=await fetch(origin+'/api/scene-review',{method:'POST',headers:{cookie,origin,'content-type':'application/json'},
      body:JSON.stringify({release:{applicationVersion:'unsigned',selectionOccurrence:'unsigned',uiSourceDigest:'unsigned'},
        intent:{actionId:'tori.scene-review.start',input:{requestId:'fictional.request',sessionId:'fictional.session',note:'Fictional note.'}}})});
    assert.equal(post.status,503);
    assert.deepEqual(await post.json(),{ok:false,code:'UNAVAILABLE'});
    assert.equal((await preview.environment.read()).entries.every(item=>item.state==='available'),true);
  }finally{
    try{await preview?.close();}finally{key.fill(0);await rm(root,{recursive:true,force:true,maxRetries:8,retryDelay:75});}
  }
});
