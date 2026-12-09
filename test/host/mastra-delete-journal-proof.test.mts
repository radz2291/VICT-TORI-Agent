import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import {
  createDedicatedMastraStore, createGovernedMemoryDeletionPort, mastraResourceIdForActor,
  mastraThreadIdForConversation,
} from '@victframework/mastra';

test('installed Mastra leaf deletion is logical until tested SQLite maintenance clears its bytes', async (t) => {
  const directory=mkdtempSync(join(tmpdir(),'tori-mastra-erasure-proof-'));
  t.after(()=>{
    const resolved=realpathSync(directory);
    if(dirname(resolved)===realpathSync(tmpdir()) && basename(resolved).startsWith('tori-mastra-erasure-proof-')){
      try{rmSync(resolved,{recursive:true,force:true});}
      catch(error){if(process.platform!=='win32'||!['EPERM','EBUSY'].includes((error as NodeJS.ErrnoException).code??''))throw error;}
    }
  });
  const age=7*24*60*60*1000;
  const open=()=>createDedicatedMastraStore({dataDir:directory,retention:{threadsMaxAgeMs:age,messagesMaxAgeMs:age,spansMaxAgeMs:age}});
  const actorId='synthetic-owner';
  const resourceId=mastraResourceIdForActor(actorId);
  const target='vict-conv-'+randomUUID();
  const keep='vict-conv-'+randomUUID();
  const targetMarker='target-'+randomUUID();
  const keepMarker='keep-'+randomUUID();
  let databasePath='';
  function contains(marker:string){
    return ['','-wal','-journal','-shm'].some(suffix=>{
      const candidate=databasePath+suffix;
      return existsSync(candidate)&&readFileSync(candidate).includes(Buffer.from(marker));
    });
  }
  function maintenance(rebuild:boolean){
    const sqlite=new DatabaseSync(databasePath);
    try{
      sqlite.exec('PRAGMA busy_timeout=1500');
      assert.equal(sqlite.prepare('PRAGMA wal_checkpoint(TRUNCATE)').get()?.busy,0);
      if(rebuild){
        sqlite.exec('VACUUM');
        assert.equal(sqlite.prepare('PRAGMA wal_checkpoint(TRUNCATE)').get()?.busy,0);
      }
    }finally{sqlite.close();}
  }
  const seeded=await open();
  try{
    databasePath=seeded.databasePath;
    const domain=await seeded.store.getStore('memory');
    assert.ok(domain);
    for(const [id,marker] of [[target,targetMarker],[keep,keepMarker]] as const){
      const threadId=mastraThreadIdForConversation(id);
      const now=new Date();
      await domain.saveThread({thread:{id:threadId,resourceId,title:marker,metadata:{},createdAt:now,updatedAt:now}});
      await domain.saveMessages({messages:[{id:randomUUID(),threadId,resourceId,role:'user',type:'text',createdAt:now,
        content:{format:2,parts:[{type:'text',text:marker}]}}]});
      assert.equal((await domain.listMessages({threadId,resourceId})).messages.length,1);
    }
  }finally{await seeded.close();}
  maintenance(false);
  assert.ok(contains(targetMarker));
  assert.ok(contains(keepMarker));

  const active=await open();
  const assertVisible=async (store:Awaited<ReturnType<typeof open>>)=>{
    const domain=await store.store.getStore('memory');
    assert.ok(domain);
    const missing=mastraThreadIdForConversation(target);
    const unaffected=mastraThreadIdForConversation(keep);
    assert.equal(await domain.getThreadById({threadId:missing,resourceId}),null);
    assert.equal((await domain.listMessages({threadId:missing,resourceId})).messages.length,0);
    assert.equal((await domain.getThreadById({threadId:unaffected,resourceId}))?.title,keepMarker);
    assert.equal((await domain.listMessages({threadId:unaffected,resourceId})).messages.length,1);
  };
  try{
    const {deletionPort}=createGovernedMemoryDeletionPort({store:active.store,actorId});
    assert.deepEqual(await deletionPort.deleteConversationThread(target),{deleted:true});
    await assertVisible(active);
    assert.deepEqual(await deletionPort.deleteConversationThread(target),{deleted:false});
  }finally{await active.close();}
  const remainedBeforeMaintenance=contains(targetMarker);
  t.diagnostic('Marker remains before exclusive SQLite maintenance: '+remainedBeforeMaintenance);
  maintenance(true);
  assert.equal(contains(targetMarker),false);
  assert.equal(contains(keepMarker),true);
  const reopened=await open();
  try{await assertVisible(reopened);}finally{await reopened.close();}
  assert.equal(contains(targetMarker),false);
});
