import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {existsSync,mkdtempSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import test from 'node:test';
import {authenticatedActorContext,ConversationDeletionCoordinator} from '@victframework/runtime';
import {OwnerConversationDeleteCommand} from '@victframework/control';
import {createSqliteConversationControlErasure,createSqliteAgentControlStores,createSqliteAgentGovernanceStore,openDatabase} from '@victframework/store-sqlite';
import {createDedicatedMastraStore,createGovernedMemoryDeletionPort,mastraResourceIdForActor} from '@victframework/mastra';
import {openWorkspaceStore} from '../../src/workspace/store.ts';

test('installed opt-in Tori durable fence with real owner provenance, exact control erasure and disposable local Mastra leaf',async()=>{
 const base=mkdtempSync(join(tmpdir(),'tori-delete-integrated-qualification-'));
 const actorId='synthetic-owner';
 const actor=authenticatedActorContext({actorId,roles:[],scopes:['conversation.delete'],status:'active',createdAt:1},actorId);
 let lineage:'leaf'|'unknown'|'referenced'='leaf', lineageVersion='fixture.leaf.1', canErase=true;
 const host={
  capture:()=>({releaseVersion:'fixture.release.1',lineageRevision:lineageVersion,status:lineage,busy:false}),
  hasExclusiveLeaf:()=>lineage==='leaf',canErase:()=>canErase,
 };
 const workspacePath=join(base,'workspaces.sqlite');
 const open=()=>openWorkspaceStore(workspacePath,{ownerActorId:actorId,sharedConversation:true,deletionQualification:host});
 let workspace=open();
 const personal=workspace.ensureDefaultWorkspace(actor);
 const profile='fixture.agent';
 const bootstrap=workspace.createSession(actor,{workspaceId:personal.id,profileId:profile,title:'Unverified'});
 const marker='private-fixture-'+randomUUID();
 const target=workspace.createOwnerChat(actor,{workspaceId:personal.id,profileId:profile,title:marker});
 const sibling=workspace.createOwnerChat(actor,{workspaceId:personal.id,profileId:profile,title:'Keep sibling'});
 const source=workspace.createOwnerChat(actor,{workspaceId:personal.id,profileId:profile,title:'Referenced'});
 const archive=(id:string)=>workspace.mutateChatMetadata(actor,{workspaceId:personal.id,sessionId:id,operation:'archive',expectedRevision:0});
 const arch=archive(target.id)!;archive(bootstrap.id);archive(source.id);
 const selection={workspaceId:personal.id,chatId:target.id,archiveRevision:arch.revision};
 const session={workspaceId:personal.id,sessionId:target.id};
 assert.equal(workspace.readChatCreationOrigin(actor,session),'owner-created');
 assert.equal(workspace.readChatCreationOrigin(actor,{...session,sessionId:bootstrap.id}),'unverified');
 const c=openDatabase({path:join(base,'control.sqlite'),busyTimeoutMs:200});
 const stores=createSqliteAgentControlStores({database:c.db});
 const journal=createSqliteAgentGovernanceStore({path:join(base,'governance.sqlite')});
 const record={turnId:'target-turn',streamId:'target-stream',threadId:target.threadId,actorId,agentProfileVersion:'fixture-profile',
   status:'intent' as const,createdAt:1,updatedAt:1,inputSummary:marker};
 await stores.turns.createTurnIntent(record);
 await stores.turns.createTurnIntent({...record,turnId:'sibling-turn',streamId:'sibling-stream',threadId:sibling.threadId,inputSummary:'keep'});
 const openMemory=()=>createDedicatedMastraStore({dataDir:base,retention:{messagesMaxAgeMs:60000,threadsMaxAgeMs:60000,spansMaxAgeMs:60000}});
 let mastra=await openMemory();
 const memoryPath=mastra.databasePath;
 const resourceId=mastraResourceIdForActor(actorId);
 const content=await mastra.store.getStore('memory');assert.ok(content);
 for(const s of [target,sibling]){
  const now=new Date();
  await content.saveThread({thread:{id:s.threadId,resourceId,title:s.title,metadata:{},createdAt:now,updatedAt:now}});
  await content.saveMessages({messages:[{id:randomUUID(),threadId:s.threadId,resourceId,role:'user',type:'text',createdAt:now,
    content:{format:2,parts:[{type:'text',text:s.title}]}}]});
 }
 function hasCanary(path:string){return ['','-wal','-journal','-shm'].some(s=>existsSync(path+s)&&readFileSync(path+s).includes(Buffer.from(marker)));}
 const erase=createSqliteConversationControlErasure({database:c.db,verifyFence:s=>workspace.deletionAuthority!.verifyControlFence(s)});
 let domainCalls=0,memoryCalls=0;
 const command=()=>new OwnerConversationDeleteCommand({authority:workspace.deletionAuthority!,
   coordinator:new ConversationDeletionCoordinator({governance:journal,
     domain:{async deleteConversation(conversationId){
       domainCalls++;
       const a=workspace.deletionAuthority!;
       const fence=a.listDeleting().find(f=>f.target.conversationId===conversationId);assert.ok(fence);
       const scope={actorId,threadId:'vict-conv-'+conversationId,fenceId:fence.receiptId};
       if(erase.erase(scope).status!=='erased')throw Error('SYNTHETIC_CONTROL_NOT_ERASED');
       return a.eraseWorkspaceMetadata(fence);
     }},
     memory:{async deleteConversationThread(conversationId){
       memoryCalls++;
       // Single disposable store, never this pattern against an active product host.
       const fence=workspace.deletionAuthority!.listDeleting().find(f=>f.target.conversationId===conversationId);assert.ok(fence);
       assert.equal(lineage,'leaf');
       const result=await createGovernedMemoryDeletionPort({store:mastra.store,actorId}).deletionPort.deleteConversationThread(conversationId);
       await mastra.close();
       const maint=new DatabaseSync(memoryPath);
       try{
         assert.equal(maint.prepare('PRAGMA wal_checkpoint(TRUNCATE)').get()?.busy,0);
         maint.exec('VACUUM');
         assert.equal(maint.prepare('PRAGMA wal_checkpoint(TRUNCATE)').get()?.busy,0);
       }finally{maint.close();}
       assert.equal(hasCanary(memoryPath),false);
       mastra=await openMemory();
       const current=await mastra.store.getStore('memory');assert.ok(current);
       assert.equal(await current.getThreadById({threadId:'vict-conv-'+conversationId,resourceId}),null);
       assert.equal((await current.listMessages({threadId:sibling.threadId,resourceId})).messages.length,1);
       return result;
     }}
   })});
 try{
  let api=command();
  assert.deepEqual(api.prepare(actor,{...selection,chatId:bootstrap.id,archiveRevision:1}),{status:'refused'});
  lineage='referenced';assert.deepEqual(api.prepare(actor,{...selection,chatId:source.id,archiveRevision:1}),{status:'refused'});
  lineage='unknown';assert.deepEqual(api.prepare(actor,selection),{status:'refused'});
  lineage='leaf';canErase=false;assert.deepEqual(api.prepare(actor,selection),{status:'refused'});canErase=true;
  const grant=api.prepare(actor,selection);assert.equal(grant.status,'confirmation-required');
  assert.equal(grant.title,marker);
  const confirmed={...selection,confirmation:{receiptId:grant.receiptId}};
  lineageVersion='fixture.leaf.2';assert.deepEqual(await api.confirm(actor,confirmed),{status:'refused'});
  lineageVersion='fixture.leaf.1';
  assert.deepEqual(await api.confirm(actor,confirmed),{status:'deleting'});
  assert.equal((await journal.listDeletionIntents())[0]!.state,'pending');
  assert.equal(memoryCalls,0);
  assert.throws(()=>workspace.resolveSession(actor,session),/SCOPE_DENIED/);
  assert.throws(()=>workspace.resolveThread(actor,{workspaceId:personal.id,threadId:target.threadId}),/SCOPE_DENIED/);
  assert.throws(()=>workspace.mutateChatMetadata(actor,{...session,operation:'restore',expectedRevision:1}),/SCOPE_DENIED/);
  assert.ok(!workspace.listSessions(actor,personal.id).some(x=>x.id===target.id));
  workspace.close();
  // Default host does not expose the destructive port but existing fences are still respected.
  const ordinary=openWorkspaceStore(workspacePath,{ownerActorId:actorId,sharedConversation:true});
  try{
   assert.equal(ordinary.deletionAuthority,undefined);
   assert.throws(()=>ordinary.resolveSession(actor,session),/SCOPE_DENIED/);
   assert.ok(ordinary.listSessions(actor,personal.id).some(x=>x.id===sibling.id));
  }finally{ordinary.close();}
  workspace=open();api=command();
  c.db.prepare("UPDATE vict_agent_turn SET status='completed' WHERE turn_id=?").run(record.turnId);
  lineage='unknown';await api.resumeFenced();assert.equal(domainCalls,1);assert.equal(memoryCalls,0);
  lineage='leaf';await api.resumeFenced();
  assert.deepEqual(await api.confirm(actor,confirmed),{status:'deleted'});
  assert.equal(domainCalls,2);assert.equal(memoryCalls,1);
  assert.equal(await stores.turns.getTurn(record.turnId),undefined);
  assert.ok(await stores.turns.getTurn('sibling-turn'));
  assert.equal(hasCanary(workspacePath),false);
  assert.equal(hasCanary(memoryPath),false);
  assert.equal(hasCanary(join(base,'control.sqlite')),false);
  assert.ok(workspace.listSessions(actor,personal.id).some(x=>x.id===sibling.id));
  assert.deepEqual((await journal.listDeletionIntents())[0]?.receipts.map(x=>x.step),['application-domain','memory-store']);
 }finally{journal.close();c.close();workspace.close();await mastra.close();}
});
