import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {mkdir,mkdtemp,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {setTimeout as sleep} from 'node:timers/promises';
import test from 'node:test';
import {startStage03SceneReviewPreview as startStage02Preview} from '../../extensions/scene-review/server/preview.ts';
import {extensionSurfaceEndpoint} from '../../src/extensions/ui-contract.ts';

test('exact mounted Scene Review aborts the admitted provider stream then publishes one scoped revision and observed commit',async()=>{
  const root=await mkdtemp(join(tmpdir(),'tori-stage03-draft-stop-proof-'));
  const directory=join(root,'state'),assetsDir=join(root,'assets');
  const key=randomBytes(32);
  let preview:Awaited<ReturnType<typeof startStage02Preview>>|undefined;
  let started=0,aborted=0;
  let releaseFixture:()=>void=()=>{};
  try{
    await Promise.all([mkdir(directory,{mode:0o700}),mkdir(assetsDir)]);
    await writeFile(join(assetsDir,'index.html'),'<!doctype html><html lang="en"><title>Local test</title>');
    preview=await startStage02Preview({directory,assetsDir,vaultKey:key,
      questionLifetimeMs:30_000,selectGenerated:true,
        async beforeDraftStream(signal){
          if(++started!==1&&started!==3)return;
          assert.ok(signal,'Native provider must receive an AbortSignal');
          await new Promise<void>((resolve,reject)=>{
            releaseFixture=resolve;
            signal.addEventListener('abort',()=>{aborted++;reject(signal.reason);},{once:true});
          });
        },
      });
    const origin=new URL(preview.server.bootstrapUrl).origin;
    const bootstrap=await fetch(preview.server.bootstrapUrl,{redirect:'manual'});
    const cookie=bootstrap.headers.get('set-cookie')?.split(';')[0];
    assert.equal(bootstrap.status,303);assert.ok(cookie);
    const ws=await (await fetch(origin+'/api/workspace',{headers:{cookie}})).json();
    assert.equal(ws.extensionSurfaces?.length,1,JSON.stringify(ws.extensionSurfaces));
    let surface=ws.extensionSurfaces[0];
    let base=extensionSurfaceEndpoint(surface);
    const get=(path=base)=>fetch(origin+path,{headers:{cookie}});
    const read=async()=>{
      const response=await get();
      assert.equal(response.status,200,await response.clone().text());
      return await response.json();
    };
    const post=async(path:string,body:unknown)=>await fetch(origin+path,{method:'POST',headers:{origin,cookie,'content-type':'application/json'},
      body:JSON.stringify(body)});
    const send=(release:unknown,actionId:string,input:object)=>post(base,{activation:surface.activation,command:{release,intent:{actionId,input}}});
    const good=async(response:Response)=>{assert.equal(response.status,200,await response.clone().text());return await response.json();};
    async function until(predicate:(p:any)=>boolean){
      for(let attempt=0;attempt<120;attempt++){
        const current=await read();
        if(predicate(current.projection))return current;
        await sleep(50);
      }
      throw new Error('Expected selected Scene Review state was not observed');
    }
    const initial=await read();
    const {release}=initial;
    const {sessionId}=initial.projection;
    await good(await send(release,'tori.scene-review.start',{sessionId,requestId:'scene.start',note:'A fictional lantern scene.'}));
    const pending=(await read()).projection;
    assert.equal(pending.submittedNote,'A fictional lantern scene.');
    const originRunId=pending.run.id;
    await good(await send(release,'tori.scene-review.answer',{sessionId,requestId:'scene.answer',questionId:pending.question.id,
      questionRevision:pending.question.revision,optionId:'keep'}));
    await good(await send(release,'tori.scene-review.draft.start',{sessionId,requestId:'draft.hold',originRunId}));
    const running=(await until(p=>p.draft?.canStop===true&&started===1)).projection.draft;
    assert.equal((await send(release,'tori.scene-review.draft.stop',{sessionId,requestId:'draft.wrong',originRunId,turnId:'wrong-turn'})).status,404);
    assert.equal(aborted,0);
    await good(await send(release,'tori.scene-review.draft.stop',{sessionId,requestId:'draft.stop',originRunId,turnId:running.turnId}));
    const stopped=(await until(p=>p.draft?.status==='cancelled')).projection;
    assert.equal(aborted,1);assert.equal(stopped.artifact,undefined);
    assert.equal(stopped.draft.turnId,running.turnId);
    await good(await send(release,'tori.scene-review.draft.start',{sessionId,requestId:'draft.finish',originRunId}));
    const ready=await until(p=>p.draft?.status==='completed'&&p.artifact);
    const artifactId=ready.projection.artifact.id;
    assert.notEqual(ready.projection.draft.turnId,running.turnId);
    const artifactRelease=ready.artifactDocument.release;
    assert.notEqual(artifactRelease.uiSourceDigest,release.uiSourceDigest);
    const artifactPath=base+'/artifact?artifactId='+encodeURIComponent(artifactId);
    const first=(await good(await get(artifactPath))).artifact;
    assert.equal(first.headRevision,1);
    assert.match(first.content,/No edit has been made/);
    const observe={sessionId,requestId:'artifact.observe',artifactId,enabled:true};
    assert.equal((await send(release,'tori.scene-review.artifact.observe',observe)).status,409);
    const observation=await good(await send(artifactRelease,'tori.scene-review.artifact.observe',observe));
    assert.equal(observation.enabled,true);
    const changesPath=base+'/artifact/changes?artifactId='+encodeURIComponent(artifactId)+'&cursor='+observation.cursor;
    assert.equal((await good(await get(changesPath))).event,undefined);
    const save={sessionId,requestId:'artifact.save.a',artifactId,baseRevision:1,content:'Revised brief from one authorized editor.'};
    const race=await Promise.all([
      send(artifactRelease,'tori.scene-review.artifact.save',save),
      send(artifactRelease,'tori.scene-review.artifact.save',{...save,requestId:'artifact.save.b',content:'Other authorized edit.'}),
    ]);
    assert.deepEqual(race.map(x=>x.status).sort(),[200,409]);
    const event=(await good(await get(changesPath))).event;
    assert.equal(event.artifactId,artifactId);assert.equal(event.revision,2);
    assert.equal((await good(await get(artifactPath))).artifact.headRevision,2);
    const older=(await good(await get(artifactPath+'&revision=1'))).artifact;
    assert.equal(older.content,first.content);assert.equal(older.sha256,first.sha256);
    await good(await send(artifactRelease,'tori.scene-review.artifact.observe',{...observe,requestId:'artifact.pause',enabled:false}));
    const paused=await get(changesPath);
    assert.equal(paused.status,404);
    assert.deepEqual(await paused.json(),{ok:false,code:'ARTIFACT_DENIED'});
    assert.equal((await get(base+'/artifact?artifactId=unavailable')).status,404);
    const conversation=(await good(await get('/api/workspace')));
    assert.deepEqual(conversation.extensionReferences,[{surfaceId:surface.id,artifactId,label:'Open revision brief'}]);
    assert.equal((await post('/api/workspace',{action:'create-conversation'})).status,200);
    const other=await good(await get('/api/workspace'));
    assert.notEqual(other.sessionId,sessionId);
    assert.deepEqual(other.extensionReferences,[]);
    assert.equal((await get(artifactPath)).status,404);
    assert.equal((await get(changesPath)).status,404);
    const next=await read();
    const otherSession=next.projection.sessionId;
    assert.equal(next.projection.submittedNote,undefined,'The previous chat’s submitted note is not projected into another session');
    await good(await send(next.release,'tori.scene-review.start',{sessionId:otherSession,requestId:'disabling.scene',note:'Another fictional pier.'}));
    const waiting=(await read()).projection;
    await good(await send(next.release,'tori.scene-review.answer',{sessionId:otherSession,requestId:'disabling.answer',
      questionId:waiting.question.id,questionRevision:waiting.question.revision,optionId:'keep'}));
    await good(await send(next.release,'tori.scene-review.draft.start',{sessionId:otherSession,requestId:'disabling.draft',originRunId:waiting.run.id}));
    await until(p=>p.draft?.canStop===true&&started===3);
    const settings='/api/environment/extensions', beforeDisable=await good(await get(settings));
    const extensionId=surface.activation.extensionId, staleRoute=base;
    const off=await good(await post(settings,{kind:'disable',extensionId,expectedRevision:beforeDisable.revision}));
    assert.equal((await get(staleRoute)).status,404);
    assert.equal(aborted,2,'Revocation reached the actual third provider stream exactly once');
    assert.deepEqual((await good(await get('/api/workspace'))).extensionSurfaces,[]);
    await good(await post(settings,{kind:'reenable',extensionId,expectedRevision:off.revision}));
    assert.equal((await get(staleRoute)).status,409);
    const after=await good(await get('/api/workspace'));
    surface=after.extensionSurfaces[0];
    base=extensionSurfaceEndpoint(surface);
    const restored=(await read()).projection;
    assert.equal(restored.artifact,undefined);
    assert.equal(restored.draft.status,'ready');
    assert.equal(restored.sessionId,otherSession);
    assert.equal(started,3,'Re-enabling does not start a provider turn');

  }finally{
    releaseFixture();
    try{await preview?.close();}finally{key.fill(0);await rm(root,{recursive:true,force:true,maxRetries:8,retryDelay:75});}
  }
});
