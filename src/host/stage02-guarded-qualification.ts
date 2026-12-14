import {prepareGuardedBranchTreeComposition,startDisposableBranchTreeReview,GENERATED_GUARDED_PROVIDER_ROUTE} from './dedicated-branch-tree-launcher.ts';
import {openStage02Coordinator,generatedStage02ModelAdapter} from './stage02-preview.ts';

/** Generated, sealed process qualification only. Never read a live provider or owner workspace. */
export function startGeneratedGuardedStage02(input:{directory:string;assetsDir:string;now?:()=>Date;beforeToolContinuation?:(signal:AbortSignal|undefined)=>Promise<void>}){
  return startDisposableBranchTreeReview(input.directory,input.assetsDir,{
    mode:'synthetic',
    generatedStage02:{
      adapter:generatedStage02ModelAdapter('generated-offline-guarded-review',GENERATED_GUARDED_PROVIDER_ROUTE,input.beforeToolContinuation),
      async open({prior,vaultKey,permit,freeze}){
        const core=await openStage02Coordinator({...input,vaultKey,guarded:{
          permit,freeze,routeId:GENERATED_GUARDED_PROVIDER_ROUTE,
          prepare:extensions=>prepareGuardedBranchTreeComposition(input.assetsDir,extensions),
        }});
        try{
          const boot=await core.guardedBoot(prior);
          return {port:core.stage02,attach:core.attachGuardedRuntime,close:core.close,
            ...(boot?{stage02:{extensions:boot.extensions,...(prior&&prior!==boot.selection.releaseVersion?{
              transition:{fromRelease:prior,toRelease:boot.selection.releaseVersion,selectionRevision:boot.selection.occurrence},
            }:{})}}:{})};
        }catch(error){await core.close();throw error;}
      },
    },
  });
}
