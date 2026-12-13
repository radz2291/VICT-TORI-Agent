import {execFileSync} from 'node:child_process';
import {randomBytes} from 'node:crypto';
import {existsSync,mkdtempSync,writeFileSync} from 'node:fs';
import {rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {setTimeout as sleep} from 'node:timers/promises';
import {openBuilder} from '../extensions/builder/adapter.ts';
import {sceneReviewExtension} from '../extensions/scene-review/server/extension.ts';
import {startStage02Preview} from '../src/host/stage02-preview.ts';
import {stage03DevelopmentGlm} from '../src/host/stage03-development-provider.ts';
import {openDetachedForm} from '../src/stage04/builder/detached.ts';
import {createInteractivePreviews} from '../src/stage04/builder/interactive.ts';
import {readStagedCandidate} from '../src/stage04/builder/staging.mjs';
import {readWindowsWorkerPolicy} from '../src/stage04/worker/windows-helper/policy.mjs';

const [workerDirectory,readyPath,...extra]=process.argv.slice(2);
if(process.platform!=='win32'||!workerDirectory||!readyPath||extra.length)
  throw Error('Pass the prepared native Windows worker directory and a fresh private ready-file path.');
const ready=resolve(readyPath),stop=ready+'.stop';
if(existsSync(ready)||existsSync(stop))throw Error('Choose a fresh ready-file path.');
const workerPolicy=readWindowsWorkerPolicy(workerDirectory);
const packageSetDigest=JSON.parse(execFileSync(process.execPath,[
  'scripts/verify-stage02-package-pins.mjs','vendor/stage02/manifest.json','package-lock.json',
],{encoding:'utf8'})).packageSetDigest;
const directory=mkdtempSync(join(tmpdir(),'tori-integrated-review-'));
const vaultKey=randomBytes(32);
let app:Awaited<ReturnType<typeof startStage02Preview>>|undefined;
let closing=false;
const assetsDir=resolve('var/browser-build');
const trials=createInteractivePreviews({
  validityMs:15*60*1000,
  async open(candidate,scope,signal){
    const packet=readStagedCandidate(directory,candidate,scope,()=>closing?'stale':'allow');
    if(!packet)throw Error('BUILDER_PREVIEW_STALE');
    return openDetachedForm(packet,{assetsDir,workerPolicy,historyPageSize:10},signal);
  },
});
const end=()=>{closing=true;};
process.once('SIGINT',end);
process.once('SIGTERM',end);
try{
  app=await startStage02Preview({directory,assetsDir,vaultKey,isolatedDevelopmentGlm:true,
    selectBundledReviewExtensions:true,ownerBuilderPreparation:true,workspaceExtensions:[
      sceneReviewExtension({questionLifetimeMs:30*60*1000,chatRoutes:[stage03DevelopmentGlm]}),
      openBuilder({workerPolicy,packageSetDigest,authorPolicy:{wallMs:10000,messageBytes:524288},previewForm:trials.handle,
        allowedRoute:route=>route.routeId===stage03DevelopmentGlm.routeId&&route.providerId===stage03DevelopmentGlm.providerId&&
          route.modelId===stage03DevelopmentGlm.modelId}),
    ]});
  writeFileSync(ready,JSON.stringify({bootstrap:app.server.bootstrapUrl,verificationBootstrap:app.server.issueBootstrapUrl(),origin:app.server.origin,pid:process.pid}),{flag:'wx',mode:0o600});
  while(!closing&&!existsSync(stop))await sleep(250);
}finally{
  closing=true;
  vaultKey.fill(0);
  try{await trials.close();await app?.close();}
  finally{
    await rm(directory,{recursive:true,force:true,maxRetries:8,retryDelay:75});
    await rm(ready,{force:true});
    await rm(stop,{force:true});
  }
}
