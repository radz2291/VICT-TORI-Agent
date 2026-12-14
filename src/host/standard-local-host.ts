import {randomUUID} from 'node:crypto';
import {lstatSync,readFileSync,realpathSync} from 'node:fs';
import {isAbsolute,join,resolve} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {startLocalWorkspaceServer} from './local-http.ts';
import {assertDedicatedDeletionStartup} from './dedicated-deletion-startup.ts';
import {openStage02Coordinator} from './stage02-preview.ts';
import {standardWorkspaceExtensions} from '../../extensions/workspace-registry.ts';
import {createOwnerProviderSetup} from './owner-provider-setup.ts';
import {createEnvironmentPlanSignIn} from './environment-plan-sign-in.ts';
import {stage03DevelopmentGlm as qualifiedSceneCardRoute} from './stage03-development-provider.ts';

const unavailable=()=>new Error('TORI_LOCAL_SETTINGS_UNAVAILABLE');
export type OwnerLocalSettings=Readonly<{workspaceDirectory:string;vaultKeyFile:string;assetsDirectory:string}>;

function fileAt(path:string,privateFile=false){
  if(!isAbsolute(path)||realpathSync(path)!==resolve(path))throw unavailable();
  const stat=lstatSync(path);
  if(!stat.isFile()||stat.isSymbolicLink()||
    (privateFile&&process.platform!=='win32'&&(stat.mode&0o077)!==0))throw unavailable();
  return stat;
}
function directoryAt(path:string,privateDir=false){
  if(!isAbsolute(path)||realpathSync(path)!==resolve(path))throw unavailable();
  const stat=lstatSync(path);
  if(!stat.isDirectory()||stat.isSymbolicLink()||
    (privateDir&&process.platform!=='win32'&&(stat.mode&0o077)!==0))throw unavailable();
  return resolve(path);
}

export function readOwnerLocalSettings(path:string):OwnerLocalSettings{
  try{
    fileAt(path,true);
    const value=JSON.parse(readFileSync(path,'utf8'));
    if(!value||typeof value!=='object'||Array.isArray(value)||
      Object.keys(value).sort().join(',')!=='assetsDirectory,vaultKeyFile,workspaceDirectory'||
      typeof value.workspaceDirectory!=='string'||typeof value.vaultKeyFile!=='string'||typeof value.assetsDirectory!=='string')
      throw unavailable();
    fileAt(value.vaultKeyFile,true);
    return Object.freeze({workspaceDirectory:directoryAt(value.workspaceDirectory,true),assetsDirectory:directoryAt(value.assetsDirectory),
      vaultKeyFile:realpathSync(value.vaultKeyFile)});
  }catch{throw unavailable();}
}

/** The launcher composes the existing VICT host once. It neither seeds credentials
 * nor admits an irreversible operation without its separate proved authority. */
export async function startStandardLocalHost(input:{
  settings:OwnerLocalSettings;
  now?:()=>Date;
  port?:number;
}){
  let vaultKey:Uint8Array|undefined;
  let lease:DatabaseSync|undefined, locked=false;
  let core:Awaited<ReturnType<typeof openStage02Coordinator>>|undefined;
  let providerSignIn:ReturnType<typeof createEnvironmentPlanSignIn>|undefined;
  const release=()=>{if(lease){try{if(locked)lease.exec('ROLLBACK;');}finally{locked=false;lease.close();lease=undefined;}}};
  try{
    const directory=directoryAt(input.settings.workspaceDirectory,true),assetsDir=directoryAt(input.settings.assetsDirectory);
    // Never stamp a historical dedicated review directory, bypass its startup lease,
    // or register its archived-Delete power in an unrelated workspace.
    assertDedicatedDeletionStartup(directory,undefined,true);
    const lockFile=join(directory,'standard-local-host.sqlite');
    if(lstatSync(lockFile,{throwIfNoEntry:false})) fileAt(lockFile);
    lease=new DatabaseSync(lockFile);
    try{lease.exec('PRAGMA busy_timeout=0; BEGIN IMMEDIATE;');locked=true;}
    catch{throw Error('TORI_WORKSPACE_IN_USE');}
    if(fileAt(input.settings.vaultKeyFile,true).size!==32)throw unavailable();
    vaultKey=readFileSync(input.settings.vaultKeyFile);
    if(vaultKey.length!==32)throw unavailable();
    const {provider,adapters,providerApprovedSummary,nativeThinking}=createOwnerProviderSetup();
    const standardLocal={adapters,providerApprovedSummary,nativeThinking};
    // Transport eligibility is not a grant: the native runtime still re-resolves
    // the owner's enabled connection, selected model, extension and occurrence.
    const sceneCardAdapter=adapters.find(adapter=>adapter.routeId===qualifiedSceneCardRoute.routeId&&
      adapter.providerId===qualifiedSceneCardRoute.providerId&&adapter.models.some(model=>model.id===qualifiedSceneCardRoute.modelId));
    const chatRoutes=sceneCardAdapter?.describeModel?.(qualifiedSceneCardRoute.modelId)?.nativeTools==='supported'
      ?[qualifiedSceneCardRoute]:[];
    const coordinator=core=await openStage02Coordinator({directory,vaultKey,now:input.now,standardLocal,
      workspaceExtensions:standardWorkspaceExtensions(chatRoutes)});
    providerSignIn=createEnvironmentPlanSignIn({hostId:'urn:uuid:'+randomUUID(),
      connections:()=>coordinator.workspace?.providerConnections,begin:provider.start});
    const server=await startLocalWorkspaceServer({assetsDir,port:input.port,stage02:coordinator.stage02,
      extensionUi:coordinator.extensionUi,createWorkspacePort:coordinator.createWorkspacePort,
      get providerConnections(){return coordinator.workspace?.providerConnections;},
      get instructions(){return coordinator.workspace?.instructions;},
      get agentManagement(){return coordinator.workspace?.agentManagement;},
      get agentInstructions(){return coordinator.workspace?.agentInstructions;},
      get inspectNative(){return coordinator.workspace?.inspectNative;},
      providerSignIn,
    });
    let closing:Promise<void>|undefined;
    return {server,tick:coordinator.tick,close(){
      return closing??=(async()=>{try{await server.close();}finally{await coordinator.close();}release();})();
    }};
  }catch(error){
    // Fail closed on a shutdown error: do not release a lease protecting an
    // incompletely closed host in the same process.
    providerSignIn?.close();
    if(core)await core.close();
    release();
    throw error;
  }finally{vaultKey?.fill(0);}
}
