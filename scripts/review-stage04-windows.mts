import {execFileSync} from 'node:child_process';
import {randomBytes} from 'node:crypto';
import {existsSync,writeFileSync} from 'node:fs';
import {rm} from 'node:fs/promises';
import {resolve} from 'node:path';
import {setTimeout as sleep} from 'node:timers/promises';
import {fileURLToPath} from 'node:url';
import {sceneReviewExtension} from '../extensions/scene-review/server/extension.ts';
import {startStage02Preview} from '../src/host/stage02-preview.ts';
import {startDisposableBranchTreeReview,type CumulativeBranchTreeHost} from '../src/host/dedicated-branch-tree-launcher.ts';
import {stage03DevelopmentGlm,stage04StandardZai} from '../src/host/stage03-development-provider.ts';
import {createIntegratedStage04Review} from '../src/stage04/builder/review.ts';
import {readWindowsWorkerPolicy} from '../src/stage04/worker/windows-helper/policy.mjs';

type ReviewMode='owner'|'coding-plan'|'standard-zai';
export function createWindowsToriReview(options:Readonly<{
  mode:ReviewMode;assetsDir:string;workerPolicy:ReturnType<typeof readWindowsWorkerPolicy>;packageSetDigest:string;
  isClosing:()=>boolean;readOperator:()=>Awaited<ReturnType<typeof startStage02Preview>>['stage04'];
}>){
  const ownerCatalog=options.mode==='owner';
  const toolRoutes=ownerCatalog?[stage03DevelopmentGlm,stage04StandardZai]:
    [options.mode==='standard-zai'?stage04StandardZai:stage03DevelopmentGlm];
  const review=createIntegratedStage04Review({
    assetsDir:options.assetsDir,workerPolicy:options.workerPolicy,packageSetDigest:options.packageSetDigest,
    historyPageSize:10,authorPolicy:{wallMs:10000,messageBytes:524288},
    interactivePreviewValidityMs:15*60*1000,reviewValidityMs:15*60*1000,
    isClosing:options.isClosing,readOperator:options.readOperator,
    ...(ownerCatalog?{capabilityQualifiedBuilder:true as const}:{}),
    // Scene Review and installed record writes retain their earlier exact scope.
    allowedRoute:route=>toolRoutes.some(allowed=>route.routeId===allowed.routeId&&route.providerId===allowed.providerId&&
      route.modelId===allowed.modelId),
  },ownerCatalog);
  return {...review,workspaceExtensions:[
    sceneReviewExtension({questionLifetimeMs:30*60*1000,chatRoutes:toolRoutes}),
    review.builder,
  ]};
}

export async function launchWindowsTori(workerDirectory:string|undefined,readyPath:string|undefined,
  mode:ReviewMode){
  if(process.platform!=='win32'||!workerDirectory||!readyPath)
    throw Error('Pass the prepared Windows worker directory and a fresh private ready-file path.');
  const ready=resolve(readyPath),stop=ready+'.stop',restart=ready+'.restart';
  if([ready,stop,restart].some(existsSync))throw Error('Choose a fresh ready-file path.');
  const workerPolicy=readWindowsWorkerPolicy(workerDirectory);
  const packageSetDigest=JSON.parse(execFileSync(process.execPath,[
    'scripts/verify-stage02-package-pins.mjs','vendor/stage02/manifest.json','package-lock.json',
  ],{encoding:'utf8'})).packageSetDigest;
  const ownerCatalog=mode==='owner';
  const vaultKey=randomBytes(32);
  let app:Pick<Awaited<ReturnType<typeof startStage02Preview>>,'server'|'stage04'>|undefined;
  let closeApp:(()=>Promise<void>)|undefined;
  let closing=false,restarting=false;
  const assetsDir=resolve('var/browser-build');
  const review=createWindowsToriReview({mode,assetsDir,workerPolicy,packageSetDigest,
    isClosing:()=>closing,readOperator:()=>app?.stage04});
  const {directory,workspaceExtensions}=review;
  const end=()=>{closing=true;};
  process.once('SIGINT',end);
  process.once('SIGTERM',end);
  try{
    let first=true;
    const open=(archive?:CumulativeBranchTreeHost)=>startStage02Preview({
      directory,assetsDir,vaultKey:archive?.vaultKey??vaultKey,
      ...(archive?{integratedOwnerCatalog:true as const,integratedArchive:archive}
        :{isolatedDevelopmentGlm:mode==='standard-zai'?'standard-zai' as const:true as const}),
      stage04Activation:review.activation,ownerBuilderPreparation:true,workspaceExtensions,
      ...(first?{selectBundledReviewExtensions:true as const}:{}),
    });
    while(!closing&&!existsSync(stop)){
      if(ownerCatalog){
        const launch=await startDisposableBranchTreeReview(directory,assetsDir,{mode:'owner-local',openCumulative:open});
        app=launch.host;closeApp=launch.close;
      }else{
        const launch=await open();
        app=launch;closeApp=launch.close;
      }
      first=false;
      restarting=false;
      writeFileSync(ready,JSON.stringify({bootstrap:app.server.bootstrapUrl,verificationBootstrap:app.server.issueBootstrapUrl(),origin:app.server.origin,pid:process.pid}),{flag:'wx',mode:0o600});
      while(!closing&&!existsSync(stop)&&!(ownerCatalog&&existsSync(restart)))await sleep(250);
      if(closing||existsSync(stop))break;
      restarting=true;
      await rm(ready,{force:true});
      await rm(restart,{force:true});
      await closeApp();
      closeApp=undefined;app=undefined;
    }
  }finally{
    closing=true;
    process.off('SIGINT',end);
    process.off('SIGTERM',end);
    vaultKey.fill(0);
    try{try{await review.close();}finally{await closeApp?.();}}
    finally{
      // A failed cold recovery may still own a durable deletion fence.
      if(!restarting)await rm(directory,{recursive:true,force:true,maxRetries:8,retryDelay:75});
      await rm(ready,{force:true});
      await rm(stop,{force:true});
      await rm(restart,{force:true});
    }
  }
}

if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const [workerDirectory,readyPath,providerFlag,...extra]=process.argv.slice(2);
  if(extra.length||(providerFlag!==undefined&&providerFlag!=='--standard-zai'))
    throw Error('Pass the prepared Windows worker directory, a fresh private ready-file path and optionally --standard-zai.');
  await launchWindowsTori(workerDirectory,readyPath,providerFlag==='--standard-zai'?'standard-zai':'coding-plan');
}
