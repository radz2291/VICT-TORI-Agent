import { randomBytes } from 'node:crypto';
import { mkdtempSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createDeterministicOfflineModel } from '@victframework/mastra';
import { openOwnerConfiguredNativeConversation } from '../src/host/native-fixture.ts';
import { createWorkspacePorts } from '../src/host/workspace-projection.ts';
import { startLocalWorkspaceServer } from '../src/host/local-http.ts';
import { createMastraApiCatalogAdapters } from '../src/host/mastra-api-catalog.ts';

if(process.argv.length!==3||process.argv[2]!=='--synthetic-shared-conversation')
  throw Error('Explicit no-network preview required.');
const root=fileURLToPath(new URL('../var/',import.meta.url));
mkdirSync(root,{recursive:true,mode:0o700});
const directory=mkdtempSync(join(root,'shared-conversation-'));
const key=randomBytes(32);
function previewModel(modelId:string,provider='offline-fixture'){
      const plan=createDeterministicOfflineModel({script:new Proxy(Object.create(null),{
        get:()=>({kind:'text',text:modelId==='deterministic-2'
          ? '1. Bring a blue notebook. 2. Review it before lunch.'
          : 'The plan is to bring a blue notebook and review it before lunch.'}),
      })});
      const followUp=createDeterministicOfflineModel({script:new Proxy(Object.create(null),{
        get:()=>({kind:'text',text:'For your checklist: bring the blue notebook and review it before lunch.'}),
      })});
      const introduction=createDeterministicOfflineModel({script:new Proxy(Object.create(null),{
        get:()=>({kind:'text',text:'This is a simulated reply. Try “Make a review plan,” then switch to Reviewer and ask it to review the plan.'}),
      })});
      const reviewer=createDeterministicOfflineModel({script:new Proxy(Object.create(null),{
        get:()=>({kind:'text',text:'I can see the blue notebook plan. I would add a clear review deadline.'}),
      })});
      const checklist=createDeterministicOfflineModel({script:new Proxy(Object.create(null),{
        get:()=>({kind:'text',text:'Checklist: choose a deadline, then confirm who owns the review.'}),
      })});
      const notSeen=createDeterministicOfflineModel({script:new Proxy(Object.create(null),{
        get:()=>({kind:'text',text:'I do not see that detail in this conversation yet.'}),
      })});
      return {...plan,provider,modelId,doStream(request:Parameters<typeof plan.doStream>[0]){
        const system=JSON.stringify(request.prompt.filter(item=>item.role==='system'));
        const history=JSON.stringify(request.prompt.filter(item=>item.role==='assistant'));
        if(/Answer with a checklist/i.test(system))return checklist.doStream(request);
        return /Review the user-visible|reviewer|REVIEWER/i.test(system)
          ? (/blue notebook/.test(history)?reviewer:notSeen).doStream(request)
          : (/blue notebook/.test(history)
            ? followUp : /plan|notebook|checklist/i.test(JSON.stringify(request.prompt.at(-1))) ? plan : introduction).doStream(request);
      }};
}
const runtime=await openOwnerConfiguredNativeConversation({directory,vaultKey:key,sharedConversation:true,
  modeId:'chat-only',adapters:[{
    routeId:'shared-preview',providerId:'offline-fixture',label:'Local preview',models:[{id:'deterministic-1'},{id:'deterministic-2'}],
    async probe(){return 'passed';},
    prepare:modelId=>previewModel(modelId),
  },...createMastraApiCatalogAdapters().map(adapter=>({...adapter,
    async probe(){return 'passed' as const;},
    prepare:(modelId:string)=>previewModel(modelId,adapter.providerId),
  }))],
}).finally(()=>key.fill(0));
try {
  const settings=runtime.providerConnections!;
  const a=await settings.mutate({action:'add',revision:0,routeId:'shared-preview',
    label:'Local preview',modelIds:['deterministic-1','deterministic-2'],secret:'synthetic-no-network-only'});
  const connectionId=a.view.connections[0]!.id;
  const b=await settings.mutate({action:'set-enabled',revision:a.view.revision,connectionId,enabled:true});
  await settings.mutate({action:'set-default',revision:b.view.revision,
    selection:{connectionId,modelId:'deterministic-1',modeId:'chat-only',tools:[]}});
  const server=await startLocalWorkspaceServer({assetsDir:join(root,'browser-build'),instructions:runtime.instructions,
    agentManagement:runtime.agentManagement,agentInstructions:runtime.agentInstructions,providerConnections:settings,inspectNative:runtime.inspectNative,
    providerSignIn:{async start(){throw Error('Account sign-in is disabled in the simulated preview.');},
      async finish(){return false;},close(){}},
    createWorkspacePort:createWorkspacePorts(runtime,{qualificationMode:'synthetic',installedConversation:runtime.installedConversation})});
  async function close(){await server.close();await runtime.close();}
  for(const signal of ['SIGINT','SIGTERM'] as const)process.once(signal,()=>void close());
  process.stdout.write(server.bootstrapUrl+'\n');
}catch(error){await runtime.close();throw error;}
