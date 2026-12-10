/** Isolated preview only; the normal owner application never imports this entry. */
import {startStage02Preview} from '../../../src/host/stage02-preview.ts';
import {generatedSceneReviewDraft,sceneReviewExtension,sceneReviewExtensionId} from './extension.ts';
export async function startStage03SceneReviewPreview(input:{
  directory:string;assetsDir:string;vaultKey:Uint8Array;port?:number;
  questionLifetimeMs?:number;selectGenerated?:boolean;
  chatCardFixture?:true;
  beforeOfferResult?:(signal:AbortSignal|undefined)=>Promise<void>;
  beforeDraftStream?:(signal:AbortSignal|undefined)=>Promise<void>;
}){
  const {directory,assetsDir,vaultKey,port}=input;
  return startStage02Preview({directory,assetsDir,vaultKey,port,
    workspaceExtensions:[sceneReviewExtension({questionLifetimeMs:input.questionLifetimeMs??30*60*1000,beforeOfferResult:input.beforeOfferResult})],
    ...(input.selectGenerated?{bootstrapGeneratedExtensions:[sceneReviewExtensionId]}:{}),
    ...(input.chatCardFixture?{generatedChatCard:{actionId:'tori.scene-review.card.offer'}}:{}),
    generatedExtensionModel:{text:generatedSceneReviewDraft,beforeStream:input.beforeDraftStream},
  });
}
