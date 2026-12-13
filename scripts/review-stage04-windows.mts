import {execFileSync} from 'node:child_process';
import {randomBytes} from 'node:crypto';
import {existsSync,writeFileSync} from 'node:fs';
import {rm} from 'node:fs/promises';
import {resolve} from 'node:path';
import {setTimeout as sleep} from 'node:timers/promises';
import {sceneReviewExtension} from '../extensions/scene-review/server/extension.ts';
import {startStage02Preview} from '../src/host/stage02-preview.ts';
import {stage03DevelopmentGlm,stage04StandardZai} from '../src/host/stage03-development-provider.ts';
import {createIntegratedStage04Review} from '../src/stage04/builder/review.ts';
import {readWindowsWorkerPolicy} from '../src/stage04/worker/windows-helper/policy.mjs';

const [workerDirectory,readyPath,providerFlag,...extra]=process.argv.slice(2);
if(process.platform!=='win32'||!workerDirectory||!readyPath||extra.length||
  (providerFlag!==undefined&&providerFlag!=='--standard-zai'))
  throw Error('Pass the prepared Windows worker directory, a fresh private ready-file path and optionally --standard-zai.');
const reviewRoute=providerFlag==='--standard-zai'?stage04StandardZai:stage03DevelopmentGlm;
const ready=resolve(readyPath),stop=ready+'.stop';
if(existsSync(ready)||existsSync(stop))throw Error('Choose a fresh ready-file path.');
const workerPolicy=readWindowsWorkerPolicy(workerDirectory);
const packageSetDigest=JSON.parse(execFileSync(process.execPath,[
  'scripts/verify-stage02-package-pins.mjs','vendor/stage02/manifest.json','package-lock.json',
],{encoding:'utf8'})).packageSetDigest;
const vaultKey=randomBytes(32);
let app:Awaited<ReturnType<typeof startStage02Preview>>|undefined;
let closing=false;
const assetsDir=resolve('var/browser-build');
const review=createIntegratedStage04Review({
  assetsDir,workerPolicy,historyPageSize:10,packageSetDigest,authorPolicy:{wallMs:10000,messageBytes:524288},
  interactivePreviewValidityMs:15*60*1000,reviewValidityMs:15*60*1000,
  isClosing:()=>closing,readOperator:()=>app?.stage04,
  allowedRoute:route=>route.routeId===reviewRoute.routeId&&route.providerId===reviewRoute.providerId&&
    route.modelId===reviewRoute.modelId,
});
const {directory}=review;
const end=()=>{closing=true;};
process.once('SIGINT',end);
process.once('SIGTERM',end);
try{
  app=await startStage02Preview({directory,assetsDir,vaultKey,isolatedDevelopmentGlm:providerFlag==='--standard-zai'?'standard-zai':true,
    stage04Activation:review.activation,selectBundledReviewExtensions:true,ownerBuilderPreparation:true,workspaceExtensions:[
      sceneReviewExtension({questionLifetimeMs:30*60*1000,chatRoutes:[reviewRoute]}),
      review.builder,
    ]});
  writeFileSync(ready,JSON.stringify({bootstrap:app.server.bootstrapUrl,verificationBootstrap:app.server.issueBootstrapUrl(),origin:app.server.origin,pid:process.pid}),{flag:'wx',mode:0o600});
  while(!closing&&!existsSync(stop))await sleep(250);
}finally{
  closing=true;
  vaultKey.fill(0);
  try{await review.close();await app?.close();}
  finally{
    await rm(directory,{recursive:true,force:true,maxRetries:8,retryDelay:75});
    await rm(ready,{force:true});
    await rm(stop,{force:true});
  }
}
