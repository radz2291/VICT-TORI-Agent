import assert from 'node:assert/strict';
import {rm} from 'node:fs/promises';
import {mkdtempSync} from 'node:fs';
import {randomBytes} from 'node:crypto';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import test from 'node:test';
import {createSqliteAgentControlStores} from '@victframework/store-sqlite';
import {startStage02Preview} from '../../src/host/stage02-preview.ts';
import {loadExtensionPackage} from '../../src/extensions/index.ts';
import {extensionSurfaceEndpoint} from '../../src/extensions/ui-contract.ts';
import {stage04OwnerReviewEndpoint} from '../../src/stage04/operator/owner-port.ts';
import {type Stage04SelectedMaterial} from '../../src/stage04/operator/coordinator.ts';
import {type Stage02View,stage02Endpoint} from '../../src/browser/stage02-port.ts';
import {type WorkspaceView} from '../../src/browser/port.ts';
import {actionId,extensionId,formExtension,surfaceId} from '../fixtures/stage04-form-proof/adapter.ts';

const appId='tori.stage01-native-conversation';
test('actual Tori selected mount: stage, owner approve, form write, disable/reopen, separately approve rollback',async()=>{
  const directory=mkdtempSync(join(tmpdir(),'tori-stage04-mounted-')),vaultKey=randomBytes(32);
  const definition=loadExtensionPackage(formExtension.directory);
  const materials=new Map<string,Stage04SelectedMaterial>();
  let restored=false;
  const options={directory,assetsDir:directory,vaultKey,stage04Activation:{
    occupantKey:'fictional-stage04-workspace',approvalValidityMs:120_000,
    readMaterial:async(ref:{candidateId:string})=>materials.get(ref.candidateId),
    readEvidence:async()=>'sha256:'+'e'.repeat(64),
    readAuthority:async()=>({policyRevision:'fictional-1',approvedGrants:[...definition.manifest.grants]}),
    restoreDefinitions:async()=>restored?[formExtension]:[],
  }};
  let app:Awaited<ReturnType<typeof startStage02Preview>>|undefined;
  const actual=()=>app!;
  const latest=async()=>{
    const native=createSqliteAgentControlStores({path:join(directory,'extension-releases.sqlite')});
    try{return [...await native.control.listReleaseSelections(appId)].sort((a,b)=>b.selectionRevision-a.selectionRevision);}
    finally{native.close();}
  };
  try{
    app=await startStage02Preview({...options,bootstrapGeneratedExtensions:['tori.scheduled-job-check']});
    let cookie='';
    const auth=async()=>{
      const boot=await fetch(actual().server.bootstrapUrl,{redirect:'manual'});
      assert.equal(boot.status,303);
      cookie=boot.headers.get('set-cookie')!.split(';')[0]!;
    };
    await auth();
    const request=(path:string,body?:unknown)=>fetch(actual().server.origin+path,{
      headers:{Cookie:cookie,...(body===undefined?{}:{Origin:actual().server.origin,'Content-Type':'application/json'})},
      ...(body===undefined?{}:{method:'POST',body:JSON.stringify(body)}),
    });
    const state=()=>request(stage02Endpoint).then(r=>r.json()) as Promise<Stage02View>;
    const command=async(kind:string,fields:Record<string,unknown>={})=>request(stage02Endpoint,{
      kind,expectedRevision:(await state()).revision,...fields,
    });
    const workspace=()=>request('/api/workspace').then(r=>r.json()) as Promise<WorkspaceView>;
    const currentSurface=async()=> (await workspace()).extensionSurfaces?.find(x=>x.id===surfaceId);
    const row=async()=> (await state()).entries.find(x=>x.id===extensionId);
    const count=()=>{
      const db=new DatabaseSync(join(directory,'native-form-proof.sqlite'),{readOnly:true});
      try{return db.prepare('SELECT COUNT(*) n FROM practice').get()?.n;}finally{db.close();}
    };
    const base=(await latest())[0]!;
    assert.equal(base.selectionRevision,1);
    const add={candidateId:'operator-form-candidate',revision:'1',kind:'install'} as const;
    materials.set(add.candidateId,{snapshot:{...add,base:{release:base.releaseVersion,occurrence:base.selectionRevision},
      extensionId,grants:[...definition.manifest.grants],config:{},dataTransition:{kind:'additive'},
      treeDigest:definition.digest},definition:formExtension,packageDigest:definition.digest});
    const staged=await actual().stage04!.propose(add);
    assert.equal((await latest()).length,1);
    assert.equal(await currentSurface(),undefined);
    assert.equal(await row(),undefined);
    assert.equal((await command('prepare',{action:'enable',extensionId})).status,400);
    assert.deepEqual(await (await request(stage04OwnerReviewEndpoint)).json(),{review:staged});
    const decision={id:staged.id,hash:staged.hash};
    const selected=await request(stage04OwnerReviewEndpoint,decision);
    assert.equal(selected.status,200,JSON.stringify(await selected.clone().json()));
    const receipt=await selected.json() as {status:string;release:string;occurrence:number;opId:string};
    assert.equal(receipt.status,'ready');assert.equal(receipt.occurrence,2);
    assert.equal((await latest())[0]?.operationId,receipt.opId);
    assert.equal((await row())?.state,'enabled');
    const control=await currentSurface();assert.ok(control);
    const endpoint=extensionSurfaceEndpoint(control);
    const displayed=await request(endpoint);assert.equal(displayed.status,200);
    const action={activation:control.activation,command:{actionId,requestId:'fictional-entry',input:{day:'2026-12-10',note:'Soft light in a fictional scene.'}}};
    const saved=await request(endpoint,action);assert.equal(saved.status,200);
    assert.equal(count(),1);
    assert.equal((await command('disable',{extensionId})).status,200);
    assert.equal(await currentSurface(),undefined);
    assert.equal((await request(endpoint,action)).status,404);
    restored=true;
    await actual().close();app=undefined;
    await assert.rejects(startStage02Preview({directory,assetsDir:directory,vaultKey}),/STAGE04_ACTIVATION_BOOTSTRAP_REQUIRED/);
    app=await startStage02Preview(options);await auth();
    assert.equal((await row())?.state,'disabled');
    assert.equal(await currentSurface(),undefined);
    assert.equal((await command('reenable',{extensionId})).status,200);
    const enabled=await currentSurface();assert.ok(enabled);
    assert.notEqual(enabled.activation.epoch,control.activation.epoch);
    assert.equal((await request(extensionSurfaceEndpoint(enabled),action)).status,409);
    assert.equal(count(),1);
    const rollback={candidateId:'operator-form-rollback',revision:'1',kind:'rollback'} as const;
    materials.set(rollback.candidateId,{snapshot:{...rollback,base:{release:receipt.release,occurrence:receipt.occurrence},
      dataTransition:{kind:'preserve'},config:{},grants:[]},targetRelease:base.releaseVersion});
    const back=await actual().stage04!.propose(rollback);
    assert.equal((await latest()).length,2);
    assert.equal((await request(stage04OwnerReviewEndpoint,{id:back.id,hash:back.hash})).status,200);
    assert.equal((await latest()).length,3);
    assert.equal((await latest())[0]?.reason,'rollback');
    assert.equal((await latest())[0]?.releaseVersion,base.releaseVersion);
    assert.equal(await currentSurface(),undefined);
    assert.equal((await row())?.state,undefined);
    assert.equal((await request(stage04OwnerReviewEndpoint,decision)).status,200);
    assert.equal((await latest()).length,3);assert.equal(count(),1);
  }finally{await app?.close();vaultKey.fill(0);await rm(directory,{recursive:true,force:true,maxRetries:8,retryDelay:75});}
});
