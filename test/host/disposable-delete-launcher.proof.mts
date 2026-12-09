import assert from 'node:assert/strict';
import {dirname,join,resolve} from 'node:path';
import {existsSync,readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {setTimeout as delay} from 'node:timers/promises';
import test from 'node:test';
import {createDisposableDeletionHostDirectory,startDisposableDeletionHost} from '../../src/host/dedicated-deletion-launcher.ts';

async function client(boot:string){
 const origin=new URL(boot).origin;
 const res=await fetch(boot,{redirect:'manual'});
 assert.equal(res.status,303);
 const cookie=res.headers.get('set-cookie')!.split(';')[0]!;
 const headers={origin,cookie,'content-type':'application/json'};
 const call=async(path:string,input?:object)=>{
   const reply=await fetch(origin+path,{headers,...(input?{method:'POST',body:JSON.stringify(input)}:{})});
   assert.equal(reply.status,200,await reply.clone().text());
   return await reply.json();
 };
 return {workspace:(input?:object)=>call('/api/workspace',input),delete:(input?:object)=>call('/api/conversation-deletion',input)};
}

test('actual disposable owner host: named cancel, one confirmed pending chat, cold startup and exact sibling',async()=>{
 const directory=createDisposableDeletionHostDirectory();
 const assets=resolve(dirname(fileURLToPath(import.meta.url)),'../..');
 let app=await startDisposableDeletionHost(directory,assets);
 let c=await client(app.host.server.bootstrapUrl);
 let target:string,sibling:string;
 let siblingText:string[];
 try{
  let start=await c.workspace({action:'create-conversation'});
  sibling=start.sessionId;assert.ok(sibling);
  await c.workspace({action:'manage-conversation',operation:'rename',sessionId:sibling,expectedRevision:0,title:'Keep sibling'});
  const send=async(text:string)=>{
    const p=(await c.workspace()).nativeConversation.projection;
    await c.workspace({action:'native-conversation',actionId:'tori.conversation.send',release:p.release,
      projectionRevision:p.revision,sessionId:p.sessionId,requestId:crypto.randomUUID(),text});
    for(let i=0;i<80;i++){
      const view=await c.workspace();
      if(view.run?.phase==='completed')return view.messages.map((m:{text:string})=>m.text);
      if(view.run?.phase==='failed')throw Error('synthetic dispatch failed');
      await delay(25);
    }
    throw Error('synthetic dispatch did not complete');
  };
  siblingText=await send('Synthetic sibling content must be retained.');
  start=await c.workspace({action:'create-conversation'});
  target=start.sessionId;assert.ok(target);assert.notEqual(target,sibling);
  await c.workspace({action:'manage-conversation',operation:'rename',sessionId:target,expectedRevision:0,title:'Discard exact archived chat'});
  await send('Synthetic target material for scoped deletion.');
  await c.workspace({action:'manage-conversation',operation:'archive',sessionId:target,expectedRevision:1});
  const list=await c.delete();
  assert.ok(list.eligible.some((x:{chatId:string})=>x.chatId===target));
  assert.ok(!list.eligible.some((x:{chatId:string})=>x.chatId===sibling));
  const pick={chatId:target,archiveRevision:2};
  const prepared=await c.delete({...pick,operation:'prepare'});
  assert.equal(prepared.title,'Discard exact archived chat');assert.equal(prepared.status,'confirmation-required');
  assert.deepEqual(await c.delete({...pick,operation:'cancel',receiptId:prepared.receiptId}),{status:'cancelled'});
  assert.ok((await c.workspace()).chatManagement.some((x:{id:string})=>x.id===target));
  assert.deepEqual(await c.delete({...pick,operation:'confirm',receiptId:prepared.receiptId}),{status:'refused'});
  const again=await c.delete({...pick,operation:'prepare'});
  assert.deepEqual(await c.delete({...pick,operation:'confirm',receiptId:again.receiptId}),{status:'deleting'});
  const pending=await c.workspace();
  assert.ok(!pending.chatManagement.some((x:{id:string})=>x.id===target));
  assert.equal(pending.archiveDeletionRecovered,undefined);
  await app.close();
  app=await startDisposableDeletionHost(directory,assets);
  c=await client(app.host.server.bootstrapUrl);
  assert.equal((await c.workspace()).archiveDeletionRecovered,1);
  for(const path of [join(directory,'workspaces.sqlite'),join(directory,'mastra','mastra-store.db')]){
    for(const suffix of ['','-wal','-journal','-shm']){
      if(existsSync(path+suffix)){
        const file=readFileSync(path+suffix);
        assert.equal(file.includes(Buffer.from('Discard exact archived chat')),false);
        assert.equal(file.includes(Buffer.from('Synthetic target material for scoped deletion.')),false);
      }
    }
  }
  assert.deepEqual(await c.delete({...pick,operation:'confirm',receiptId:again.receiptId}),{status:'deleted'});
  assert.ok(!(await c.workspace()).chatManagement.some((x:{id:string})=>x.id===target));
  const final=await c.workspace({action:'select-session',id:sibling});
  assert.deepEqual(final.messages.map((m:{text:string})=>m.text),siblingText);
 }finally{await app.close();}
});
