import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {mkdir,mkdtemp,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import test from 'node:test';
import {startStage03SceneReviewPreview as startStage02Preview} from '../../extensions/scene-review/server/preview.ts';

test('Scene Review preview refuses documents and intent before a VICT release is selected',async()=>{
  const root=await mkdtemp(join(tmpdir(),'tori-stage03-unselected-proof-'));
  const directory=join(root,'state'),assetsDir=join(root,'assets');
  const key=randomBytes(32);
  let preview:Awaited<ReturnType<typeof startStage02Preview>>|undefined;
  try{
    await Promise.all([mkdir(directory,{mode:0o700}),mkdir(assetsDir)]);
    await writeFile(join(assetsDir,'index.html'),'<!doctype html><html lang="en"><title>Local test</title>');
    preview=await startStage02Preview({directory,assetsDir,vaultKey:key,
      questionLifetimeMs:30_000});
    const origin=new URL(preview.server.bootstrapUrl).origin;
    const handshake=await fetch(preview.server.bootstrapUrl,{redirect:'manual'});
    assert.equal(handshake.status,303);
    const cookie=handshake.headers.get('set-cookie')?.split(';')[0];
    assert.ok(cookie);
    const get=await fetch(origin+'/api/extensions/surfaces/tori.scene-review/tori.scene-review.workspace/1/1',{headers:{cookie}});
    assert.equal(get.status,404);
    assert.deepEqual(await get.json(),{ok:false,code:'EXTENSION_UNAVAILABLE'});
    const post=await fetch(origin+'/api/extensions/surfaces/tori.scene-review/tori.scene-review.workspace/1/1',{method:'POST',headers:{cookie,origin,'content-type':'application/json'},
      body:JSON.stringify({activation:{extensionId:'tori.scene-review',selectionOccurrence:1,epoch:1,releaseVersion:'unsigned'},command:{release:{applicationVersion:'unsigned',selectionOccurrence:'unsigned',uiSourceDigest:'unsigned'},
        intent:{actionId:'tori.scene-review.start',input:{requestId:'fictional.request',sessionId:'fictional.session',note:'Fictional note.'}}}})});
    assert.equal(post.status,404);
    assert.deepEqual(await post.json(),{ok:false,code:'EXTENSION_UNAVAILABLE'});
    assert.equal((await preview.environment.read()).entries.every(item=>item.state==='available'),true);
  }finally{
    try{await preview?.close();}finally{key.fill(0);await rm(root,{recursive:true,force:true,maxRetries:8,retryDelay:75});}
  }
});
