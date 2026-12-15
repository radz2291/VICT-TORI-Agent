import assert from 'node:assert/strict';
import {mkdirSync,mkdtempSync,readFileSync,writeFileSync} from 'node:fs';
import {rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import test from 'node:test';
import type {Stage02View} from '../../src/browser/stage02-port.ts';
import type {WorkspaceView} from '../../src/browser/port.ts';
import {extensionSurfaceEndpoint,type ExtensionActivation,type ExtensionUiDocument} from '../../src/extensions/ui-contract.ts';
import {startStage02Preview} from '../../src/host/stage02-preview.ts';
import {uiProofDocumentId,uiProofExtension,uiProofSurfaceId} from '../fixtures/ui-extension/adapter.ts';

test('a second installed UI package uses the same selection, visibility and stale-action lifecycle',async()=>{
  const directory=mkdtempSync(join(tmpdir(),'tori-stage03-second-ui-'));
  const assetsDir=join(directory,'assets');
  mkdirSync(assetsDir);writeFileSync(join(assetsDir,'index.html'),'<title>Generated Tori</title>');
  const options={directory,assetsDir,vaultKey:new Uint8Array(32).fill(17),workspaceExtensions:[uiProofExtension]};
  const extensionId='tori.ui-proof';
  const settings='/api/environment/extensions';
  const pathFor=(activation:ExtensionActivation)=>extensionSurfaceEndpoint({id:uiProofSurfaceId,activation});
  const unselected=pathFor({extensionId,releaseVersion:'unselected',selectionOccurrence:1,epoch:0});
  let app=await startStage02Preview(options);
  try{
    const authenticate=async()=>{
      const result=await fetch(app.server.bootstrapUrl,{redirect:'manual'});
      assert.equal(result.status,303);
      return result.headers.getSetCookie()[0]!.split(';')[0]!;
    };
    let cookie=await authenticate();
    const request=async<T>(path:string,body?:object)=>{
      const origin=app.server.origin;
      const result=await fetch(origin+path,{headers:{cookie,origin,'content-type':'application/json'},
        ...(body?{method:'POST',body:JSON.stringify(body)}:{})});
      return {status:result.status,data:await result.json() as T};
    };
    const readSettings=async()=>{
      const state=await request<Stage02View>(settings);assert.equal(state.status,200);return state.data;
    };
    const command=async(command:object)=>request<Stage02View>(settings,{...command,expectedRevision:(await readSettings()).revision});
    const view=async()=>{
      const state=await request<WorkspaceView>('/api/workspace');assert.equal(state.status,200);return state.data;
    };
    const assertExposed=async(expected:boolean)=>{
      const state=await view();
      assert.equal(state.extensionSurfaces?.some(surface=>surface.id===uiProofSurfaceId)??false,expected);
      assert.ok(state.nativeConversation,'normal chat remains available');
    };
    const getDocument=(endpoint:string)=>request<{activation:ExtensionActivation;document:ExtensionUiDocument}>(endpoint);
    const exposedPath=async()=>{
      const surface=(await view()).extensionSurfaces?.find(item=>item.id===uiProofSurfaceId);
      assert.ok(surface);return extensionSurfaceEndpoint(surface);
    };

    await assertExposed(false);
    assert.equal((await getDocument(unselected)).status,404,'registration alone is not installation');
    const proposed=await command({kind:'prepare',action:'enable',extensionId});
    assert.equal(proposed.status,200);assert.ok(proposed.data.candidate?.id);
    assert.equal((await command({kind:'approve',candidateId:proposed.data.candidate.id})).status,200);

    await assertExposed(true);
    const endpoint=await exposedPath();
    const before=await getDocument(endpoint);
    assert.equal(before.status,200);
    assert.equal(before.data.activation.extensionId,extensionId);
    assert.equal(before.data.document.plan.documentId,uiProofDocumentId);
    assert.deepEqual(before.data.document.plan.diagnostics,[]);
    assert.equal((await fetch(app.server.origin+endpoint)).status,401);
    assert.equal((await request(endpoint,{activation:before.data.activation,command:{}})).status,405,
      'current activation enters the fixture, which is read-only');

    assert.equal((await command({kind:'disable',extensionId})).status,200);
    await assertExposed(false);
    assert.equal((await getDocument(endpoint)).status,404);
    assert.equal((await request(endpoint,{activation:before.data.activation,command:{}})).status,404);

    await app.close();
    app=await startStage02Preview(options);
    cookie=await authenticate();
    await assertExposed(false);
    assert.equal((await getDocument(endpoint)).status,404,'disabled state survives host reopen');

    assert.equal((await command({kind:'reenable',extensionId})).status,200);
    await assertExposed(true);
    const resumedEndpoint=await exposedPath();
    const after=await getDocument(resumedEndpoint);
    assert.equal(after.status,200);
    assert.notEqual(after.data.activation.epoch,before.data.activation.epoch);
    assert.equal((await getDocument(endpoint)).status,409,'old deep-link HTTP endpoint stays stale');
    assert.equal((await request(resumedEndpoint,{activation:before.data.activation,command:{}})).status,409,
      'the prior enablement remains stale even after re-enable');
    assert.equal((await request(resumedEndpoint,{activation:after.data.activation,command:{}})).status,405);
  }finally{
    await app.close();
    await rm(directory,{recursive:true,force:true,maxRetries:8,retryDelay:75});
  }
});

test('generic host refuses a surface that does not match its package declaration',async()=>{
  const directory=mkdtempSync(join(tmpdir(),'tori-stage03-second-ui-refusal-'));
  const assetsDir=join(directory,'assets');
  mkdirSync(assetsDir);writeFileSync(join(assetsDir,'index.html'),'<title>Generated Tori</title>');
  try{
    await assert.rejects(startStage02Preview({
      directory,assetsDir,vaultKey:new Uint8Array(32).fill(18),
      workspaceExtensions:[{...uiProofExtension,async open(host){
        const opened=await uiProofExtension.open(host);
        return {...opened,surfaces:opened.surfaces.map(surface=>({...surface,id:'tori.ui-proof.undeclared'}))};
      }}],
    }),/TORI_EXTENSION_UI_REGISTRATION_MISMATCH/);
  }finally{
    await rm(directory,{recursive:true,force:true,maxRetries:8,retryDelay:75});
  }
});

test('the historical VICT RC fixture keeps failing closed when offered to the R0 host',async()=>{
  const directory=mkdtempSync(join(tmpdir(),'tori-stage03-historical-kit-'));
  const assetsDir=join(directory,'assets'),oldRoot=join(directory,'historic-package');
  mkdirSync(assetsDir);mkdirSync(join(oldRoot,'declarations'),{recursive:true});
  writeFileSync(join(assetsDir,'index.html'),'<title>Fictional R0 compatibility proof</title>');
  const manifest=readFileSync(join(uiProofExtension.directory,'extension.yaml'),'utf8');
  const qualifiedPin=manifest.match(/0\.4\.0-r0\.alpha\.[a-f0-9]{8}/gu);
  assert.equal(qualifiedPin?.length,2);
  assert.equal(qualifiedPin?.[0],qualifiedPin?.[1]);
  writeFileSync(join(oldRoot,'extension.yaml'),manifest.replaceAll(qualifiedPin![0]!,'0.4.0-rc.1'));
  writeFileSync(join(oldRoot,'declarations','panel.yaml'),readFileSync(join(uiProofExtension.directory,'declarations','panel.yaml')));
  const app=await startStage02Preview({directory,assetsDir,vaultKey:new Uint8Array(32).fill(19),
    workspaceExtensions:[{...uiProofExtension,directory:oldRoot}]});
  try{
    const origin=app.server.origin;
    const bootstrap=await fetch(app.server.bootstrapUrl,{redirect:'manual'});
    assert.equal(bootstrap.status,303);
    const cookie=bootstrap.headers.getSetCookie()[0]!.split(';')[0]!;
    const settings='/api/environment/extensions',extensionId='tori.ui-proof';
    async function request(path:string,body?:object){
      return fetch(origin+path,{headers:{origin,cookie,'content-type':'application/json'},
        ...(body?{method:'POST',body:JSON.stringify(body)}:{})});
    }
    const before=await (await request(settings)).json() as Stage02View;
    const proposedResponse=await request(settings,{kind:'prepare',action:'enable',extensionId,expectedRevision:before.revision});
    assert.equal(proposedResponse.status,503);
    const after=await (await request(settings)).json() as Stage02View;
    assert.equal(after.candidate,undefined);
    assert.notEqual(after.entries.find(entry=>entry.id===extensionId)?.state,'enabled');
    const view=await (await request('/api/workspace')).json() as WorkspaceView;
    assert.equal(view.extensionSurfaces?.some(surface=>surface.id===uiProofSurfaceId)??false,false);
    assert.ok(view.nativeConversation);
  }finally{
    await app.close();
    await rm(directory,{recursive:true,force:true,maxRetries:8,retryDelay:75});
  }
});