import {rm} from 'node:fs/promises';
import {createDisposableBranchTreeReviewDirectory,startDisposableBranchTreeReview,GENERATED_GUARDED_PROVIDER_ROUTE} from './dedicated-branch-tree-launcher.ts';
import {openStage02Coordinator,generatedStage02ModelAdapter} from './stage02-preview.ts';

/** Generated, sealed process qualification only. Never read a live provider or owner workspace. */
export function startGeneratedGuardedStage02(input:{directory:string;assetsDir:string;now?:()=>Date;beforeToolContinuation?:(signal:AbortSignal|undefined)=>Promise<void>}){
  return startDisposableBranchTreeReview(input.directory,input.assetsDir,{
    mode:'synthetic',
    generatedStage02:{
      adapter:generatedStage02ModelAdapter('generated-offline-guarded-review',GENERATED_GUARDED_PROVIDER_ROUTE,input.beforeToolContinuation),
      async open({prior,vaultKey,freeze}){
        const core=await openStage02Coordinator({...input,vaultKey,guarded:{
          freeze,routeId:GENERATED_GUARDED_PROVIDER_ROUTE,
          async prepare(extensions){
            const scratch=createDisposableBranchTreeReviewDirectory();
            try{
              const baseline=await startDisposableBranchTreeReview(scratch,input.assetsDir);
              await baseline.close();
              // Exact guarded source/deletion binding, but no selected release and
              // no effects. Candidate is captured before native authorization.
              let captured=false;
              const copy={...extensions,capturePrepared:async(candidate:Parameters<NonNullable<typeof extensions.capturePrepared>>[0])=>{
                await extensions.capturePrepared?.(candidate);
                captured=true;
              }};
              try{
                const unexpected=await startDisposableBranchTreeReview(scratch,input.assetsDir,{mode:'synthetic',stage02:{extensions:copy}});
                await unexpected.close();
                throw new Error('TORI_GUARDED_CANDIDATE_UNEXPECTEDLY_MOUNTED');
              }catch(error){if(!captured||(error as Error).message!=='TORI_DEDICATED_DELETE_UNAVAILABLE')throw error;}
            }finally{await rm(scratch,{recursive:true,force:true,maxRetries:8,retryDelay:75});}
          },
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
