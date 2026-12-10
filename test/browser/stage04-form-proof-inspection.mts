import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync} from 'node:fs';
import {rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import test from 'node:test';
import {readAppInspectorBriefing,readAppInspectorTrace} from '@victframework/application';
import {startStage02Preview} from '../../src/host/stage02-preview.ts';
import {actionId,extensionId,formExtension,surfaceId} from '../fixtures/stage04-form-proof/adapter.ts';
import type {Stage02View} from '../../src/browser/stage02-port.ts';

test('installed briefing and native map correlate the exact form package and graph',async(t)=>{
  const directory=mkdtempSync(join(tmpdir(),'tori-stage04-form-inspection-'));
  const assetsDir=join(directory,'assets');mkdirSync(assetsDir);
  writeFileSync(join(assetsDir,'index.html'),'<title>Synthetic form proof</title>');
  t.after(()=>rm(directory,{recursive:true,force:true,maxRetries:8,retryDelay:75}));
  const app=await startStage02Preview({directory,assetsDir,vaultKey:new Uint8Array(32).fill(9),workspaceExtensions:[formExtension]});
  try{
    const auth=await fetch(app.server.bootstrapUrl,{redirect:'manual'});
    assert.equal(auth.status,303);
    const cookie=auth.headers.getSetCookie()[0]!.split(';')[0];
    const origin=app.server.origin;
    async function settings(body?:object):Promise<Stage02View>{
      const r=await fetch(origin+'/api/environment/extensions',{headers:{origin,cookie,'content-type':'application/json'},
        ...(body?{method:'POST',body:JSON.stringify(body)}:{})});
      assert.equal(r.status,200);
      return r.json();
    }
    const before=await settings();
    const prepared=await settings({kind:'prepare',action:'enable',extensionId,expectedRevision:before.revision});
    assert.ok(prepared.candidate);
    await settings({kind:'approve',candidateId:prepared.candidate.id,expectedRevision:prepared.revision});
    const model=await app.inspect();
    assert.ok(model);
    assert.equal(model.layers.source.state,'matched');
    assert.equal(model.layers.assembly.state,'matched');
    const access={state:'allowed',model} as const;
    const briefing=readAppInspectorBriefing(access);
    assert.equal(briefing.state,'available');
    assert.equal(briefing.source.releaseVersion,prepared.candidate.releaseVersion);
    const route=model.entities.find(row=>row.localId===surfaceId);
    const action=model.entities.find(row=>row.localId===actionId);
    const workflow=model.entities.find(row=>row.localId==='tori.form-proof.workflow');
    assert.ok(route&&action&&workflow);
    const trace=readAppInspectorTrace(access,action.key,{direction:'downstream'});
    assert.equal(trace.state,'available');
    assert.equal(trace.details.find(row=>row.key===action.key)?.source.state,'matched');
    assert.ok(model.relations.some(row=>row.from===action.key&&row.to===workflow.key));
  }finally{await app.close();}
});
