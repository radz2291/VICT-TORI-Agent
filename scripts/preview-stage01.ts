import { randomBytes } from 'node:crypto';
import { mkdirSync, mkdtempSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import { startLocalWorkspaceServer } from '../src/host/local-http.ts';
import { makeToriPlanSelection, openNativeConversationQualification, openNativeFixture, openNativeGovernedToolQualification, openNativePlanConversationQualification, openNativeProviderConfigurationQualification } from '../src/host/native-fixture.ts';
import { createWorkspacePorts } from '../src/host/workspace-projection.ts';
import { withSyntheticBrowserReasoning } from '../src/host/qualification-reasoning-fixture.ts';
import { createDeterministicOfflineModel } from '@victframework/mastra';
import { PLAN_MODEL_PREFERENCE, PLAN_PROVIDER_ID } from '../src/host/plan-model-selection.ts';

const modelPreview=process.argv[2]==='--synthetic-local-native-models';
const productReview=process.argv[2]==='--synthetic-local-product-review';
const governedTools=process.argv[2]==='--synthetic-local-governed-tools';
const providerConfig=governedTools||productReview||process.argv[2]==='--synthetic-local-provider-config';
const nativeConversation=productReview||providerConfig||modelPreview||process.argv[2]==='--synthetic-local-native-conversation';
const reasoningPreview=process.argv[3]==='--exercise-reasoning';
const stopPreview=process.argv[3]==='--exercise-stop';
if (((modelPreview||providerConfig)&&(stopPreview||reasoningPreview)) || process.argv.length !== (stopPreview||reasoningPreview?4:3) || (!nativeConversation && process.argv[2] !== '--synthetic-local-preview'))
  throw new Error('TORI_EXPLICIT_SYNTHETIC_PREVIEW_REQUIRED');

const project=dirname(dirname(fileURLToPath(import.meta.url)));
const varDir=join(project,'var');
mkdirSync(varDir,{recursive:true,mode:0o700});
const directory=mkdtempSync(join(varDir,'qualification-'));
const vaultKey=randomBytes(32);
let runtime:Awaited<ReturnType<typeof openNativeFixture>>;
const planSelection=modelPreview?makeToriPlanSelection({
  catalog:PLAN_MODEL_PREFERENCE.map(slug=>({slug,visibility:'list'})),
  expiresAt:Number.MAX_SAFE_INTEGER,
  createModel(modelId){
    const result={kind:'text' as const,text:'Synthetic qualification reply from '+modelId+'.'};
    const model=createDeterministicOfflineModel({script:new Proxy(Object.create(null),{get:()=>result})});
    return {...model,provider:PLAN_PROVIDER_ID,modelId};
  },
}):undefined;
try{
  const open=governedTools?openNativeGovernedToolQualification:providerConfig?openNativeProviderConfigurationQualification:nativeConversation?openNativeConversationQualification:openNativeFixture;
  runtime=planSelection?await openNativePlanConversationQualification({directory,vaultKey,planSelection}):await open({directory,vaultKey,
    ...(stopPreview||reasoningPreview?{beforeStream:async (profileId:string,signal:AbortSignal|undefined)=>{
      // Keep the first profile in-flight long enough to use the actual browser Stop control.
      await delay(reasoningPreview?5_000:profileId==='tori'?90_000:15_000,undefined,{signal});
    }}:{}),
  });
}
finally{vaultKey.fill(0);}
try{
  if(nativeConversation&&!runtime.installedConversation)throw new Error('TORI_NATIVE_CONVERSATION_REQUIRED');
  const server=await startLocalWorkspaceServer({
    assetsDir:join(varDir,governedTools?'browser-build':productReview?'browser-product-review':nativeConversation?'browser-native-candidate':'browser-build'),instructions:runtime.instructions,
    ...(runtime.inspectNative ? { inspectNative: runtime.inspectNative } : {}),
    ...(providerConfig&&runtime.providerConnections?{providerConnections:runtime.providerConnections}:{}),
    createWorkspacePort:createWorkspacePorts(reasoningPreview?withSyntheticBrowserReasoning(runtime):runtime,{qualificationMode:'synthetic',
      ...(nativeConversation&&runtime.installedConversation?{installedConversation:runtime.installedConversation}:{}),
      ...(modelPreview&&runtime.modelSelection?{modelSelection:runtime.modelSelection}:{}),
    }),
  });
  let closing=false;
  async function close(){
    if(closing)return;
    closing=true;
    try{await server.close();}finally{try {await runtime.close();}finally{planSelection?.revoke();}}
  }
  process.once('SIGINT',()=>{void close();});
  process.once('SIGTERM',()=>{void close();});
  // One-use loopback URL for the trusted local launcher. Never persist or share.
  process.stdout.write(server.bootstrapUrl+'\n');
}catch(error){try{await runtime.close();}finally{planSelection?.revoke();}throw error;}
