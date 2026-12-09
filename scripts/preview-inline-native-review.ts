import {randomBytes} from 'node:crypto';
import {mkdtemp,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {openOwnerConfiguredNativeConversation} from '../src/host/native-fixture.ts';
import {createWorkspacePorts} from '../src/host/workspace-projection.ts';
import {createMastraApiCatalogAdapters} from '../src/host/mastra-api-catalog.ts';
import {startLocalWorkspaceServer} from '../src/host/local-http.ts';
import {createDeterministicOfflineModel,OFFLINE_MODEL_ID,OFFLINE_MODEL_PROVIDER} from '@victframework/mastra';

const live=process.argv[2]==='--approved-development-glm-inline-review';
const guarded=process.argv[2]==='--synthetic-guarded-inherited-review';
if((!live&&!guarded&&process.argv[2]!=='--synthetic-inline-review')||process.argv.length!==3)throw new Error('TORI_EXPLICIT_OFFLINE_REVIEW_REQUIRED');
const directory=await mkdtemp(join(tmpdir(),'tori-inline-browser-review-')),vaultKey=randomBytes(32);
let attempts=0, blockedOnce=false;
const model=createDeterministicOfflineModel({script:new Proxy(Object.create(null),{get:(_,key)=>({kind:'text',text:'Synthetic response to '+String(key)})})});
const runtime=await openOwnerConfiguredNativeConversation({directory,vaultKey,sharedConversation:true,experimentalInlineVersionReview:live?'approved-development-glm':guarded?'guarded-synthetic-fresh':true,
  modeId:'chat-only',adapters:live?createMastraApiCatalogAdapters().filter(adapter=>adapter.routeId==='mastra-api:zai-coding-plan').flatMap(adapter=>{const models=adapter.models.filter(model=>model.id==='glm-5.3-flash');return models.length?[{...adapter,models}]:[];}):[{routeId:'synthetic-inline',providerId:OFFLINE_MODEL_PROVIDER,models:[{id:OFFLINE_MODEL_ID}],
    async probe(){return 'passed';},
    async prepare(){attempts++; if(attempts===3&&!blockedOnce){blockedOnce=true;throw new Error('synthetic prepare interruption');}return model;}
  }]});
const settings=runtime.providerConnections!;
if(!live||process.env.TORI_REVIEW_DEV_KEY_FILE){
const initial=await settings.view(), modelId=live?'glm-5.3-flash':OFFLINE_MODEL_ID;
if(initial.routes.length!==1)throw new Error('TORI_EXACT_REVIEW_ROUTE_UNAVAILABLE');
const secret=live?(await readFile(process.env.TORI_REVIEW_DEV_KEY_FILE!,'utf8')).split(/\r?\n/,1)[0]!.trim():'fixture-only';
if(live&&!/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(secret))throw new Error('TORI_REVIEW_DEV_KEY_SHAPE_INVALID');
const {view:added}=await settings.mutate({action:'add',revision:initial.revision,label:live?'Development GLM review':'Synthetic local review',routeId:initial.routes[0]!.id,modelIds:[modelId],secret});
const connectionId=added.connections[0]!.id;
const {view:enabled}=await settings.mutate({action:'set-enabled',revision:added.revision,connectionId,enabled:true});
await settings.mutate({action:'set-default',revision:enabled.revision,selection:{connectionId,modelId,modeId:'chat-only',tools:[]}});
}
const server=await startLocalWorkspaceServer({assetsDir:resolve('var','browser-build'),providerConnections:settings,...(live?{}:{inspectNative:runtime.inspectNative}),
  createWorkspacePort:createWorkspacePorts(runtime,{installedConversation:runtime.installedConversation,...(live?{}:{qualificationMode:'synthetic' as const})})});
async function close(){await server.close();await runtime.close();vaultKey.fill(0);}
process.once('SIGINT',()=>{void close();});
process.once('SIGTERM',()=>{void close();});
process.stdout.write(server.bootstrapUrl+'\n');
