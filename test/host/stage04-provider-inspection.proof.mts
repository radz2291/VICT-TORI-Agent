import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {realpathSync} from 'node:fs';
import {rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {basename,dirname,resolve} from 'node:path';
import {readAppInspectorBriefing,readAppInspectorTrace} from '@victframework/application';
import {createWindowsToriReview} from '../../scripts/review-stage04-windows.mts';
import {
  createDisposableBranchTreeReviewDirectory,startDisposableBranchTreeReview,
} from '../../src/host/dedicated-branch-tree-launcher.ts';
import {startStage02Preview} from '../../src/host/stage02-preview.ts';
import {readWindowsWorkerPolicy} from '../../src/stage04/worker/windows-helper/policy.mjs';

const [assets,worker,...extra]=process.argv.slice(2);
assert.ok(process.platform==='win32'&&assets&&worker&&!extra.length,
  'Pass the built browser assets and prepared Windows worker directories.');
const assetsDir=resolve(assets);
const packageSetDigest=JSON.parse(execFileSync(process.execPath,[
  'scripts/verify-stage02-package-pins.mjs','vendor/stage02/manifest.json','package-lock.json',
],{encoding:'utf8'})).packageSetDigest;
const stageAppId='tori.stage01-native-conversation';
const builderAction='tori.builder.prepare';
const builderEffect=builderAction+'.effect';
type Review=Awaited<ReturnType<typeof startDisposableBranchTreeReview>>;

async function clean(directory:string){
  const exact=realpathSync(directory);
  assert.equal(dirname(exact),realpathSync(tmpdir()));
  assert.match(basename(exact),/^tori-guarded-tree-[a-f0-9]{24}$/u);
  await rm(exact,{recursive:true,force:true,maxRetries:8,retryDelay:75});
}

async function inspect(review:Review){
  const {runtime}=review.host;
  const settings=await runtime.providerConnections!.view();
  assert.equal(settings.connections.length,0);
  const snapshot=await runtime.inspectNative?.();
  assert.equal(snapshot?.state,'available');
  assert.equal(snapshot.selection.appId,stageAppId);
  assert.equal(snapshot.deleteOwnerCommand?.releaseVersion,snapshot.selection.releaseVersion);
  assert.deepEqual(snapshot.limits,{browserUi:'not-observed',executedTurns:'not-inspected'});
  return {selection:snapshot.selection,coverage:snapshot.coverage,limits:snapshot.limits,
    archiveDelete:snapshot.deleteOwnerCommand?.actionId};
}

const fetchLoopback=fetch;
let blockedRequests=0;
globalThis.fetch=async(input,init)=>{
  const url=new URL(input instanceof Request?input.url:input);
  if(url.protocol!=='http:'||url.hostname!=='127.0.0.1'||!url.port||url.username||url.password){
    blockedRequests++;
    throw Error('This fixture uses read-only local inspection only.');
  }
  return fetchLoopback(input,{...init,redirect:'error'});
};

async function inspectMapEndpoint(server:Review['host']['server']){
  const raw=await fetch(server.origin+'/__governed/description');
  const bootstrap=await fetchLoopback(server.bootstrapUrl,{redirect:'manual'});
  assert.equal(bootstrap.status,303);
  const cookie=bootstrap.headers.get('set-cookie')?.split(';',1)[0];
  assert.ok(cookie,'Expected a disposable loopback session.');
  const native=await fetch(server.origin+'/api/inspection/native',{headers:{cookie}});
  const map=await fetch(server.origin+'/__governed/description',{headers:{cookie}});
  return {withoutSession:raw.status,withSession:map.status,nativeStatus:native.status};
}

const baselineDirectory=createDisposableBranchTreeReviewDirectory('owner-local');
let baseline:Review|undefined;
let baselineProof;
try{
  baseline=await startDisposableBranchTreeReview(baselineDirectory,assetsDir,{mode:'owner-local'});
  assert.equal(baseline.host.runtime.extensionNative,undefined);
  baselineProof={...await inspect(baseline),viewer:await inspectMapEndpoint(baseline.host.server)};
  assert.deepEqual(baselineProof.viewer,{withoutSession:401,withSession:404,nativeStatus:200});
}finally{
  try{await baseline?.close();}finally{await clean(baselineDirectory);}
}

let app:Awaited<ReturnType<typeof startStage02Preview>>|undefined;
let closing=false;
const setup=createWindowsToriReview({mode:'owner',assetsDir,workerPolicy:readWindowsWorkerPolicy(worker),
  packageSetDigest,isClosing:()=>closing,readOperator:()=>app?.stage04});
const {directory,workspaceExtensions}=setup;
let candidate:Review|undefined;
try{
  candidate=await startDisposableBranchTreeReview(directory,assetsDir,{mode:'owner-local',
    async openCumulative(archive){
      app=await startStage02Preview({directory,assetsDir,vaultKey:archive.vaultKey,
        integratedOwnerCatalog:true,integratedArchive:archive,stage04Activation:setup.activation,
        ownerBuilderPreparation:true,workspaceExtensions,selectBundledReviewExtensions:true});
      return app;
    },
  });
  const core=await inspect(candidate);
  assert.equal(core.archiveDelete,baselineProof.archiveDelete);
  const mounted=candidate.host.runtime.extensionNative;
  assert.ok(mounted);
  const selection=mounted.selection;
  assert.equal((await app!.environment.read()).entries.find(entry=>entry.id==='tori.builder')?.state,'enabled');
  const model=await mounted.inspect();
  assert.ok(model,'Expected a safe projection of the selected extension release.');
  assert.equal(model.layers.source.state,'matched');
  assert.equal(model.layers.installed.state,'current');
  assert.equal(model.layers.installed.releaseVersion,selection.releaseVersion);
  assert.equal(model.layers.installed.generation,selection.generation);
  assert.equal(model.layers.installed.structureDigest,core.selection.structureDigest);
  assert.equal(model.structureDigest,core.selection.structureDigest);
  const access={state:'allowed' as const,model};
  const briefing=readAppInspectorBriefing(access);
  assert.equal(briefing.state,'available');
  assert.equal(briefing.source.freshness,'current');
  assert.equal(briefing.source.releaseVersion,selection.releaseVersion);
  assert.equal(briefing.source.generation,selection.generation);
  assert.equal(core.selection.releaseVersion,selection.releaseVersion);
  assert.equal(briefing.source.structureDigest,core.selection.structureDigest);
  assert.equal(briefing.authority.grants,'not-inferred');
  assert.equal(briefing.authority.dispatch,false);
  assert.equal(briefing.authority.receipts,false);
  const action=model.entities.find(item=>item.kind==='action'&&item.localId===builderAction);
  assert.ok(action,'Selected native application must declare the Builder action.');
  const effect=model.entities.find(item=>item.kind==='capability'&&item.localId===builderEffect);
  assert.ok(effect,'Expected the effect to be present in the source-derived map.');
  assert.ok(model.relations.some(edge=>edge.kind==='invokes'&&edge.from===action.key&&edge.to===effect.key));
  assert.ok(core.coverage.find(area=>area.area==='actions').count>
    baselineProof.coverage.find(area=>area.area==='actions').count);
  const trace=readAppInspectorTrace(access,action.key,{direction:'downstream'});
  assert.equal(trace.state,'available');
  const capabilityKeys=trace.nodes.filter(node=>node.kind==='capability'&&node.localId===builderEffect).map(node=>node.key);
  assert.ok(trace.edges.some(edge=>edge.kind==='invokes'&&edge.from===action.key&&capabilityKeys.includes(edge.to)),
    'The declared Builder action must invoke its scoped capability.');
  const viewer=await inspectMapEndpoint(candidate.host.server);
  assert.deepEqual(viewer,{withoutSession:401,withSession:404,nativeStatus:404});
  const after=await inspect(candidate);
  assert.deepEqual(after.selection,core.selection);
  assert.deepEqual(candidate.host.runtime.extensionNative?.selection,selection);
  assert.equal(blockedRequests,0);
  console.log(JSON.stringify({packageSetDigest,baseline:baselineProof,
    candidate:{...core,selectionOccurrence:selection.selectionRevision,viewer,
      appMap:{source:model.layers.source.state,installed:model.layers.installed.state,
        nodes:model.entities.length,relations:model.relations.length},
      coverage:briefing.domains.map(({area,coverage,count})=>({area,coverage,count})),
      builder:{action:action.localId,actionSource:action.source.state,capability:builderEffect,
        traceNodes:trace.nodes.map(({key,kind,localId})=>({key,kind,localId})),
        traceEdges:trace.edges.map(({kind,from,to})=>({kind,from,to}))}},
  }));
}finally{
  closing=true;
  try{await candidate?.close();}finally{
    try{await setup.close();}finally{
      globalThis.fetch=fetchLoopback;
      await clean(directory);
    }
  }
}
