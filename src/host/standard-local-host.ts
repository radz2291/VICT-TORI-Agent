import {openScopedPdfFiles} from './scoped-pdf-files.ts';
import {createConversationPdfPort} from './conversation-pdf-port.ts';
import {pdfAttachmentValidation} from './file-attachment-admission.ts';
import {openScopedTextFiles} from './scoped-text-files.ts';
import {openScopedPngFiles} from './scoped-png-files.ts';
import {createConversationPngPort} from './conversation-png-port.ts';
import {conversationFileMaxBytes,createConversationFilesPort} from './conversation-files-port.ts';
import {createOwnerWorkingMemoryPort} from './working-memory-port.ts';
import {readChatGptPlanHostId} from './chatgpt-plan-host-id.ts';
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
import {readWindowsDpapiVaultKey} from './windows-dpapi-vault-key.ts';

const unavailable=()=>new Error('TORI_LOCAL_SETTINGS_UNAVAILABLE');
export type OwnerLocalSettings=Readonly<{workspaceDirectory:string;vaultKeyFile:string;assetsDirectory:string;vaultKeyProtection?:'windows-dpapi'}>;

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
      !['assetsDirectory,vaultKeyFile,workspaceDirectory','assetsDirectory,vaultKeyFile,vaultKeyProtection,workspaceDirectory'].includes(Object.keys(value).sort().join(','))||
      ('vaultKeyProtection' in value&&value.vaultKeyProtection!=='windows-dpapi')||
      typeof value.workspaceDirectory!=='string'||typeof value.vaultKeyFile!=='string'||typeof value.assetsDirectory!=='string')
      throw unavailable();
    fileAt(value.vaultKeyFile,true);
    return Object.freeze({workspaceDirectory:directoryAt(value.workspaceDirectory,true),assetsDirectory:directoryAt(value.assetsDirectory),
      vaultKeyFile:realpathSync(value.vaultKeyFile),...(value.vaultKeyProtection==='windows-dpapi'?{vaultKeyProtection:'windows-dpapi' as const}:{})});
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
  let toolAssignmentsDb:DatabaseSync|undefined;
  let files:Awaited<ReturnType<typeof openScopedTextFiles>>|undefined;
  let pdfs:Awaited<ReturnType<typeof openScopedPdfFiles>>|undefined;
  let images:Awaited<ReturnType<typeof openScopedPngFiles>>|undefined;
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
    if(input.settings.vaultKeyProtection==='windows-dpapi'){
      vaultKey=readWindowsDpapiVaultKey(directory,input.settings.vaultKeyFile);
    }else{
      if(input.settings.vaultKeyProtection!==undefined||
         lstatSync(join(directory,'workspace-key.dpapi'),{throwIfNoEntry:false})||
         fileAt(input.settings.vaultKeyFile,true).size!==32)throw unavailable();
      vaultKey=readFileSync(input.settings.vaultKeyFile);
    }
    if(vaultKey.length!==32)throw unavailable();
    const chatGptPlanHostId=readChatGptPlanHostId(directory);
    const {provider,adapters,providerApprovedSummary,nativeThinking}=createOwnerProviderSetup({allowPlan:chatGptPlanHostId!==undefined});
    files=await openScopedTextFiles(join(directory,'conversation-files'),{maxBytes:conversationFileMaxBytes});
    images=await openScopedPngFiles(join(directory,'conversation-images'));
    const pdfValidation=pdfAttachmentValidation();
    if(pdfValidation)pdfs=await openScopedPdfFiles(join(directory,'conversation-documents'),pdfValidation);
    const standardLocal={adapters,providerApprovedSummary,nativeThinking,fileAttachmentStore:files,pngAttachmentStore:images,pdfAttachmentStore:pdfs};
    // Transport eligibility is not a grant: the native runtime still re-resolves
    // the owner's enabled connection, selected model, extension and occurrence.
    const sceneCardAdapter=adapters.find(adapter=>adapter.routeId===qualifiedSceneCardRoute.routeId&&
      adapter.providerId===qualifiedSceneCardRoute.providerId&&adapter.models.some(model=>model.id===qualifiedSceneCardRoute.modelId));
    const chatRoutes=sceneCardAdapter?.describeModel?.(qualifiedSceneCardRoute.modelId)?.nativeTools==='supported'
      ?[qualifiedSceneCardRoute]:[];
    // Built-in helper grants are independent of an optional extension's tools.
    const grantsPath=join(directory,'tori-tool-grants.sqlite');
    if(lstatSync(grantsPath,{throwIfNoEntry:false}))fileAt(grantsPath);
    toolAssignmentsDb=new DatabaseSync(grantsPath);
    const coordinator=core=await openStage02Coordinator({directory,vaultKey,now:input.now,standardLocal,toolAssignmentsDb,
      staticReadRoutes:chatRoutes,workspaceExtensions:standardWorkspaceExtensions(chatRoutes)});
    const resolveFiles=(id:string)=>coordinator.workspace?.conversationFileScope(id);
    const authorizeReceipt=(kind:'text'|'png'|'pdf')=>async(id:string,turn:string,ref:{fileId:string;revision:string})=>{
      const workspace=coordinator.workspace;
      return !!workspace&&await workspace.authorizeRecordedFileRevision(id,turn,ref,kind)&&coordinator.workspace===workspace;
    };
    const bindRecordedPath=(id:string)=>{
      const workspace=coordinator.workspace,path=workspace?.bindRecordedFilePath(id);
      if(path)return ()=>coordinator.workspace===workspace&&path();
    };
    const conversationFiles=createConversationFilesPort(files,resolveFiles,authorizeReceipt('text'));
    const conversationImages=createConversationPngPort(images,resolveFiles,authorizeReceipt('png'),bindRecordedPath);
    const conversationDocuments=pdfs?createConversationPdfPort(pdfs,resolveFiles,authorizeReceipt('pdf'),bindRecordedPath):undefined;
    const workingMemory=createOwnerWorkingMemoryPort(id=>{
      const workspace=coordinator.workspace;
      const binding=workspace?.conversationWorkingMemoryScope(id);
      if(!binding)return;
      return {...binding,stillCurrent:()=>coordinator.workspace===workspace&&binding.stillCurrent()};
    });
    if(chatGptPlanHostId)providerSignIn=createEnvironmentPlanSignIn({hostId:chatGptPlanHostId,
      connections:()=>coordinator.workspace?.providerConnections,begin:provider.start});
    const server=await startLocalWorkspaceServer({assetsDir,port:input.port,stage02:coordinator.stage02,reviewedMcpOwner:coordinator.reviewedMcpOwner,mcpFixtureCatalog:coordinator.mcpFixtureCatalog,
      extensionUi:coordinator.extensionUi,createWorkspacePort:coordinator.createWorkspacePort,
      readToolCatalog:coordinator.readToolCatalog,
      get providerConnections(){return coordinator.workspace?.providerConnections;},
      get instructions(){return coordinator.workspace?.instructions;},
      get agentManagement(){return coordinator.workspace?.agentManagement;},
      get skillCatalog(){return coordinator.workspace?.skillCatalog;},
      get agentInstructions(){return coordinator.workspace?.agentInstructions;},
      get inspectNative(){return coordinator.workspace?.inspectNative;},
      providerSignIn,workingMemory,conversationFiles,conversationImages,conversationDocuments,
    });
    let closing:Promise<void>|undefined;
    return {server,tick:coordinator.tick,close(){
      return closing??=(async()=>{try{await server.close();}finally{try{try{pdfs?.close();}finally{try{images?.close();}finally{files?.close();}}}finally{try{await coordinator.close();}finally{toolAssignmentsDb?.close();}}}release();})();
    }};
  }catch(error){
    // Fail closed on a shutdown error: do not release a lease protecting an
    // incompletely closed host in the same process.
    providerSignIn?.close();
    try{pdfs?.close();}finally{try{images?.close();}finally{files?.close();}}
    try{if(core)await core.close();}finally{toolAssignmentsDb?.close();}
    release();
    throw error;
  }finally{vaultKey?.fill(0);}
}
