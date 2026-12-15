import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawn } from 'node:child_process';
import { once } from 'node:events';

const [hostRoot,expectedWorker,expectedSource]=process.argv.slice(2);
assert(hostRoot&&/^[a-f0-9]{64}$/.test(expectedWorker??''));
const source=await realpath(join(hostRoot,'src/host/scoped-text-files.ts'));

const bin=fileURLToPath(new URL('./worker',import.meta.url));
const hash=b=>createHash('sha256').update(b).digest('hex');
assert.equal(hash(await readFile(bin)),expectedWorker,'exact trusted disposable worker pin');
assert.equal(hash(await readFile(source)),expectedSource,'exact native host source pin');
const {openScopedTextFiles}=await import(pathToFileURL(source).href);
const root=await mkdtemp(join(tmpdir(),'fictional-native-csv-'));
const csv=Buffer.from('name,amount\nAPPLE,1.25\nPEAR,2.00\n');
const expected=Buffer.from('count,total_cents\n2,325\n');
const scope=Object.freeze({ownerId:'fixture-owner',workspaceId:randomUUID(),conversationId:randomUUID()});
const fixturePolicy=(candidate,op)=>Object.keys(scope).every(k=>scope[k]===candidate[k])&&['read','upload'].includes(op);
let store,starts=0,released=0;
const run=async (request,ref,{stop=false}={})=>{
 const snapshot=await store.download(request,ref,'current');
 assert(snapshot.metadata.name.endsWith('.csv')&&snapshot.bytes.byteLength<=4096);
 assert.equal(snapshot.metadata.sha256,hash(snapshot.bytes),'scoped content hash differs');
 assert.deepEqual(snapshot.bytes,csv);
 if(request.signal?.aborted)return;
 const sandbox=await mkdtemp(join(root,'trial-'));
 const cwd=join(sandbox,'work'),peer=join(sandbox,'peer');
 await mkdir(cwd);await mkdir(peer);
 await writeFile(join(peer,'hidden.txt'),'Fictional test sibling');
 starts++;
 const child=spawn(bin,['3','4','5'],{cwd,env:{},stdio:['ignore','ignore','ignore','pipe','pipe','pipe']});
 const completed=once(child,'close');
 const cap=setTimeout(()=>child.kill('SIGKILL'),2000);
 const cancel=()=>child.kill('SIGTERM');
 request.signal?.addEventListener('abort',cancel,{once:true});
 if(request.signal?.aborted)cancel();
 const out=[];
 let bytes=0;
 child.stdio[3].on('error',()=>{}); // Abort can close the scoped input pipe.
 child.stdio[4].on('data',b=>{bytes+=b.length;if(bytes>64)child.kill('SIGKILL');else out.push(b);});
 child.stdio[5].once('data',b=>{
   if(Buffer.compare(b,Buffer.from('R'))!==0){child.kill('SIGKILL');return;}
   if(stop)request.testStop?.(); // Fixture only. Production has no in-worker hook.
   else if(!request.signal?.aborted) child.stdio[3].end(snapshot.bytes);
 });
 try{
   const [exit,termination]=await completed;
   if(request.signal?.aborted){
     assert.equal(termination,'SIGTERM');
     assert.equal(bytes,0);
     return undefined;
   }
   assert.equal(exit,0);
   assert(Buffer.concat(out).equals(expected));
   // The positive output is an in-memory disposable fixture only; no app creation or durable publication.
   await store.download(request,ref,'current');
   if(request.signal?.aborted)return;
   released++;
   return Buffer.concat(out);
 }finally{
   clearTimeout(cap);request.signal?.removeEventListener('abort',cancel);
   if(child.exitCode===null&&child.signalCode===null){child.kill('SIGKILL');await completed.catch(()=>{});}
   await rm(sandbox,{force:true,recursive:true});
 }
};
try{
 store=await openScopedTextFiles(join(root,'native-store'),{maxBytes:4096});
 const request={scope,allow:fixturePolicy};
 const ref=await store.create(request,{name:'fictional.csv',bytes:csv,origin:'upload'});
 for(const [label,other,r] of [
   ['wrong actor',{...request,scope:{...scope,ownerId:'other-owner'}},ref],
   ['wrong workspace',{...request,scope:{...scope,workspaceId:randomUUID()}},ref],
   ['wrong conversation',{...request,scope:{...scope,conversationId:randomUUID()}},ref],
   ['wrong file',request,{fileId:randomUUID(),revision:ref.revision}],
   ['wrong revision',request,{fileId:ref.fileId,revision:randomUUID()}],
   ['revoked policy',{scope,allow:()=>false},ref],
 ]) await assert.rejects(run(other,r),e=>['DENIED','NOT_FOUND','CONFLICT'].includes(e.code),label);
 assert.equal(starts,0);
 const controller=new AbortController();
 assert.equal(await run({...request,signal:controller.signal,testStop:()=>controller.abort()},ref,{stop:true}),undefined);
 assert.equal(starts,1);assert.equal(released,0);
 assert.deepEqual(await run(request,ref),expected);
 assert.equal(starts,2);assert.equal(released,1);
 console.log(JSON.stringify({result:'PASS_SCOPE_TO_ISOLATED_FICTIONAL_WORKER',inputSha256:hash(csv),outputSha256:hash(expected),
   staticActionOnly:true,nativeSourceSha256:expectedSource,negativeStarts:0,stopBeforeRelease:true,scope:['actor','workspace','conversation','fileId','revision'],
   requiresNativeTurnAndBranchAuthority:true,durableArtifactWritten:false,ordinaryRegistration:false,windows:false},null,2));
}finally{
 await store?.close();
 await rm(root,{force:true,recursive:true});
}
