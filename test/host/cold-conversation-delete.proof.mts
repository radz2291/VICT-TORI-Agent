import assert from 'node:assert/strict';
import { randomBytes,randomUUID } from 'node:crypto';
import { existsSync,mkdtempSync,readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { createDedicatedMastraStore,mastraResourceIdForActor } from '@victframework/mastra';
import { openOwnerConfiguredNativeConversation } from '../../src/host/native-fixture.ts';
import { openWorkspaceStore } from '../../src/workspace/store.ts';
import { eraseColdLocalConversationMemory } from '../../src/host/local-conversation-delete-maintenance.ts';

test('cold Mastra cleanup cannot touch a running real local host, then purges a single authorized disposable thread',async()=>{
 const directory=mkdtempSync(join(tmpdir(),'tori-cold-host-qualification-'));
 const actorId='tori.native.owner';
 const key=randomBytes(32);
 const foreground=()=>openOwnerConfiguredNativeConversation({directory,vaultKey:key,adapters:[],modeId:'chat-only',sharedConversation:true});
 let running=await foreground();
 const targetId=await running.createConversation!();
 const siblingId=await running.createConversation!();
 await running.close();
 const workspace=openWorkspaceStore(join(directory,'workspaces.sqlite'),{ownerActorId:actorId,sharedConversation:true});
 const actor={actorId};
 const ws=workspace.ensureDefaultWorkspace(actor);
 const target=workspace.resolveSession(actor,{workspaceId:ws.id,sessionId:targetId});
 const sibling=workspace.resolveSession(actor,{workspaceId:ws.id,sessionId:siblingId});
 assert.equal(workspace.readChatCreationOrigin(actor,{workspaceId:ws.id,sessionId:targetId}),'owner-created');
 workspace.close();
 const retention={messagesMaxAgeMs:60000,threadsMaxAgeMs:60000,spansMaxAgeMs:60000};
 const open=()=>createDedicatedMastraStore({dataDir:directory,retention});
 const seeded=await open();
 const databasePath=seeded.databasePath;
 const resourceId=mastraResourceIdForActor(actorId);
 const marker='cold-delete-owned-canary-'+randomUUID();
 try{
  const repo=await seeded.store.getStore('memory');assert.ok(repo);
  for(const session of [target,sibling]){
   const id=session.threadId,now=new Date(),title=id===target.threadId?marker:'keep-sibling';
   await repo.saveThread({thread:{id,resourceId,title,createdAt:now,updatedAt:now}});
   await repo.saveMessages({messages:[{id:randomUUID(),threadId:id,resourceId,role:'user',type:'text',createdAt:now,
    content:{format:2,parts:[{type:'text',text:title}]}}]});
  }
 }finally{await seeded.close();}
 const scope={actorId,conversationId:target.threadId.slice('vict-conv-'.length),intentId:'fixture-cold-intent'};
 let verifies=0;
 let fixtureAuthority=false;
 const invoke=()=>eraseColdLocalConversationMemory({directory,scope,retention,verifyFencedLeaf:value=>{
  assert.deepEqual(value,scope);verifies++;return fixtureAuthority;
 }});
 running=await foreground();
 try{
  fixtureAuthority=true;
  await assert.rejects(invoke(),/TORI_COLD_ERASURE_UNAVAILABLE/);
  assert.equal(verifies,0,'a running real host rejects before authorization or Mastra access');
 }finally{await running.close();}
 fixtureAuthority=false;
 await assert.rejects(invoke(),/TORI_COLD_ERASURE_UNAVAILABLE/);
 assert.equal(verifies,1);
 const canary=()=>['','-wal','-journal','-shm'].some(s=>existsSync(databasePath+s)&&readFileSync(databasePath+s).includes(Buffer.from(marker)));
 assert.equal(canary(),true);
 fixtureAuthority=true;
 assert.deepEqual(await invoke(),{deleted:true});
 assert.equal(canary(),false);
 assert.deepEqual(await invoke(),{deleted:false});
 const again=await open();
 try{
  const repo=await again.store.getStore('memory');assert.ok(repo);
  assert.equal(await repo.getThreadById({threadId:target.threadId,resourceId}),null);
  assert.equal((await repo.listMessages({threadId:sibling.threadId,resourceId})).messages.length,1);
 }finally{await again.close();key.fill(0);}
});
