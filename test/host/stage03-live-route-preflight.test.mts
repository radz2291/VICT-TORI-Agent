import assert from 'node:assert/strict';
import {mkdirSync,mkdtempSync,writeFileSync} from 'node:fs';
import {rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import test from 'node:test';
import type {WorkspaceView} from '../../src/browser/port.ts';
import {stage03DevelopmentGlm} from '../../src/host/stage03-development-provider.ts';
import {startStage02Preview} from '../../src/host/stage02-preview.ts';
import {sceneReviewExtension,sceneReviewExtensionId} from '../../extensions/scene-review/server/extension.ts';
import type {Stage02View} from '../../src/browser/stage02-port.ts';

test('isolated live preflight exposes only the pinned provider, without a key or model request',async()=>{
  const directory=mkdtempSync(join(tmpdir(),'tori-stage03-live-preflight-'));
  const assetsDir=join(directory,'assets');
  mkdirSync(assetsDir);writeFileSync(join(assetsDir,'index.html'),'<title>Isolated preview</title>');
  const options={directory,assetsDir,vaultKey:new Uint8Array(32).fill(19),workspaceExtensions:[sceneReviewExtension({questionLifetimeMs:60000,chatRoutes:[stage03DevelopmentGlm]})],
    isolatedDevelopmentGlm:true as const};
  let app:Awaited<ReturnType<typeof startStage02Preview>>|undefined;
  try{
    await assert.rejects(startStage02Preview({...options,generatedExtensionModel:{text:'not live'}}),
      /TORI_LIVE_ISOLATED_EXTENSION_REVIEW_REQUIRED/);
    app=await startStage02Preview(options);
    const first=await fetch(app.server.bootstrapUrl,{redirect:'manual'});
    assert.equal(first.status,303);
    const cookie=first.headers.getSetCookie()[0]!.split(';')[0]!;
    const read=async<T>(path:string)=>{
      const response=await fetch(app!.server.origin+path,{headers:{cookie}});
      assert.equal(response.status,200);return await response.json() as T;
    };
    const workspace=await read<WorkspaceView>('/api/workspace');
    assert.equal(workspace.qualificationMode,'development-glm');
    const provider=await read<{routes:readonly {id:string;models:readonly {id:string}[]}[];connections:readonly unknown[]}>(
      '/api/environment/connections');
    assert.deepEqual(provider.routes.map(route=>[route.id,route.models.map(model=>model.id)]),
      [[stage03DevelopmentGlm.routeId,[stage03DevelopmentGlm.modelId]]]);
    assert.deepEqual(provider.connections,[]);
    assert.equal(workspace.extensionSurfaces?.length??0,0);
    const endpoint='/api/environment/extensions';
    const state=await read<Stage02View>(endpoint);
    const send=async(payload:object)=>{
      const origin=app!.server.origin;
      const res=await fetch(origin+endpoint,{method:'POST',headers:{cookie,origin,'content-type':'application/json'},
        body:JSON.stringify(payload)});
      assert.equal(res.status,200);
      return res.json() as Promise<Stage02View>;
    };
    const proposed=await send({kind:'prepare',action:'enable',extensionId:sceneReviewExtensionId,expectedRevision:state.revision});
    assert.ok(proposed.candidate?.id);
    await send({kind:'approve',candidateId:proposed.candidate.id,expectedRevision:proposed.revision});
    const active=await read<WorkspaceView>('/api/workspace');
    assert.ok(active.extensionSurfaces?.some(item=>item.activation.extensionId===sceneReviewExtensionId));
    assert.deepEqual((await read<typeof provider>('/api/environment/connections')).connections,[]);
  }finally{
    await app?.close();
    await rm(directory,{recursive:true,force:true,maxRetries:8,retryDelay:75});
  }
});
