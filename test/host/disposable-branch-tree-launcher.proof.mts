import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {dirname,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {setTimeout as later} from 'node:timers/promises';
import test from 'node:test';
import {createDisposableBranchTreeReviewDirectory,startDisposableBranchTreeReview} from '../../src/host/dedicated-branch-tree-launcher.ts';

async function client(boot:string){
 const origin=new URL(boot).origin;
 const res=await fetch(boot,{redirect:'manual'});
 assert.equal(res.status,303);
 const cookie=res.headers.getSetCookie()[0]?.split(';')[0];
 assert.ok(cookie);
 const headers={origin,cookie,'content-type':'application/json'};
 const call=async(path:string,input?:object)=>{
   const response=await fetch(origin+path,{headers,...(input?{method:'POST',body:JSON.stringify(input)}:{})});
   const payload=await response.text();
   assert.equal(response.status,200,payload);return JSON.parse(payload);
 };
 return {view:(input?:object)=>call('/api/workspace',input),remove:(input?:object)=>call('/api/conversation-deletion',input),
  inspect:()=>call('/api/inspection/native')};
}

test('declared guarded archived tree: named Cancel, exact confirmation pending, restart settlement, sibling intact',async()=>{
 const directory=createDisposableBranchTreeReviewDirectory();
 const assets=resolve(dirname(fileURLToPath(import.meta.url)),'../..');
 let app=await startDisposableBranchTreeReview(directory,assets),api=await client(app.host.server.bootstrapUrl);
 const wait=async(previousId?:string)=>{
  for(let i=0;i<120;i++){
   const view=await api.view();
   if(view.run?.id!==previousId){
    if(view.run?.phase==='completed')return view;
    if(view.run?.phase==='failed')throw Error('generated offline run failed');
   }
   await later(35);
  }
  throw Error('bounded acceptance wait elapsed without completion');
 };
 const send=async(text:string)=>{
  const view=await api.view(),p=view.nativeConversation.projection;
  await api.view({action:'native-conversation',actionId:'tori.conversation.send',release:p.release,
    projectionRevision:p.revision,sessionId:p.sessionId,requestId:randomUUID(),text});
  return wait(view.run?.id);
 };
 const edit=async(view:Awaited<ReturnType<typeof send>>,text:string)=>{
  const prior=view.messages.find((m:{role:string})=>m.role==='user');
  assert.ok(prior);
  await api.view({action:'inline-version',sessionId:view.sessionId,projectionRevision:view.revision,
    release:view.nativeConversation.projection.release,operation:'save',messageId:prior.id,text,requestId:randomUUID()});
  return wait(view.run?.id);
 };
 try{
  const inspect=await api.inspect();
  assert.equal(inspect.deleteActionTrace?.state,'available');
  assert.equal(inspect.deleteOwnerCommand?.releaseVersion,inspect.selection.releaseVersion);
  assert.equal(inspect.deleteOwnerCommand?.resourceId,'tori.workspace.archived-conversation');
  assert.equal(inspect.deleteOwnerCommand?.execution,'governed-owner-command');
  const keep=(await api.view({action:'create-conversation'})).sessionId;
  const sibling=(await send('Generated sibling remains exact.')).messages;
  assert.ok(sibling.length>0);
  const target=(await api.view({action:'create-conversation'})).sessionId;
  assert.notEqual(target,keep);
  await api.view({action:'manage-conversation',operation:'rename',sessionId:target,expectedRevision:0,title:'Generated archived version tree'});
  let view=await send('Generated target root material.');
  view=await edit(view,'Generated target first edit.');
  view=await edit(view,'Generated target nested edit.');
  assert.equal(view.sessionId,target);
  assert.ok(view.messages.some((m:{text:string})=>m.text==='Generated target nested edit.'));
  await api.view({action:'manage-conversation',operation:'archive',sessionId:target,expectedRevision:1});
  const selection={chatId:target,archiveRevision:2};
  const available=await api.remove();
  assert.ok(available.eligible.some((m:{chatId:string})=>m.chatId===target));
  const first=await api.remove({...selection,operation:'prepare'});
  assert.equal(first.status,'confirmation-required');
  assert.equal(first.title,'Generated archived version tree');
  assert.deepEqual(await api.remove({...selection,operation:'cancel',receiptId:first.receiptId}),{status:'cancelled'});
  assert.ok((await api.view()).chatManagement.some((x:{id:string})=>x.id===target));
  assert.deepEqual(await api.remove({...selection,operation:'confirm',receiptId:first.receiptId}),{status:'refused'});
  const prepared=await api.remove({...selection,operation:'prepare'});
  assert.equal(prepared.status,'confirmation-required');
  assert.deepEqual(await api.remove({...selection,operation:'confirm',receiptId:prepared.receiptId}),{status:'deleting'});
  const pending=await api.view();
  assert.equal(pending.archiveDeletionRecovered,undefined);
  await app.close();
  app=await startDisposableBranchTreeReview(directory,assets);
  api=await client(app.host.server.bootstrapUrl);
  assert.equal((await api.view()).archiveDeletionRecovered,1);
  assert.deepEqual(await api.remove({...selection,operation:'confirm',receiptId:prepared.receiptId}),{status:'deleted'});
  const after=await api.view({action:'select-session',id:keep});
  assert.deepEqual(after.messages,sibling);
  assert.ok(!after.chatManagement.some((m:{id:string})=>m.id===target));
 }finally{await app.close();}
});
