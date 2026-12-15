import {openSkillLibrary} from '../settings/skill-library.ts';
import { lstatSync, mkdirSync } from 'node:fs';
import { isAbsolute, join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { assertDedicatedDeletionStartup,type DedicatedDeletionStartupPermit } from './dedicated-deletion-startup.ts';
import { createOwnerSettings, type SettingsCatalog } from '../settings/owner-settings.ts';
import { createSqliteSettingsRepository } from '../settings/sqlite-settings-repository.ts';
import { openWorkspaceStore, type ChatMetadataMutation, type WorkspaceActor } from '../workspace/store.ts';
import { openAgentManagement } from '../settings/agent-management.ts';
import { openCredentialVault } from '../secrets/credential-vault.ts';

type SettingsOptions=Parameters<typeof createOwnerSettings>[0];

/**
 * Host-owned Tori metadata only. The authorization layer supplies the authenticated
 * actor. VICT owns turns, provider dispatch and receipts; these handles must never
 * be exposed as a blanket browser RPC API.
 */
export function openToriProductState(options:{
  readonly directory:string;
  readonly ownerActorId:string;
  readonly sharedConversation?:boolean;
  readonly localSkillLibrary?:true;
  readonly dedicatedDeletionStartup?:DedicatedDeletionStartupPermit;
  readonly guardedBranchTreeReview?:true;
  readonly retainDisplayDiagnostics?:true;
  readonly vaultKey:Uint8Array;
  readonly catalog:SettingsCatalog;
  readonly probe?:SettingsOptions['probe'];
  readonly normalizeEndpoint?:SettingsOptions['normalizeEndpoint'];
  readonly onRemove?:SettingsOptions['onRemove'];
}){
  if(!isAbsolute(options.directory)) throw new Error('TORI_STATE_DIRECTORY_INVALID');
  const dir=resolve(options.directory);
  mkdirSync(dir,{recursive:true,mode:0o700});
  const directory=lstatSync(dir);
  if(!directory.isDirectory()||directory.isSymbolicLink()||
     (process.platform!=='win32'&&(directory.mode&0o077)!==0)) {
    throw new Error('TORI_STATE_DIRECTORY_INVALID');
  }
  assertDedicatedDeletionStartup(dir,options.dedicatedDeletionStartup,options.sharedConversation===true,options.guardedBranchTreeReview===true);
  function dbPath(name:string){
    const p=join(dir,name);
    const file=lstatSync(p,{throwIfNoEntry:false});
    if(file&&(!file.isFile()||file.isSymbolicLink())) throw new Error('TORI_STATE_DIRECTORY_INVALID');
    return p;
  }
  const workspacePath=dbPath('workspaces.sqlite');
  const settingsPath=dbPath('settings.sqlite');
  const credentialsPath=dbPath('credentials.sqlite');
  let workspace:ReturnType<typeof openWorkspaceStore>|undefined;
  let settingsDatabase:DatabaseSync|undefined;
  let profileLease:DatabaseSync|undefined;
  let vault:ReturnType<typeof openCredentialVault>|undefined;
  try{
    // This isolated local mode uses a single host per workspace. The SQLite write
    // lease is released by the OS on crash before the next host reconciles turns.
    if(options.sharedConversation){
      profileLease=new DatabaseSync(dbPath('agent-management-owner-lock.sqlite'));
      try{profileLease.exec('BEGIN IMMEDIATE');}catch{throw new Error('TORI_WORKSPACE_IN_USE');}
    }
    vault=openCredentialVault(credentialsPath,{key:options.vaultKey});
    workspace=openWorkspaceStore(workspacePath,{ownerActorId:options.ownerActorId,sharedConversation:options.sharedConversation,
      ...(options.retainDisplayDiagnostics?{diagnosticKey:options.vaultKey}:{})});
    settingsDatabase=new DatabaseSync(settingsPath);
    const abc=workspace;
    const credentials=vault;
    const metadata=settingsDatabase;
    const personal=abc.ensureDefaultWorkspace({actorId:options.ownerActorId});
    const repository=createSqliteSettingsRepository(metadata,personal.id);
    const settings=createOwnerSettings({
      repository, credentials, catalog:options.catalog,
      ...(options.probe===undefined?{}:{probe:options.probe}), ...(options.normalizeEndpoint?{normalizeEndpoint:options.normalizeEndpoint}:{}),
      ...(options.onRemove===undefined?{}:{onRemove:options.onRemove}),
    });
    const profiles=options.sharedConversation?openAgentManagement(metadata,personal.id):undefined;
    const skills=options.localSkillLibrary?openSkillLibrary(metadata,personal.id):undefined;
    const perAgent=new Map<string, ReturnType<typeof createOwnerSettings>>();
    let closed=false;
    function assertOwner(actor:WorkspaceActor){
      if(closed||actor.actorId!==personal.ownerActorId) throw new Error('TORI_STATE_SCOPE_DENIED');
    }
    return Object.freeze({
      forOwner(actor:WorkspaceActor){
        assertOwner(actor);
        return Object.freeze({workspace:personal,settings,
          readSettingsRevision:()=>{assertOwner(actor);return repository.readRevision();},
          skills:skills?()=>{assertOwner(actor);return skills;}:undefined,
          profiles:profiles?()=>{assertOwner(actor);return profiles;}:undefined,
          readThinking:(sessionId:string,replies:Parameters<typeof abc.readThinking>[2])=>{
            assertOwner(actor);return abc.readThinking(actor,{workspaceId:personal.id,sessionId},replies);
          },
          saveThinking:(sessionId:string,reply:Parameters<typeof abc.saveThinking>[2],value:Parameters<typeof abc.saveThinking>[3])=>{
            assertOwner(actor);abc.saveThinking(actor,{workspaceId:personal.id,sessionId},reply,value);
          },
          listSessions:()=>{assertOwner(actor);return abc.listSessions(actor,personal.id);},
          readChatMetadata:(sessionId:string)=>{assertOwner(actor);return abc.readChatMetadata(actor,{workspaceId:personal.id,sessionId});},
          mutateChatMetadata:(input:ChatMetadataMutation)=>{assertOwner(actor);return abc.mutateChatMetadata(actor,{...input,workspaceId:personal.id});},
          readResponder:(sessionId:string)=>{assertOwner(actor);return abc.readResponder(actor,{workspaceId:personal.id,sessionId});},
          readSession:(sessionId:string)=>{assertOwner(actor);return abc.resolveSession(actor,{workspaceId:personal.id,sessionId});},
          setSessionModel:(sessionId:string,selectionId:string|null)=>{
            assertOwner(actor);return abc.setDefaultSelection(actor,{workspaceId:personal.id,sessionId,selectionId});
          },
          selectResponder:(sessionId:string,profileId:string,expectedRevision:number)=>{
            assertOwner(actor);return abc.selectResponder(actor,{workspaceId:personal.id,sessionId,profileId,expectedRevision});
          },
          agentInstructions(profileId:string){
            assertOwner(actor);
            if(!/^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/u.test(profileId)) throw new Error('TORI_PROFILE_UNAVAILABLE');
            let scoped=perAgent.get(profileId);
            if(!scoped){
              scoped=createOwnerSettings({
                repository:createSqliteSettingsRepository(metadata,personal.id+':agent:'+profileId),
                credentials,catalog:{routes:[],modes:[]},
              });
              perAgent.set(profileId,scoped);
            }
            return scoped;
          },
          resolveThread:(threadId:string)=>{assertOwner(actor);return abc.resolveThread(actor,{workspaceId:personal.id,threadId});},
          createSession:(profileId:string,title:string)=>{assertOwner(actor);return abc.createSession(actor,{workspaceId:personal.id,profileId,title});},
          createOwnerChat:(profileId:string,title:string)=>{assertOwner(actor);return abc.createOwnerChat(actor,{workspaceId:personal.id,profileId,title});},
        });
      },
      /** Server-side credential port; never part of the owner-facing projection. */
      credentials:Object.freeze({get:(ref:string)=>credentials.get(ref)}),
      close(){
        if(closed)return;
        closed=true;
        try{metadata.close();} finally{try{abc.close();} finally{try{credentials.close();}finally{profileLease?.close();}}}
      },
    });
  }catch(error){
    try{settingsDatabase?.close();} finally{try{workspace?.close();} finally{try{vault?.close();}finally{profileLease?.close();}}}
    throw error;
  }
}
