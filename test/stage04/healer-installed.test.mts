import assert from 'node:assert/strict';
import {createHash,randomUUID} from 'node:crypto';
import {mkdtempSync,mkdirSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import test from 'node:test';
import type {NativeActionReceipt} from '@victframework/application';
import {createSqliteStores,createSqliteAgentControlStores} from '@victframework/store-sqlite';
import {startStage02Preview} from '../../src/host/stage02-preview.ts';
import {type WorkspaceExtensionSurface,type TrustedWorkspaceExtension,extensionSurfaceEndpoint} from '../../src/extensions/ui-contract.ts';
import {createInstalledHealer} from '../../src/stage04/healer/installed-recovery.ts';
import {formExtension,extensionId,actionId,surfaceId} from '../fixtures/stage04-form-proof/adapter.ts';

test('native Healer diagnoses an actual selected extension failure and never selects or replays a repair',async()=>{
  const directory=mkdtempSync(join(tmpdir(),'tori-s4-healer-installed-'));
  const assetsDir=join(directory,'assets');mkdirSync(assetsDir);
  writeFileSync(join(assetsDir,'index.html'),'<title>Fictional local workspace</title>');
  const dependency=join(directory,'fixture-required-dependency');
  writeFileSync(dependency,'available');
  const receipts=new Map<string,NativeActionReceipt>();
  const fixture:TrustedWorkspaceExtension={
    ...formExtension,
    implementationDigest:'sha256:'+createHash('sha256').update(formExtension.implementationDigest)
      .update(readFileSync(new URL(import.meta.url))).digest('hex'),
    async open(host){
      const form=await formExtension.open(host);
      return {...form,capabilities:form.capabilities!.map(cap=>({...cap,async invoke(fields,context){
        // Actual selected runtime reaches this registered dependency before any persistence.
        if(readFileSync(dependency,'utf8')!=='available')throw Error('Dependency not ready');
        return await cap.invoke(fields,context);
      }})),
      surfaces:form.surfaces.map(surface=>!surface.nativeForm?surface:{...surface,nativeForm:{async submit(request){
        const result=await surface.nativeForm!.submit(request);
        if(result.receipt?.runId)receipts.set(result.receipt.runId,result.receipt);
        return result;
      }}})};
    },
  };
  const launch=()=>startStage02Preview({directory,assetsDir,vaultKey:new Uint8Array(32).fill(19),workspaceExtensions:[fixture]});
  let app=await launch();
  let cookie:string;
  const rows=()=>{
    const db=new DatabaseSync(join(directory,'native-form-proof.sqlite'),{readOnly:true});
    try{return db.prepare('SELECT day,note,run FROM practice ORDER BY day').all();}finally{db.close();}
  };
  async function auth(){
    const response=await fetch(app.server.bootstrapUrl,{redirect:'manual'});
    assert.equal(response.status,303);
    cookie=response.headers.getSetCookie()[0]!.split(';')[0]!;
  }
  async function json(path:string,body?:object,status=200){
    const origin=app.server.origin;
    const response=await fetch(origin+path,{headers:{cookie,origin,'content-type':'application/json'},
      ...(body?{method:'POST',body:JSON.stringify(body)}:{})});
    const result=await response.json();
    assert.equal(response.status,status,JSON.stringify(result));
    return result;
  }
  const settings='/api/environment/extensions';
  const settingsCommand=async(input:object)=>json(settings,{...input,expectedRevision:(await json(settings)).revision});
  const pick=async()=>((await json('/api/workspace')).extensionSurfaces as WorkspaceExtensionSurface[])
    .find(surface=>surface.id===surfaceId)!;
  const submit=(surface:WorkspaceExtensionSurface,day:string,note:string,status=200)=>json(extensionSurfaceEndpoint(surface),{
    activation:surface.activation,command:{actionId,requestId:randomUUID(),input:{day,note}},
  },status);
  const durable=createSqliteAgentControlStores({path:join(directory,'extension-releases.sqlite')});
  const executionStores=new Map<string,ReturnType<typeof createSqliteStores>>();
  try{
    await auth();
    const prepared=await settingsCommand({kind:'prepare',action:'enable',extensionId});
    await settingsCommand({kind:'approve',candidateId:prepared.candidate.id});
    const surface=await pick();
    assert.ok(surface);
    const model=await app.inspect();
    assert.ok(model);
    const subjectKey=model.entities.find(entity=>entity.kind==='action'&&entity.localId===actionId)?.key;
    assert.ok(subjectKey);
    await submit(surface,'2026-12-01','Existing fictional record');
    const prior=rows();assert.equal(prior.length,1);

    rmSync(dependency);
    await submit(surface,'2026-12-02','Fails without dependency',409);
    assert.deepEqual(rows(),prior);
    const failed=[...receipts.values()].find(r=>r.runStatus==='not-completed');
    assert.ok(failed?.runId);
    const runId=failed.runId;
    let scopeAuthorized=true;
    const healer=createInstalledHealer({
      async selected(){
        const installed=(await app.inspect())?.layers.installed;
        if(installed?.state!=='current')return;
        const r=(await durable.control.listReleaseSelections(model.appId)).at(-1);
        if(!r||r.releaseVersion!==installed.releaseVersion)return;
        return {applicationId:model.appId,releaseVersion:r.releaseVersion,occurrence:r.selectionRevision,generation:installed.generation};
      },
      inspect:app.inspect,
      async attempt(request){
        if(!scopeAuthorized||request.subjectKey!==subjectKey)return {state:'denied'};
        const receipt=receipts.get(request.attemptId);
        return receipt?{state:'observed',receipt:{...receipt,attemptId:request.attemptId,
          subjectKey,structureDigest:model.structureDigest}}:{state:'absent'};
      },
      async execution(selection){
        if(!scopeAuthorized)return;
        let runStore=executionStores.get(selection.releaseVersion);
        if(!runStore){
          runStore=createSqliteStores({path:join(directory,'runs-'+selection.releaseVersion+'.sqlite')});
          executionStores.set(selection.releaseVersion,runStore);
        }
        return runStore.execution;
      },
    });
    scopeAuthorized=false;
    assert.equal(await healer.diagnose({attemptId:runId,subjectKey}),undefined);
    scopeAuthorized=true;
    const failedDiagnosis=await healer.diagnose({attemptId:runId,subjectKey});
    assert.equal(failedDiagnosis?.evidenceCode,'VICT_RUNTIME_CAPABILITY_THREW');
    assert.equal(failedDiagnosis?.capabilityId,extensionId+'.effect');
    assert.equal(failedDiagnosis?.selection.releaseVersion,surface.activation.releaseVersion);
    assert.equal(failedDiagnosis?.selection.occurrence,surface.activation.selectionOccurrence);
    assert.equal(await healer.diagnose({attemptId:[...receipts.keys()][0]!,subjectKey}),undefined,'success is not a fault');
    assert.deepEqual(rows(),prior);
    console.log(JSON.stringify({runId,code:failedDiagnosis.evidenceCode,capability:failedDiagnosis.capabilityId,
      release:failedDiagnosis.selection.releaseVersion,occurrence:failedDiagnosis.selection.occurrence}));
    // Restore the *registered dependency* without selecting or replaying any release.
    writeFileSync(dependency,'available');
    await submit(surface,'2026-12-03','New deliberate invocation after restoration');
    assert.deepEqual(rows().slice(0,1),prior);
    assert.equal(rows().length,2);
    await app.close();app=await launch();await auth();
    assert.equal(rows().length,2);
    assert.deepEqual(rows().slice(0,1),prior);
    assert.equal(await healer.diagnose({attemptId:runId,subjectKey}),undefined,'receipt from prior generation is stale');
  }finally{
    await app.close();
    durable.close();
    await Promise.all([...executionStores.values()].map(s=>s.dispose()));
    rmSync(directory,{recursive:true,force:true,maxRetries:8,retryDelay:75});
  }
});
