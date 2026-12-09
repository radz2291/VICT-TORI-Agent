import {randomBytes,randomUUID} from 'node:crypto';
import {mkdirSync,mkdtempSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createChatGptPlanProvider} from '../src/host/chatgpt-plan-provider.ts';
import {createMastraApiCatalogAdapters} from '../src/host/mastra-api-catalog.ts';
import {createCustomProviderAdapter} from '../src/host/custom-provider.ts';
import {createEnvironmentPlanSignIn} from '../src/host/environment-plan-sign-in.ts';
import {startLocalWorkspaceServer} from '../src/host/local-http.ts';
import {openOwnerConfiguredNativeConversation} from '../src/host/native-fixture.ts';
import {createWorkspacePorts} from '../src/host/workspace-projection.ts';
import {openWindowsQualificationWorkspace} from '../src/host/windows-qualification-workspace.ts';

const persistent=process.argv[2]==='--local-owner-restart-qualification';
if(process.argv.length!==3||(!persistent&&process.argv[2]!=='--local-owner-consent-qualification'))
  throw new Error('TORI_EXPLICIT_PLAN_QUALIFICATION_REQUIRED');
const varDir=fileURLToPath(new URL('../var/',import.meta.url));
const provider=createChatGptPlanProvider();
mkdirSync(varDir,{recursive:true,mode:0o700});
const {directory,key}=persistent
  ?openWindowsQualificationWorkspace(varDir,'environment-plan-restart-qualification')
  :{directory:mkdtempSync(join(varDir,'environment-plan-qualification-')),key:randomBytes(32)};
let runtime:Awaited<ReturnType<typeof openOwnerConfiguredNativeConversation>>;
try{
  runtime=await openOwnerConfiguredNativeConversation({directory,vaultKey:key,
    adapters:[createCustomProviderAdapter(),...createMastraApiCatalogAdapters(),provider.adapter],modeId:'chat-only'});
}finally{key.fill(0);}
try{
  if(!runtime.providerConnections||!runtime.installedConversation)
    throw new Error('TORI_NATIVE_CONVERSATION_REQUIRED');
  const signIn=createEnvironmentPlanSignIn({
    hostId:'urn:uuid:'+randomUUID(),connections:runtime.providerConnections,begin:provider.start,
  });
  const server=await startLocalWorkspaceServer({
    assetsDir:join(varDir,'browser-product-review'),instructions:runtime.instructions,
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
