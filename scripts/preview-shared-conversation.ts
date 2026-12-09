import { randomBytes } from 'node:crypto';
import { mkdtempSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createDeterministicOfflineModel } from '@victframework/mastra';
import { openOwnerConfiguredNativeConversation } from '../src/host/native-fixture.ts';
import { createWorkspacePorts } from '../src/host/workspace-projection.ts';
import { startLocalWorkspaceServer } from '../src/host/local-http.ts';

if(process.argv.length!==3||process.argv[2]!=='--synthetic-shared-conversation')
  throw Error('Explicit no-network preview required.');
const root=fileURLToPath(new URL('../var/',import.meta.url));
mkdirSync(root,{recursive:true,mode:0o700});
const directory=mkdtempSync(join(root,'shared-conversation-'));
const key=randomBytes(32);
const runtime=await openOwnerConfiguredNativeConversation({directory,vaultKey:key,sharedConversation:true,
  modeId:'chat-only',adapters:[{
    routeId:'shared-preview',providerId:'offline-fixture',label:'Local preview',models:[{id:'deterministic-1'},{id:'deterministic-2'}],
    async probe(){return 'passed';},
    prepare(modelId){
      const tori=createDeterministicOfflineModel({script:new Proxy(Object.create(null),{
        get:()=>({kind:'text',text:'The plan is to bring a blue notebook and review it before lunch.'}),
      })});
      const reviewer=createDeterministicOfflineModel({script:new Proxy(Object.create(null),{
        get:()=>({kind:'text',text:'I can see the blue notebook plan. I would add a clear review deadline.'}),
      })});
      const notSeen=createDeterministicOfflineModel({script:new Proxy(Object.create(null),{
        get:()=>({kind:'text',text:'I do not see that detail in this conversation yet.'}),
      })});
      return {...tori,modelId,doStream(request:Parameters<typeof tori.doStream>[0]){
        const system=JSON.stringify(request.prompt.filter(item=>item.role==='system'));
        const history=JSON.stringify(request.prompt.filter(item=>item.role==='assistant'));
        return /Review the user-visible|reviewer|REVIEWER/i.test(system)
          ? (/blue notebook/.test(history)?reviewer:notSeen).doStream(request)
          : tori.doStream(request);
      }};
    },
  }],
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
    agentInstructions:runtime.agentInstructions,providerConnections:settings,inspectNative:runtime.inspectNative,
    createWorkspacePort:createWorkspacePorts(runtime,{qualificationMode:'synthetic',installedConversation:runtime.installedConversation})});
  async function close(){await server.close();await runtime.close();}
  for(const signal of ['SIGINT','SIGTERM'] as const)process.once(signal,()=>void close());
  process.stdout.write(server.bootstrapUrl+'\n');
}catch(error){await runtime.close();throw error;}
