import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {dirname,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {setTimeout as later} from 'node:timers/promises';
import test from 'node:test';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {existsSync,readFileSync} from 'node:fs';
import {join} from 'node:path';
import {createDisposableBranchTreeReviewDirectory,startDisposableBranchTreeReview} from '../../src/host/dedicated-branch-tree-launcher.ts';



const startChild=async(assets:string,directory?:string)=>{
 const args=['--disable-warning=ExperimentalWarning','--experimental-strip-types',
   fileURLToPath(new URL('../../scripts/preview-disposable-branch-tree.mts',import.meta.url)),
   directory?'--resume-disposable':'--fresh-disposable',assets,...(directory?[directory]:[])];
 const child=spawn(process.execPath,args,{stdio:['ignore','pipe','pipe'],windowsHide:true});
 const exit=once(child,'exit');
 let stdout='',stderr='';
 child.stderr.setEncoding('utf8').on('data',part=>{stderr=(stderr+part).slice(-1400);});
 const starting=new Promise<{directory:string;bootstrap:string}>((resolve,reject)=>{
   child.stdout.setEncoding('utf8').on('data',part=>{
     stdout+=part;
     for(const line of stdout.split('\n').slice(0,-1)){
       try{const value=JSON.parse(line);if(value.directory&&value.bootstrap)resolve(value);}catch{/* native diagnostic */ }
     }
     stdout=stdout.slice(stdout.lastIndexOf('\n')+1);
   });
   child.once('error',reject);
   child.once('exit',code=>reject(Error('Generated owner host stopped before boot: '+code+' '+stderr)));
 });
 let ready:Awaited<typeof starting>;
 let timer:ReturnType<typeof setTimeout>|undefined;
 try{ready=await Promise.race([starting,new Promise<never>((_,reject)=>{timer=setTimeout(()=>reject(Error('Generated owner host boot timeout')),30_000);})]);}
 catch(error){if(child.exitCode===null&&child.signalCode===null)child.kill('SIGKILL');throw error;}
 finally{if(timer)clearTimeout(timer);}
 return {...ready,pid:child.pid,
   async stop(){if(child.exitCode===null&&child.signalCode===null){assert.equal(child.kill('SIGKILL'),true);await exit;}},
 };
};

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
 const assets=resolve(dirname(fileURLToPath(import.meta.url)),'../..');
 let app=await startChild(assets),api=await client(app.bootstrap);
 const firstPid=app.pid,directory=app.directory;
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
 const edit=async(view:Awaited<ReturnType<typeof send>>,priorText:string,text:string)=>{
  const prior=view.messages.find((m:{role:string;text:string})=>m.role==='user'&&m.text===priorText);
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
  await send('Generated target root material.');
  let view=await send('Generated target root later material.');
  view=await edit(view,'Generated target root later material.','Generated target first edit.');
  view=await send('Generated target branch material.');
  view=await edit(view,'Generated target branch material.','Generated target nested edit.');
  assert.ok(view.messages.some((m:{text:string})=>m.text==='Generated target root material.'));
  view=await edit(view,'Generated target root material.','Generated target inherited edit.');
  assert.equal(view.sessionId,target);
  assert.ok(view.messages.some((m:{text:string})=>m.text==='Generated target inherited edit.'));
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
  await app.stop();
  app=await startChild(assets,directory);
  assert.notEqual(app.pid,firstPid);
  api=await client(app.bootstrap);
  assert.equal((await api.view()).archiveDeletionRecovered,1);
  assert.deepEqual(await api.remove({...selection,operation:'confirm',receiptId:prepared.receiptId}),{status:'deleted'});
  const after=await api.view({action:'select-session',id:keep});
  assert.deepEqual(after.messages,sibling);
  assert.ok(!after.chatManagement.some((m:{id:string})=>m.id===target));
 }finally{await app.stop();}
 const owned=join(directory,'mastra','mastra-conversation-tree-guarded.review.db');
 const closedFiles=[owned,owned+'-wal',owned+'-shm'].filter(p=>existsSync(p)).map(p=>readFileSync(p));
 for(const text of ['Generated target root material.','Generated target root later material.','Generated target first edit.','Generated target branch material.','Generated target nested edit.','Generated target inherited edit.'])
  assert.ok(closedFiles.every(file=>!file.includes(Buffer.from(text))));
 assert.ok(closedFiles.some(file=>file.includes(Buffer.from('Generated sibling remains exact.'))));
});

test('development-GLM mode is opt-in, separate from synthetic and rejects missing/invalid credential without dispatch',async()=>{
 const assets=resolve(dirname(fileURLToPath(import.meta.url)),'../..');
 const directory=createDisposableBranchTreeReviewDirectory('glm-development');
 let reads=0;
 await assert.rejects(startDisposableBranchTreeReview(directory,assets,{
  mode:'synthetic',readDevelopmentCredential:async()=>{reads++;return 'not-a-key';},
 }));
 assert.equal(reads,0);
 await assert.rejects(startDisposableBranchTreeReview(directory,assets,{
  mode:'glm-development',readDevelopmentCredential:async()=>{reads++;return 'not-a-key';},
 }));
 // Catalog/admission must reach the one authorized startup credential read;
 // invalid shape is rejected before Provider Settings can prepare a call.
 assert.equal(reads,1);
});
