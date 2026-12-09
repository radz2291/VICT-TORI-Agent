import assert from 'node:assert/strict';
import {randomBytes,randomUUID} from 'node:crypto';
import {existsSync,mkdtempSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import test from 'node:test';
import {authenticatedActorContext,ConversationDeletionCoordinator} from '@victframework/runtime';
import {OwnerConversationDeleteCommand} from '@victframework/control';
import {createSqliteConversationControlErasure,createSqliteAgentControlStores,createSqliteAgentGovernanceStore,openDatabase} from '@victframework/store-sqlite';
import {createDedicatedMastraStore,mastraResourceIdForActor} from '@victframework/mastra';
import {startLocalWorkspaceServer} from '../../src/host/local-http.ts';
import {bindArchivedDeletePort} from '../../src/host/archived-delete.ts';
import type { WorkspaceView } from '../../src/browser/port.ts';
import {archivedDeleteEndpoint} from '../../src/browser/archived-delete-port.ts';
import {openOwnerConfiguredNativeConversation} from '../../src/host/native-fixture.ts';
import {eraseColdLocalConversationMemory} from '../../src/host/local-conversation-delete-maintenance.ts';
import {openWorkspaceStore} from '../../src/workspace/store.ts';

test('installed opt-in Tori durable fence with real owner provenance, exact control erasure and disposable local Mastra leaf',async()=>{
 const serving=process.argv[2]==='--serve-disposable-only';
 if(serving&&process.argv.length!==4)throw new Error('Expected the exact built asset directory.');
 const base=mkdtempSync(join(tmpdir(),'tori-delete-integrated-qualification-'));
 const actorId='tori.native.owner';
 const key=randomBytes(32);
 const realHost=await openOwnerConfiguredNativeConversation({directory:base,vaultKey:key,adapters:[],
   modeId:'chat-only',sharedConversation:true}).finally(()=>key.fill(0));
 await realHost.close();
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
 const marker='Archived fixture '+randomUUID().slice(0,8);
 const target=workspace.createOwnerChat(actor,{workspaceId:personal.id,profileId:profile,title:marker});
 const sibling=workspace.createOwnerChat(actor,{workspaceId:personal.id,profileId:profile,title:'Keep sibling'});
 const source=workspace.createOwnerChat(actor,{workspaceId:personal.id,profileId:profile,title:'Referenced'});
 const archive=(id:string)=>workspace.mutateChatMetadata(actor,{workspaceId:personal.id,sessionId:id,operation:'archive',expectedRevision:0});
 const arch=archive(target.id)!;archive(bootstrap.id);archive(source.id);
 const siblingArchive=archive(sibling.id)!;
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
       await mastra.close();
       const result=await eraseColdLocalConversationMemory({directory:base,
         scope:{actorId,conversationId,intentId:'vict-del-'+conversationId},
         retention:{messagesMaxAgeMs:60000,threadsMaxAgeMs:60000,spansMaxAgeMs:60000},
         async verifyFencedLeaf(value){
           const pending=await journal.getDeletionIntent(value.intentId);
           return !!pending&&pending.actorId===actorId&&pending.conversationId===conversationId&&
             pending.state==='application-domain-deleted'&&
             workspace.deletionAuthority!.verifyControlFence({actorId,threadId:'vict-conv-'+conversationId,fenceId:fence.receiptId});
         },
       });
       assert.equal(hasCanary(memoryPath),false);
       mastra=await openMemory();
       const current=await mastra.store.getStore('memory');assert.ok(current);
       assert.equal(await current.getThreadById({threadId:'vict-conv-'+conversationId,resourceId}),null);
       assert.equal((await current.listMessages({threadId:sibling.threadId,resourceId})).messages.length,1);
       return result;
     }}
   })});
 let api=command();
 let hostVerified=true;
 let changes=0;
 let projectionRevision=0;
 const listeners=new Set<(view:WorkspaceView)=>void>();
 function snapshot():WorkspaceView{
  return {revision:projectionRevision,sessions:[],agents:[],sessionId:null,agentId:null,messages:[],run:null,
   chatManagement:workspace.listSessions(actor,personal.id).map(row=>({...workspace.readChatMetadata(actor,{
    workspaceId:personal.id,sessionId:row.id}),busy:false})),
  };
 }
 function publishArchive(){
  projectionRevision++;
  const fresh=snapshot();
  for(const listener of listeners)listener(fresh);
 }
 const currentAvailable=()=>workspace.listSessions(actor,personal.id).flatMap(row=>{
  const scope={workspaceId:personal.id,sessionId:row.id};
  const chat=workspace.readChatMetadata(actor,scope);
  if(!chat.archived||workspace.readChatCreationOrigin(actor,scope)!=='owner-created'||row.id===source.id)return [];
  return [{chatId:row.id,archiveRevision:chat.revision}];
 });
 const transport=bindArchivedDeletePort({owner:actor,workspaceId:personal.id,
  command:{prepare:(...args)=>api.prepare(...args),cancel:(...args)=>api.cancel(...args),confirm:(...args)=>api.confirm(...args)},
  verifiedHostCapability:()=>hostVerified,eligible:currentAvailable,notifyWorkspaceChanged:()=>{changes++;publishArchive();}});
 const serverOptions={assetsDir:serving?resolve(process.argv[3]!):base,createWorkspacePort:()=>({
  read:async()=>snapshot(),
  subscribe(listener:(view:WorkspaceView)=>void){listeners.add(listener);return ()=>{listeners.delete(listener);};},
  selectSession:async()=>{},selectAgent:async()=>{},send:async()=>{},stop:async()=>{},
 })};
 if(serving){
  c.db.prepare("UPDATE vict_agent_turn SET status='completed' WHERE turn_id=?").run(record.turnId);
  const preview=await startLocalWorkspaceServer({...serverOptions,archivedDeletion:transport});
  console.log(JSON.stringify({bootstrap:preview.bootstrapUrl,target:marker}));
  try{await new Promise<void>(done=>{process.once('SIGINT',done);process.once('SIGTERM',done);});}
  finally{await preview.close();journal.close();c.close();workspace.close();await mastra.close();}
  return;
 }
 const ordinaryServer=await startLocalWorkspaceServer(serverOptions);
 try{
  const b=await fetch(ordinaryServer.bootstrapUrl,{redirect:'manual'});
  const cookie=b.headers.get('set-cookie')!.split(';')[0]!;
  assert.equal((await fetch(ordinaryServer.origin+archivedDeleteEndpoint,{headers:{cookie}})).status,404);
 }finally{await ordinaryServer.close();}
 const local=await startLocalWorkspaceServer({...serverOptions,archivedDeletion:transport});
 const endpoint=local.origin+archivedDeleteEndpoint;
 const bootstrapResponse=await fetch(local.bootstrapUrl,{redirect:'manual'});
 const cookie=bootstrapResponse.headers.get('set-cookie')!.split(';')[0]!;
 const headers={cookie,origin:local.origin,'content-type':'application/json'};
 const post=(payload:unknown)=>fetch(endpoint,{headers,method:'POST',body:JSON.stringify(payload)});
 const request=async(payload:unknown)=>{
  const reply=await post(payload);assert.equal(reply.status,200);
  return await reply.json();
 };
 const readWorkspace=async():Promise<WorkspaceView>=>await (await fetch(local.origin+'/api/workspace',{headers})).json();
 const archiveIds=(view:WorkspaceView)=>new Set(view.chatManagement?.filter(chat=>chat.archived).map(chat=>chat.id));
 const stream=await fetch(local.origin+'/api/workspace/events',{headers,signal:AbortSignal.timeout(15000)});
 assert.equal(stream.status,200);
 const reader=stream.body!.getReader();
 const decoder=new TextDecoder();
 let buffer='';
 async function nextProjection(){
  for(;;){
   const end=buffer.indexOf('\n\n');
   if(end>=0){
    const packet=buffer.slice(0,end);buffer=buffer.slice(end+2);
    const body=packet.split('\n').find(line=>line.startsWith('data: '));
    if(body)return JSON.parse(body.slice(6)) as WorkspaceView;
   }
   const frame=await reader.read();assert.ok(!frame.done);
   buffer+=decoder.decode(frame.value,{stream:true});
  }
 }
 const pick={chatId:target.id,archiveRevision:arch.revision};
 try{
  assert.equal((await fetch(endpoint)).status,401);
  const initialView=await nextProjection();
  assert.ok(archiveIds(initialView).has(target.id));
  assert.ok(archiveIds(initialView).has(sibling.id));
  assert.equal((await fetch(endpoint,{headers:{...headers,origin:'https://different.invalid'},method:'POST',body:'{}'})).status,403);
  assert.equal((await post({...pick,operation:'prepare',actorId:'client-claimed'})).status,400);
  hostVerified=false;
  assert.deepEqual(await (await fetch(endpoint,{headers})).json(),{eligible:[]});
  assert.deepEqual(await request({...pick,operation:'prepare'}),{status:'unavailable'});
  hostVerified=true;
  const eligibility=(await (await fetch(endpoint,{headers})).json()).eligible;
  assert.ok(eligibility.some((x:{chatId:string})=>x.chatId===target.id));
  assert.ok(eligibility.some((x:{chatId:string})=>x.chatId===sibling.id));
  const cancelled=await request({...pick,operation:'prepare'});assert.equal(cancelled.status,'confirmation-required');
  assert.equal(cancelled.title,marker);
  assert.deepEqual(await request({...pick,operation:'cancel',receiptId:cancelled.receiptId}),{status:'cancelled'});
  assert.deepEqual(await request({...pick,operation:'confirm',receiptId:cancelled.receiptId}),{status:'refused'});
  assert.equal(domainCalls,0);assert.equal(memoryCalls,0);
  const afterCancel=await readWorkspace();
  assert.equal(afterCancel.revision,initialView.revision);
  assert.deepEqual(archiveIds(afterCancel),archiveIds(initialView));

  assert.deepEqual(api.prepare(actor,{...selection,chatId:bootstrap.id,archiveRevision:1}),{status:'refused'});
  lineage='referenced';assert.deepEqual(api.prepare(actor,{...selection,chatId:source.id,archiveRevision:1}),{status:'refused'});
  lineage='unknown';assert.deepEqual(api.prepare(actor,selection),{status:'refused'});
  lineage='leaf';canErase=false;assert.deepEqual(api.prepare(actor,selection),{status:'refused'});canErase=true;
  const grant=await request({...pick,operation:'prepare'});assert.equal(grant.status,'confirmation-required');
  assert.equal(grant.title,marker);
  const confirmed={...pick,operation:'confirm',receiptId:grant.receiptId};
  assert.deepEqual(await request({...confirmed,chatId:sibling.id,archiveRevision:siblingArchive.revision}),{status:'refused'});
  lineageVersion='fixture.leaf.2';assert.deepEqual(await request(confirmed),{status:'refused'});
  lineageVersion='fixture.leaf.1';
  assert.deepEqual(await request(confirmed),{status:'deleting'});
  const waiting=await nextProjection();
  assert.ok(waiting.revision>initialView.revision);
  assert.ok(!archiveIds(waiting).has(target.id),'a durable pending fence hides unsafe read/restore');
  assert.ok(archiveIds(waiting).has(sibling.id));
  const stillStored=new DatabaseSync(workspacePath,{readOnly:true});
  try{assert.ok(stillStored.prepare('SELECT 1 FROM tori_work_session WHERE id=?').get(target.id),'deleting is not physical completion');}
  finally{stillStored.close();}
  assert.deepEqual(archiveIds(await readWorkspace()),archiveIds(waiting));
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
  assert.deepEqual(await request(confirmed),{status:'deleted'});
  const committed=await nextProjection();
  assert.ok(committed.revision>waiting.revision);
  const expected=new Set(archiveIds(initialView));expected.delete(target.id);
  assert.deepEqual(archiveIds(committed),expected);
  assert.deepEqual(archiveIds(await readWorkspace()),expected);
  assert.equal(domainCalls,2);assert.equal(memoryCalls,1);assert.equal(changes,2);
  assert.equal(await stores.turns.getTurn(record.turnId),undefined);
  assert.ok(await stores.turns.getTurn('sibling-turn'));
  assert.equal(hasCanary(workspacePath),false);
  assert.equal(hasCanary(memoryPath),false);
  assert.equal(hasCanary(join(base,'control.sqlite')),false);
  assert.ok(workspace.listSessions(actor,personal.id).some(x=>x.id===sibling.id));
  assert.deepEqual((await journal.listDeletionIntents())[0]?.receipts.map(x=>x.step),['application-domain','memory-store']);
 }finally{await reader.cancel().catch(()=>{});await local.close();journal.close();c.close();workspace.close();await mastra.close();}
});
