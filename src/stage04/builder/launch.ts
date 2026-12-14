import {randomBytes} from 'node:crypto';
import {mkdtempSync} from 'node:fs';
import {rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {isAbsolute,join} from 'node:path';
import {OFFLINE_MODEL_ID,OFFLINE_MODEL_PROVIDER} from '@victframework/mastra';
import {startStage02Preview} from '../../host/stage02-preview.ts';
import type {SyntheticChatWriteOperator} from '../../host/stage04-chat-write.ts';
import {actionId,extensionId} from '../../../extensions/builder/adapter.ts';
import {createStage04BuilderReview} from './review.ts';

type Preview=Awaited<ReturnType<typeof startStage02Preview>>;
type ReviewOptions=Parameters<typeof createStage04BuilderReview>[2];
type Options=Readonly<Omit<ReviewOptions,'fixtureRoute'|'recordWriteRoute'|'isClosing'|'readOperator'> & {
  offlineChat:Readonly<{prompt:string;args:Record<string,unknown>;reply?:string}>;
  syntheticChatWriteOperator?:SyntheticChatWriteOperator;
}>;

/** Historical deterministic replay. Never opens owner data or a live route. */
export async function startStage04BuilderWorkspace(options:Options){
  if(!isAbsolute(options.assetsDir))throw Error('BUILDER_ASSETS_REQUIRED');
  const directory=mkdtempSync(join(tmpdir(),'tori-stage04-builder-review-'));
  let app:Preview|undefined,closing=false;
  const review=createStage04BuilderReview(directory,'isolated-stage04-builder',{
    ...options,isClosing:()=>closing,readOperator:()=>app?.stage04,
    fixtureRoute:r=>r.routeId==='stage02-generated-preview'&&r.providerId===OFFLINE_MODEL_PROVIDER&&r.modelId===OFFLINE_MODEL_ID,
  });
  async function close(){
    if(closing)return;closing=true;
    try{await review.close();await app?.close();}
    finally{await rm(directory,{recursive:true,force:true,maxRetries:8,retryDelay:75});}
  }
  try{
    app=await startStage02Preview({directory,assetsDir:options.assetsDir,vaultKey:randomBytes(32),
      workspaceExtensions:[review.builder],bootstrapGeneratedExtensions:[extensionId],
      generatedChatCard:{actionId,fixtureToolInput:options.offlineChat},
      ...(options.syntheticChatWriteOperator?{syntheticChatWriteOperator:options.syntheticChatWriteOperator}:{ownerBuilderPreparation:true as const}),
      stage04Activation:review.activation});
    return {server:app.server,inspection:app.inspect,directory,close};
  }catch(error){await close();throw error;}
}
