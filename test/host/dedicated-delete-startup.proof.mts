import assert from 'node:assert/strict';
import {fork} from 'node:child_process';
import {randomBytes,randomUUID} from 'node:crypto';
import {existsSync,mkdtempSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import test from 'node:test';
import {authenticatedActorContext,ConversationDeletionCoordinator} from '@victframework/runtime';
import {OwnerConversationDeleteCommand} from '@victframework/control';
import {createSqliteAgentGovernanceStore} from '@victframework/store-sqlite';
import {createDedicatedMastraStore,mastraResourceIdForActor} from '@victframework/mastra';
import {openWorkspaceStore} from '../../src/workspace/store.ts';
import {openOwnerConfiguredNativeConversation} from '../../src/host/native-fixture.ts';
import {openDedicatedDeletionHost,createDedicatedDeletionWorkspace,verifyDedicatedBranchDisabled,type DedicatedDeletionStartupPermit} from '../../src/host/dedicated-deletion-startup.ts';
import {eraseColdLocalConversationMemory} from '../../src/host/local-conversation-delete-maintenance.ts';

const actorId='tori.native.owner';
const actor=authenticatedActorContext({actorId,roles:[],scopes:['conversation.delete'],status:'active',createdAt:1},actorId);
const retention={messagesMaxAgeMs:60000,threadsMaxAgeMs:60000,spansMaxAgeMs:60000};
const notice=(data:object)=>process.send?.(data);
const readKey=(value:string)=>Buffer.from(value,'base64');
function native(directory:string,key:Buffer,permit?:DedicatedDeletionStartupPermit){
  return openOwnerConfiguredNativeConversation({directory,vaultKey:key,adapters:[],modeId:'chat-only',sharedConversation:true,
    ...(permit?{dedicatedDeletionStartup:permit}:{})});
}
function domain(directory:string,permit:DedicatedDeletionStartupPermit){
  const known=()=>verifyDedicatedBranchDisabled(directory,permit);
  // Only this sealed dedicated host has no branch-writing surface. Ordinary,
  // imported or branch-enabled directories never receive a valid permit.
  const state=openWorkspaceStore(join(directory,'workspaces.sqlite'),{ownerActorId:actorId,sharedConversation:true,
    deletionQualification:{
      capture:()=>({releaseVersion:'dedicated.local.qualification.1',lineageRevision:'sealed-no-branch.1',status:known()?'leaf':'unknown',busy:false}),
      hasExclusiveLeaf:known,canErase:known,
    }});
  const journal=createSqliteAgentGovernanceStore({path:join(directory,'deletion-journal.sqlite')});
  const authority=state.deletionAuthority!;
  const use=(defer:boolean)=>new OwnerConversationDeleteCommand({authority,
    coordinator:new ConversationDeletionCoordinator({governance:journal,
      domain:{async deleteConversation(conversationId){
        const f=authority.listDeleting().find(x=>x.target.conversationId===conversationId);assert.ok(f);
        return authority.eraseWorkspaceMetadata(f);
      }},
      memory:{async deleteConversationThread(conversationId){
        if(defer)throw Error('TORI_PENDING_COLD_HANDOFF');
        const f=authority.listDeleting().find(x=>x.target.conversationId===conversationId);assert.ok(f);
        return eraseColdLocalConversationMemory({directory,retention,
          scope:{actorId,conversationId,intentId:'vict-del-'+conversationId},
          async verifyFencedLeaf(value){
            const pending=await journal.getDeletionIntent(value.intentId);
            return known()&&!!pending&&pending.actorId===actor.actorId&&pending.conversationId===conversationId&&
              pending.state==='application-domain-deleted'&&
              authority.verifyControlFence({actorId,threadId:'vict-conv-'+conversationId,fenceId:f.receiptId});
          },
        });
      }}
    })});
  return {state,journal,use,authority,close(){journal.close();state.close();}};
}

if(process.argv[2]==='prepare-child'){
  process.channel?.ref();
  process.once('message',async (input:{directory:string;key:string})=>{
    const key=readKey(input.key),directory=input.directory;
    try{
      await openDedicatedDeletionHost({directory,recover:async()=>({pending:0}),async openRoutes(permit){
        const host=await native(directory,key,permit);
        const selected=await host.createConversation!(),other=await host.createConversation!();
        await host.close(); // This child will now act as a foreground surface whose memory work is deferred.
        const stores=domain(directory,permit);
        const workspace=stores.state.ensureDefaultWorkspace(actor);
        const get=(id:string)=>stores.state.resolveSession(actor,{workspaceId:workspace.id,sessionId:id});
        const target=get(selected),sibling=get(other);
        const archived=stores.state.mutateChatMetadata(actor,{workspaceId:workspace.id,sessionId:target.id,operation:'archive',expectedRevision:0})!;
        const marker='startup-erasure-canary-'+randomUUID();
        const mem=await createDedicatedMastraStore({dataDir:directory,retention});
        const dbPath=mem.databasePath;
        try{
          const repo=await mem.store.getStore('memory');assert.ok(repo);
          const resourceId=mastraResourceIdForActor(actorId);
          for(const session of [target,sibling]){
            const now=new Date(),text=session.id===target.id?marker:'preserve sibling';
            await repo.saveThread({thread:{id:session.threadId,resourceId,title:text,createdAt:now,updatedAt:now}});
            await repo.saveMessages({messages:[{id:randomUUID(),threadId:session.threadId,resourceId,createdAt:now,
              role:'user',type:'text',content:{format:2,parts:[{type:'text',text}]}}]});
          }
        }finally{await mem.close();}
        const pick={workspaceId:workspace.id,chatId:target.id,archiveRevision:archived.revision};
        const command=stores.use(true),grant=command.prepare(actor,pick);assert.equal(grant.status,'confirmation-required');
        assert.deepEqual(await command.confirm(actor,{...pick,confirmation:{receiptId:grant.receiptId}}),{status:'deleting'});
        assert.equal(stores.authority.listDeleting().length,1);
        assert.equal((await stores.journal.listDeletionIntents())[0]?.state,'application-domain-deleted');
        notice({marker,dbPath,target,sibling,workspaceId:workspace.id});
        // The test terminates this child abruptly while its launcher lease is
        // held, with no opportunity to run any memory cleanup/close handler.
        return {close(){stores.close();}};
      }});
    }catch(error){notice({error:String(error)});}
    finally{key.fill(0);}
  });
}else{
test('dedicated cold startup recovers confirmed pending deletion after process kill before exposing routes',async()=>{
  const root=mkdtempSync(join(tmpdir(),'tori-dedicated-delete-proof-'));
  const directory=createDedicatedDeletionWorkspace(join(root,'fresh-owned'));
  const key=randomBytes(32);
  assert.throws(()=>createDedicatedDeletionWorkspace(directory));
  const ordinary=join(root,'ordinary');
  const untouched=await native(ordinary,key);
  await untouched.close();
  assert.throws(()=>createDedicatedDeletionWorkspace(ordinary));
  await assert.rejects(openDedicatedDeletionHost({directory:ordinary,recover:async()=>({pending:0}),openRoutes:async()=>({close(){}})}));
  const child=fork(fileURLToPath(import.meta.url),['prepare-child'],{stdio:['ignore','ignore','ignore','ipc']});
  const message:Record<string,any>=await new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>{child.kill();reject(Error('child proof timed out'));},25000);
    child.once('error',reject);
    child.once('message',value=>{clearTimeout(timer);resolve(value as Record<string,any>);});
    child.send({directory,key:key.toString('base64')});
  });
  if(message.error){child.kill();throw Error(message.error);}
  let routes=0;
  await assert.rejects(openDedicatedDeletionHost({directory,recover:async()=>({pending:0}),openRoutes:async()=>{routes++;return {close(){}};}}));
  assert.equal(routes,0,'other launcher cannot race held cold transition');
  await assert.rejects(native(directory,key),/TORI_DEDICATED_DELETE_UNAVAILABLE/);
  const ended=new Promise(resolve=>child.once('exit',resolve));child.kill();await ended;
  assert.ok(readFileSync(message.dbPath).includes(Buffer.from(message.marker)) ||
    existsSync(message.dbPath+'-wal')&&readFileSync(message.dbPath+'-wal').includes(Buffer.from(message.marker)));
  await assert.rejects(openDedicatedDeletionHost({directory,async recover(permit){
    const d=domain(directory,permit);try{return {pending:d.authority.listDeleting().length};}finally{d.close();}
  },openRoutes:async()=>{routes++;return {close(){}};}}));
  await assert.rejects(openDedicatedDeletionHost({directory,recover:async()=>({pending:0}),openRoutes:async()=>{routes++;return {close(){}};}}));
  assert.equal(routes,0,'uncleared confirmed job cannot expose routes even if the worker reports no pending jobs');
  const available=await openDedicatedDeletionHost({directory,async recover(permit){
    const d=domain(directory,permit);try{
      await d.use(false).resumeFenced();
      assert.equal((await d.journal.listDeletionIntents())[0]?.state,'completed');
      assert.ok(d.state.listSessions(actor,message.workspaceId).some(s=>s.id===message.sibling.id));
      return {pending:d.authority.listDeleting().length};
    }finally{d.close();}
  },async openRoutes(permit){
    routes++;
    for(const suffix of ['','-wal','-shm','-journal']){
      const file=message.dbPath+suffix;
      if(existsSync(file))assert.equal(readFileSync(file).includes(Buffer.from(message.marker)),false);
    }
    return native(directory,key,permit);
  }});
  try{
    assert.equal(routes,1);
    assert.ok(available.host.sessions().some(s=>s.id===message.sibling.id));
    assert.ok(!available.host.sessions().some(s=>s.id===message.target.id));
  }finally{await available.close();}
  const read=await createDedicatedMastraStore({dataDir:directory,retention});
  try{
    const memory=await read.store.getStore('memory');assert.ok(memory);
    const notes=await memory.listMessages({threadId:message.sibling.threadId,resourceId:mastraResourceIdForActor(actorId)});
    assert.equal(notes.messages.length,1);
    assert.match(JSON.stringify(notes.messages),/preserve sibling/);
  }finally{await read.close();key.fill(0);}
});
}
