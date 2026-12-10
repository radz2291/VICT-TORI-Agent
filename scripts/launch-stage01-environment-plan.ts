import {randomBytes,randomUUID} from 'node:crypto';
import {mkdirSync,mkdtempSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createMastraChatGPTPlanTextModel,createMastraProviderSummarySource,MASTRA_ADAPTER_REVISION,type MastraProviderSummaryPart} from '@victframework/mastra';
import {PLAN_MODEL_PREFERENCE,PLAN_PROVIDER_ID} from '../src/host/plan-model-selection.ts';
import {createChatGptPlanProvider} from '../src/host/chatgpt-plan-provider.ts';
import {createMastraApiCatalogAdapters} from '../src/host/mastra-api-catalog.ts';
import {createCustomProviderAdapter} from '../src/host/custom-provider.ts';
import {createEnvironmentPlanSignIn} from '../src/host/environment-plan-sign-in.ts';
import {startLocalWorkspaceServer} from '../src/host/local-http.ts';
import {openOwnerConfiguredNativeConversation} from '../src/host/native-fixture.ts';
import {createWorkspacePorts} from '../src/host/workspace-projection.ts';
import {openWindowsQualificationWorkspace} from '../src/host/windows-qualification-workspace.ts';

const persistent=process.argv[2]==='--local-owner-restart-qualification';
const switches=process.argv.slice(3);
const summaryEnabled=switches.includes('--provider-approved-summary');
const sharedConversation=switches.includes('--shared-conversation');
if(new Set(switches).size!==switches.length||switches.some(flag=>flag!=='--provider-approved-summary'&&flag!=='--shared-conversation')||
  (!persistent&&process.argv[2]!=='--local-owner-consent-qualification'))
  throw new Error('TORI_EXPLICIT_PLAN_QUALIFICATION_REQUIRED');
const varDir=fileURLToPath(new URL('../var/',import.meta.url));

// Only the opt-in qualification launcher enables this exact Mastra route.
// Tori never interprets upstream events; VICT–Mastra authorizes and projects them.
const providerApprovedSummary=summaryEnabled?(()=>{
  const route={provider:PLAN_PROVIDER_ID,model:PLAN_MODEL_PREFERENCE[0],
    endpoint:'https://api.openai.com/v1/responses',adapterRevision:MASTRA_ADAPTER_REVISION,
    configurationRevision:'tori.qualify.openai-responses.provider-summary.r1'};
  const source=createMastraProviderSummarySource({route,displayEvidenceId:'tori.stage01.live-qualification-only',
    decode:part=>part as MastraProviderSummaryPart});
  return {route,source};
})():undefined;
const provider=createChatGptPlanProvider(providerApprovedSummary?{createModel:options=>
  createMastraChatGPTPlanTextModel({...options,
    ...(options.modelId===providerApprovedSummary.route.model?{summarySource:providerApprovedSummary.source}:{}),
  })}:{});
mkdirSync(varDir,{recursive:true,mode:0o700});
const {directory,key}=persistent
  ?openWindowsQualificationWorkspace(varDir,sharedConversation?'shared-conversation-restart-qualification':'environment-plan-restart-qualification')
  :{directory:mkdtempSync(join(varDir,'environment-plan-qualification-')),key:randomBytes(32)};
let runtime:Awaited<ReturnType<typeof openOwnerConfiguredNativeConversation>>;
try{
  runtime=await openOwnerConfiguredNativeConversation({directory,vaultKey:key,
    adapters:[createCustomProviderAdapter(),...createMastraApiCatalogAdapters(),provider.adapter],modeId:'chat-only',sharedConversation,
    ...(providerApprovedSummary?{providerApprovedSummary}:{}),
  });
}finally{key.fill(0);}
try{
  if(!runtime.providerConnections||!runtime.installedConversation)
    throw new Error('TORI_NATIVE_CONVERSATION_REQUIRED');
  const signIn=createEnvironmentPlanSignIn({
    hostId:'urn:uuid:'+randomUUID(),connections:runtime.providerConnections,begin:provider.start,
  });
  const server=await startLocalWorkspaceServer({
    assetsDir:join(varDir,'browser-product-review'),instructions:runtime.instructions,
    agentInstructions:runtime.agentInstructions,agentManagement:runtime.agentManagement,
    providerConnections:runtime.providerConnections,providerSignIn:signIn,inspectNative:runtime.inspectNative,
    createWorkspacePort:createWorkspacePorts(runtime,{qualificationMode:'chatgpt-plan',
      installedConversation:runtime.installedConversation}),
  });
  let closing=false;
  async function close(){
    if(closing)return;
    closing=true;
    try{await server.close();}finally{await runtime.close();}
  }
  process.once('SIGINT',()=>{void close();});
  process.once('SIGTERM',()=>{void close();});
  // Single-use local browser bootstrap. This is not a provider or OAuth URL.
  process.stdout.write(server.bootstrapUrl+'\n');
}catch(error){await runtime.close();throw error;}
