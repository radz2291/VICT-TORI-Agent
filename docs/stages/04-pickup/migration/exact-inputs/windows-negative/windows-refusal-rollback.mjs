/** Refusal/backout test only; no install, migration commit, live provider or existing profile. */
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {cp,lstat,mkdir,mkdtemp,readFile,readdir,realpath,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {isAbsolute,join,relative,sep} from 'node:path';
import {pathToFileURL} from 'node:url';
import {DatabaseSync} from 'node:sqlite';

const PIN={
 old:{head:'3834a9e4fcbbddf8735d827e45c17752a6b422a9',tree:'aec2cb34f8883ed9b5d10ed9a49d8f64cc99ad8c',
   lock:'22286e811da343f5309510204eb41c82a9b44ecfd0f32c49459795c2d839e557',framework:'d74957360bbae63a1b2586be11449060119b3003',release:'v1_e629c0cb751c4ef83a8657a685b50b641c0000cc9cead32d839ca864013909ae'},
 target:{head:'61768fcb49afe139b66965b5b2a5948a5ce38960',tree:'01469fa386b065367f5728b25915d96d9779f8f1',
   lock:'2eda000f5c8ccdbb2730ccb57c2b9bee1cf32d6136c14c4ddc2bc9f8ab3a68fa',framework:'d50b737445154d596bd32263366839df4e14cbf8',refusal:'TORI_EXTENSION_SELECTION_UNVERIFIED'},
};
const args=process.argv.slice(2);
if(args[0]==='--describe'&&args.length===1){console.log(JSON.stringify({pins:PIN,run:false},null,2));process.exit(0);}
assert.equal(process.platform,'win32','runner accepts Windows only');
assert.deepEqual(args.slice(0,1),['--run-fresh-fixture']);
assert.equal(args.length,7,'--run-fresh-fixture OLD_ROOT OLD_ASSETS OLD_INDEX_SHA TARGET_ROOT TARGET_ASSETS TARGET_INDEX_SHA');
assert.equal(process.versions.node,'24.24.0');
const digest=b=>createHash('sha256').update(b).digest('hex');
function isInside(root,path){
 const rel=relative(root,path);
 return !!rel&&!isAbsolute(rel)&&rel!=='..'&&!rel.startsWith('..'+sep);
}
async function requireExact(sourceArg, assetsArg, htmlSha, pin){
 assert(/^[a-f0-9]{64}$/.test(htmlSha));
 const source=await realpath(sourceArg),assets=await realpath(assetsArg);
 const git=(...a)=>execFileSync('git',['--no-optional-locks','-C',source,...a],{encoding:'utf8',windowsHide:true}).trim();
 assert.equal(git('rev-parse','HEAD'),pin.head);
 assert.equal(git('rev-parse','HEAD^{tree}'),pin.tree);
 assert.equal(git('status','--porcelain'),'','exact tracked source');
 assert.equal(digest(await readFile(join(source,'package-lock.json'))),pin.lock);
 const app=JSON.parse(await readFile(join(source,'vendor/r0/manifest.json'),'utf8'));
 assert.equal(app.frameworkBuildCommit,pin.framework);
 const stock=join(assets,'index.html');
 assert((await lstat(stock)).isFile()&&await realpath(stock)===stock);
 assert.equal(digest(await readFile(stock)),htmlSha);
 // This executes only the pinned app's independent physical-package verifier. No npm or install.
 const cmd=execFileSync(process.execPath,[join(source,'scripts/verify-r0-package-set.mjs'),'--installed'],
   {cwd:source,encoding:'utf8',windowsHide:true,timeout:120000,maxBuffer:2*1024*1024});
 const packageReceipt=JSON.parse(cmd.trim());
 assert.equal(packageReceipt.frameworkBuildCommit,pin.framework);
 assert.equal(packageReceipt.installed,true);
 return {source,assets,htmlSha,pin};
}
const old=await requireExact(...args.slice(1,4),PIN.old);
const target=await requireExact(...args.slice(4,7),PIN.target);
assert.notEqual(old.source,target.source);
const root=await mkdtemp(join(await realpath(tmpdir()),'tori-win-refusal-'));
const ensure=p=>assert(isInside(root,p),'fixture-only paths');
const savedFetch=globalThis.fetch;
let deniedOutbound=0;
globalThis.fetch=(input,...rest)=>{
 const u=new URL(input instanceof Request?input.url:String(input));
 if(u.protocol!=='http:'||u.hostname!=='127.0.0.1'){deniedOutbound++;throw Error('FIXTURE_OUTBOUND_REFUSED');}
 return savedFetch(input,...rest);
};
let started;
async function snapshot(directory){
 ensure(directory);
 const rows=[];
 async function walk(current,prefix=''){
   for(const ent of (await readdir(current,{withFileTypes:true})).sort((a,b)=>a.name.localeCompare(b.name))){
     const file=join(current,ent.name), stat=await lstat(file);
     assert(!stat.isSymbolicLink()&&await realpath(file)===file,'symlink/junction or redirected path');
     if(ent.isDirectory())await walk(file,prefix+ent.name+'/');
     else {
       assert(ent.isFile()&&stat.isFile()&&stat.size<=64*1024*1024);
       const bytes=await readFile(file);
       rows.push([prefix+ent.name,bytes.length,digest(bytes)]);
     }
   }
 }
 await walk(directory);
 return rows;
}
function readSelection(dir){
 ensure(dir);
 const db=new DatabaseSync(join(dir,'extension-releases.sqlite'),{readOnly:true});
 try{
  return {...db.prepare(`SELECT s.selection_revision AS occurrence,s.release_version AS release,r.content_hash AS digest
    FROM vict_release_selection s JOIN vict_release r ON r.release_version=s.release_version
    ORDER BY s.selection_revision DESC LIMIT 1`).get()};
 }finally{db.close();}
}
async function launcher(build,where,keyfile){
 ensure(where);ensure(keyfile);
 assert.equal(await realpath(where),where);
 const {startStandardLocalHost}=await import(pathToFileURL(join(build.source,'src/host/standard-local-host.ts')).href);
 // Exact ordinary source launcher seam with canonical generated settings; no fixture adapters.
 return startStandardLocalHost({settings:{workspaceDirectory:where,vaultKeyFile:keyfile,assetsDirectory:build.assets}});
}
async function ordinary(build,where,keyfile){
 const host=await launcher(build,where,keyfile);started=host;
 const u=new URL(host.server.bootstrapUrl);
 assert.equal(u.protocol,'http:');assert.equal(u.hostname,'127.0.0.1');
 const send=(url,init={})=>fetch(url,{...init,signal:AbortSignal.timeout(15000),redirect:'manual'});
 const auth=await send(u);
 assert.equal(auth.status,303);
 const token=auth.headers.getSetCookie()[0].split(';')[0];
 const home=new URL(auth.headers.get('location'),u);assert.equal(home.origin,u.origin);
 const page=await send(home,{headers:{cookie:token}});assert.equal(page.status,200);
 assert.equal(digest(Buffer.from(await page.arrayBuffer())),build.htmlSha);
 assert.equal((await send(u)).status,401,'single-use bootstrap');
 const ask=async(path,body)=>{
   const r=await send(u.origin+path,{headers:{cookie:token,origin:u.origin,'content-type':'application/json'},
     ...(body?{method:'POST',body:JSON.stringify(body)}:{})});
   assert.equal(r.status,200,'ordinary fixture request '+path.split('?')[0]);
   return r.json();
 };
 const filePayload=async(sessionId,row)=>{
   const q=new URLSearchParams({sessionId,fileId:row.fileId,revision:row.revision});
   const r=await send(u.origin+'/api/environment/files/download?'+q,{headers:{cookie:token}});
   assert.equal(r.status,200);
   return r.text();
 };
 return {ask,filePayload,async close(){await host.close();started=undefined;}};
}
try{
 const base=join(root,'old-original'),attempt=join(root,'target-refusal'),backout=join(root,'old-untouched-backout');
 await mkdir(base);
 const {openWindowsQualificationWorkspace}=await import(pathToFileURL(join(old.source,'src/host/windows-qualification-workspace.ts')).href);
 const dpapi=openWindowsQualificationWorkspace(root,'fictional-key-seal');ensure(dpapi.directory);
 const keyfile=join(root,'fixture-only-launch-key.bin');
 try{await writeFile(keyfile,dpapi.key,{flag:'wx'});}
 finally{dpapi.key.fill(0);}
 const title='Fictional Windows rollback checkpoint', payload='Fictional immutable Windows rollback payload.';
 const a=await ordinary(old,base,keyfile);
 const {ask}=a;
 assert.equal((await ask('/api/environment/connections')).connections.length,0);
 const ui=await ask('/api/environment/extensions');
 const prepared=await ask('/api/environment/extensions',{kind:'prepare',action:'enable',extensionId:'tori.scene-review',expectedRevision:ui.revision});
 assert.equal(prepared.candidate.extensionId,'tori.scene-review');
 assert.equal(prepared.candidate.releaseVersion,PIN.old.release);
 await ask('/api/environment/extensions',{kind:'approve',candidateId:prepared.candidate.id,expectedRevision:prepared.revision});
 const view=await ask('/api/workspace');
 const originalChat=view.chatManagement.find(x=>x.id===view.sessionId);
 assert(originalChat);
 await ask('/api/workspace',{action:'manage-conversation',operation:'rename',sessionId:view.sessionId,expectedRevision:originalChat.revision,title});
 const {file}=await ask('/api/environment/files',{sessionId:view.sessionId,operation:'upload',name:'Windows-rollback.txt',text:payload});
 assert.equal(await a.filePayload(view.sessionId,file),payload);
 await a.close();
 const nativeSelection=readSelection(base);
 assert.equal(nativeSelection.occurrence,1);
 assert.equal(nativeSelection.release,PIN.old.release);
 const inventory=await snapshot(base);assert(inventory.length>0);
 const keyInventory=await snapshot(dpapi.directory), launchKeyHash=digest(await readFile(keyfile));
 for(const incoming of [attempt,backout]){
   ensure(incoming);
   await cp(base,incoming,{recursive:true,errorOnExist:true,force:false,verbatimSymlinks:true});
   assert.deepEqual(await snapshot(incoming),inventory,'exact clone prior to any target access');
 }
 let exactRefusal=false, unexpected;
 try{
   unexpected=await launcher(target,attempt,keyfile);
 }catch(e){
   if(!(e instanceof Error)||e.message!==PIN.target.refusal)throw e;
   exactRefusal=true;
 }
 if(unexpected)await unexpected.close();
 assert(exactRefusal,'unexpected target launch; no refusal result, never migrate this clone');
 assert.equal(deniedOutbound,0);
 // Do not require byte equality of the discarded target clone: startup may write bookkeeping
 // before refusing. The original and independent backout have not been touched by target.
 assert.deepEqual(await snapshot(base),inventory);
 assert.deepEqual(await snapshot(backout),inventory);
 const r=await ordinary(old,backout,keyfile);
 const reopened=await r.ask('/api/workspace');
 assert.equal(reopened.sessionId,view.sessionId);
 assert.equal(reopened.chatManagement.find(x=>x.id===reopened.sessionId)?.title,title);
 assert.equal(await r.filePayload(reopened.sessionId,file),payload);
 assert.equal((await r.ask('/api/environment/connections')).connections.length,0);
 await r.close();
 assert.deepEqual(readSelection(backout),nativeSelection);
 assert.deepEqual(await snapshot(base),inventory);
 assert.deepEqual(await snapshot(dpapi.directory),keyInventory);
 assert.equal(digest(await readFile(keyfile)),launchKeyHash);
 assert.equal(deniedOutbound,0);
 console.log(JSON.stringify({result:'PASS_WINDOWS_SYNTHETIC_TARGET_REFUSAL_ALPHA_BACKOUT',old:PIN.old.head,target:PIN.target.head,
   refusal:PIN.target.refusal,exactOldSelectionPreserved:true,fixtureFileRevisionReadBack:true,originalBytesUnchanged:true,
   currentWindowsUserDpapiUsedForFictionalKey:true,noProviderConnections:true,noExternalFetch:true,actualMigration:false},null,2));
}finally{
 globalThis.fetch=savedFetch;
 if(started)await started.close();
 await rm(root,{recursive:true,force:true});
}
