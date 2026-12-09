import type { WorkspaceView } from '../browser/port.ts';
import { existsSync,lstatSync,readFileSync,realpathSync,writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { tmpdir } from 'node:os';
import { DatabaseSync } from 'node:sqlite';
import { join } from 'node:path';
import { authenticatedActorContext,ConversationDeletionCoordinator } from '@victframework/runtime';
import { OwnerConversationDeleteCommand } from '@victframework/control';
import { createSqliteConversationControlErasure,createSqliteAgentGovernanceStore,openDatabase } from '@victframework/store-sqlite';
import { createDeterministicOfflineModel } from '@victframework/mastra';
import { openOwnerConfiguredNativeConversation } from './native-fixture.ts';
import { createWorkspacePorts } from './workspace-projection.ts';
import { startLocalWorkspaceServer } from './local-http.ts';
import { bindArchivedDeletePort } from './archived-delete.ts';
import { openWorkspaceStore } from '../workspace/store.ts';
import { createDedicatedDeletionWorkspace,openDedicatedDeletionHost,verifyDedicatedBranchDisabled,type DedicatedDeletionStartupPermit } from './dedicated-deletion-startup.ts';
import { eraseColdLocalConversationMemory } from './local-conversation-delete-maintenance.ts';

const actorId='tori.native.owner';
const actor=authenticatedActorContext({actorId,roles:[],status:'active',createdAt:1,scopes:['conversation.delete']},actorId);
const retention={messagesMaxAgeMs:7*86400000,threadsMaxAgeMs:7*86400000,spansMaxAgeMs:7*86400000};
const keyName='synthetic-qualification.key';
const releaseName='dedicated-qualified-release';
const releaseStamp=(s:string)=>/^v1_[a-f0-9]{64}$/.test(s);
const workPath=(d:string)=>join(d,'workspaces.sqlite');
const controlPath=(d:string)=>join(d,'switch-control.sqlite');

export function createDisposableDeletionHostDirectory(){
  const directory=createDedicatedDeletionWorkspace(join(realpathSync(tmpdir()),'tori-dedicated-delete-'+randomBytes(12).toString('hex')));
  writeFileSync(join(directory,keyName),randomBytes(32),{flag:'wx',mode:0o600});
  return directory;
}

function compactColdFile(path:string){
  const file=lstatSync(path);
  if(!file.isFile()||file.isSymbolicLink()||realpathSync(path)!==path)throw Error('TORI_DEDICATED_DELETE_UNAVAILABLE');
  const maintenance=new DatabaseSync(path);
  try{
    maintenance.exec('PRAGMA busy_timeout=0;');
    const checkpoint=()=>{
      if(maintenance.prepare('PRAGMA wal_checkpoint(TRUNCATE)').get()?.busy!==0)throw Error('TORI_DEDICATED_DELETE_UNAVAILABLE');
    };
    checkpoint();maintenance.exec('VACUUM;');checkpoint();
  }finally{maintenance.close();}
}

function openDeletionDomain(directory:string,permit:DedicatedDeletionStartupPermit,release:string,cold:boolean){
  if(!releaseStamp(release)||!verifyDedicatedBranchDisabled(directory,permit))throw Error('TORI_DEDICATED_DELETE_UNAVAILABLE');
  const known=()=>verifyDedicatedBranchDisabled(directory,permit);
  const control=openDatabase({path:controlPath(directory),busyTimeoutMs:250});
  const state=openWorkspaceStore(workPath(directory),{ownerActorId:actorId,sharedConversation:true,
    deletionQualification:{
      capture(scope){
        // The awaited native lifecycle already prevents archiving a running
        // session; recheck durable Control anyway before accepting a grant.
        const busy=!!control.db.prepare("SELECT 1 FROM vict_agent_turn WHERE thread_id=? AND status NOT IN ('completed','failed','cancelled') LIMIT 1").get(scope.threadId);
        return {status:known()?'leaf':'unknown',busy,releaseVersion:release,lineageRevision:'dedicated-branch-disabled-v1'};
      },
      hasExclusiveLeaf:f=>known()&&f.target.releaseVersion===release&&f.target.lineageRevision==='dedicated-branch-disabled-v1',
      canErase:f=>known()&&f.releaseVersion===release,
    }});
  const workspace=state.ensureDefaultWorkspace(actor);
  const journal=createSqliteAgentGovernanceStore({path:join(directory,'deletion-journal.sqlite')});
  const authority=state.deletionAuthority!;
  const eraser=createSqliteConversationControlErasure({database:control.db,verifyFence:s=>authority.verifyControlFence(s)});
  const command=new OwnerConversationDeleteCommand({authority,
    coordinator:new ConversationDeletionCoordinator({governance:journal,
      domain:{async deleteConversation(conversationId){
        const fence=authority.listDeleting().find(f=>f.target.conversationId===conversationId);
        if(!fence)throw Error('TORI_DEDICATED_DELETE_UNAVAILABLE');
        const scope={actorId,threadId:'vict-conv-'+conversationId,fenceId:fence.receiptId};
        if(eraser.erase(scope).status!=='erased')throw Error('TORI_DEDICATED_DELETE_UNAVAILABLE');
        return authority.eraseWorkspaceMetadata(fence);
      }},
      memory:{async deleteConversationThread(conversationId){
        if(!cold)throw Error('TORI_DEFER_TO_COLD_STARTUP');
        const fence=authority.listDeleting().find(f=>f.target.conversationId===conversationId);
        if(!fence)throw Error('TORI_DEDICATED_DELETE_UNAVAILABLE');
        // Fresh dedicated host is closed and the startup lease excludes every
        // compatible launcher. Compact previous metadata/control page versions
        // before declaring the complete operation, not during a browser request.
        compactColdFile(workPath(directory));
        compactColdFile(controlPath(directory));
        return eraseColdLocalConversationMemory({directory,retention,
          scope:{actorId,conversationId,intentId:'vict-del-'+conversationId},
          async verifyFencedLeaf(value){
            const pending=await journal.getDeletionIntent(value.intentId);
            return known()&&pending?.actorId===actorId&&pending.conversationId===conversationId&&
              pending.state==='application-domain-deleted'&&
              authority.verifyControlFence({actorId,threadId:'vict-conv-'+conversationId,fenceId:fence.receiptId});
          }
        });
      }},
    })
  });
  return {state,workspace,authority,command,close(){try{journal.close();}finally{try{state.close();}finally{control.close();}}}};
}

/** Explicit fresh and branch-disabled qualification launcher. Never used by ordinary Tori. */
export async function startDisposableDeletionHost(directory:string,assetsDir:string){
  const root=realpathSync(directory);
  if(!/^tori-dedicated-delete-[a-f0-9]{24}$/.test(root.split(/[\\/]/).at(-1)??'')||
     realpathSync(join(root,'..'))!==realpathSync(tmpdir()))throw Error('TORI_DISPOSABLE_DELETE_DIRECTORY_REQUIRED');
  const stamp=join(root,releaseName);
  function readRelease(){
    const file=lstatSync(stamp,{throwIfNoEntry:false});
    if(!file)return;
    if(!file.isFile()||file.isSymbolicLink()||file.size!==67)throw Error('TORI_DEDICATED_DELETE_UNAVAILABLE');
    const value=readFileSync(stamp,'utf8');
    if(!releaseStamp(value))throw Error('TORI_DEDICATED_DELETE_UNAVAILABLE');
    return value;
  }
  let recoveredCount=0;
  return openDedicatedDeletionHost({directory:root,
    async recover(permit){
      const release=readRelease();
      if(!release&&existsSync(workPath(root)))throw Error('TORI_DEDICATED_DELETE_UNAVAILABLE');
      if(!release)return {pending:0};
      const d=openDeletionDomain(root,permit,release,true);
      try{
        const original=d.authority.listDeleting();
        await d.command.resumeFenced();
        const pending=d.authority.listDeleting().length;
        recoveredCount=d.authority.transaction(tx=>original.filter(f=>tx.readFence(f.receiptId)?.state==='deleted').length);
        return {pending};
      }
      finally{d.close();}
    },
    async openRoutes(permit){
      const keyFile=join(root,keyName),file=lstatSync(keyFile);
      if(!file.isFile()||file.isSymbolicLink()||file.size!==32)throw Error('TORI_DEDICATED_DELETE_UNAVAILABLE');
      const key=readFileSync(keyFile);
      const runtime=await openOwnerConfiguredNativeConversation({directory:root,vaultKey:key,dedicatedDeletionStartup:permit,
        modeId:'chat-only',sharedConversation:true,adapters:[{
          routeId:'offline-qualification',providerId:'offline-fixture',models:[{id:'deterministic-1'}],
          async probe(){return 'passed';},
          prepare(){return createDeterministicOfflineModel({script:new Proxy({},{
            get:()=>({kind:'text',text:'Local disposable qualification reply.'}),
          })});},
        }],
      }).finally(()=>key.fill(0));
      let domain:ReturnType<typeof openDeletionDomain>|undefined;
      try{
        const inspected=await runtime.inspectNative?.();
        if(!inspected||inspected.state!=='available'||!releaseStamp(inspected.selection.releaseVersion)||
           !runtime.installedConversation||!runtime.providerConnections)throw Error('TORI_DEDICATED_DELETE_UNAVAILABLE');
        const release=inspected.selection.releaseVersion;
        const pinned=readRelease();
        if(pinned&&pinned!==release)throw Error('TORI_DEDICATED_DELETE_RELEASE_CHANGED');
        if(!pinned)writeFileSync(stamp,release,{flag:'wx',mode:0o600});
        const provider=runtime.providerConnections;
        const view=await provider.view();
        if(view.connections.length===0){
          const added=await provider.mutate({action:'add',revision:view.revision,routeId:'offline-qualification',
            label:'Disposable offline fixture',modelIds:['deterministic-1'],secret:'local-disposable-synthetic-sentinel'});
          const connectionId=added.view.connections[0]!.id;
          const enabled=await provider.mutate({action:'set-enabled',revision:added.view.revision,connectionId,enabled:true});
          await provider.mutate({action:'set-default',revision:enabled.view.revision,selection:{
            connectionId,modelId:'deterministic-1',modeId:'chat-only',tools:[],
          }});
        }
        const d=domain=openDeletionDomain(root,permit,release,false);
        const ports=createWorkspacePorts(runtime,{qualificationMode:'synthetic',installedConversation:runtime.installedConversation});
        const deletion=bindArchivedDeletePort({owner:actor,workspaceId:d.workspace.id,command:d.command,
          verifiedHostCapability:()=>verifyDedicatedBranchDisabled(root,permit)&&readRelease()===release,
          eligible:()=>runtime.chatMetadata?.().flatMap(chat=>{
            const scope={workspaceId:d.workspace.id,sessionId:chat.id};
            return chat.archived&&d.state.readChatCreationOrigin(actor,scope)==='owner-created'
              ?[{chatId:chat.id,archiveRevision:chat.revision}]:[];
          })??[],
          notifyWorkspaceChanged:ports.notifyWorkspaceChanged,
        });
        const server=await startLocalWorkspaceServer({assetsDir,instructions:runtime.instructions,inspectNative:runtime.inspectNative,
          providerConnections:provider,agentManagement:runtime.agentManagement,agentInstructions:runtime.agentInstructions,
          createWorkspacePort:session=>{
            const port=ports(session);
            const projection=(view:WorkspaceView):WorkspaceView=>recoveredCount>0
              ?{...view,archiveDeletionRecovered:recoveredCount}:view;
            return {...port,
              read:async()=>projection(await port.read()),
              subscribe:(onView,onReasoning)=>port.subscribe(view=>onView(projection(view)),onReasoning),
            };
          },archivedDeletion:deletion});
        return {runtime,server,close:async()=>{try{await server.close();}finally{try{d.close();}finally{await runtime.close();}}}};
      }catch(error){try{domain?.close();}finally{await runtime.close();}throw error;}
    },
  });
}
