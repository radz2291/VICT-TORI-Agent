import assert from 'node:assert/strict';
import {spawn,execFileSync} from 'node:child_process';
import {once} from 'node:events';
import {createHash} from 'node:crypto';
import {lstat,readFile,readdir,realpath,unlink,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {createInterface} from 'node:readline';
import {pathToFileURL} from 'node:url';
import {DatabaseSync} from 'node:sqlite';
const root=String.raw`X:\ReviewFixture\Tori-Isolated\Tori-SIWC-Synthetic-Gate`;
const parent=String.raw`X:\ReviewFixture\Tori-Isolated`;
const git=String.raw`X:\ReviewFixture\TrustedGit\git.exe`;
const source='d9cc749ccac1318653d26eb6e5f2349945fe7633';
const tree='d0d4ced915c4d2096ce57630acb4a0abeb6c00e0';
const node=join(parent,'portable-node','node-v24.24.0-win-x64','node.exe');
const hash=b=>createHash('sha256').update(b).digest('hex');
const sys=String.raw`C:\WINDOWS`;
const childTemp=join(root,'runtime-temp');
const blank=join(root,'empty.gitconfig');
const env={SystemRoot:sys,WINDIR:sys,SystemDrive:'C:',COMPUTERNAME:'REPLACE-WITH-ISOLATED-MACHINE',
  PATH:[join(sys,'System32'),sys].join(';'),TEMP:childTemp,TMP:childTemp,TMPDIR:childTemp,
  HOME:childTemp,USERPROFILE:childTemp,APPDATA:childTemp,LOCALAPPDATA:childTemp,
  GIT_CONFIG_NOSYSTEM:'1',GIT_CONFIG_GLOBAL:blank,GIT_CONFIG_SYSTEM:blank,GIT_OPTIONAL_LOCKS:'0',GIT_TERMINAL_PROMPT:'0',GIT_ALLOW_PROTOCOL:'',GIT_NO_LAZY_FETCH:'1',
  NPM_CONFIG_CACHE:join(parent,'cache'),NPM_CONFIG_OFFLINE:'true',NPM_CONFIG_UPDATE_NOTIFIER:'false'};
const keyName='workspace-key.dpapi',idName='chatgpt-plan-host-identity.sqlite';
const onlyLoopback=url=>{assert(url.protocol==='http:'&&url.hostname==='127.0.0.1');return url;};
const regular=async p=>{const s=await lstat(p);assert(s.isFile()&&!s.isSymbolicLink()&&s.nlink===1&&await realpath(p)===p);return s;};
const present=async p=>!!await lstat(p).catch(e=>e.code==='ENOENT'?undefined:Promise.reject(e));
async function main(){
 assert.equal(process.platform,'win32');assert.equal(process.version,'v24.24.0');assert.equal(process.env.COMPUTERNAME,'REPLACE-WITH-ISOLATED-MACHINE');
 assert(Object.keys(process.env).every(k=>Object.hasOwn(env,k)||Object.keys(env).map(x=>x.toLowerCase()).includes(k.toLowerCase())));
 assert.equal(await realpath(root),root);assert.equal(await realpath(process.execPath),node);assert.equal(await realpath(git),git);
 assert.equal(hash(await readFile(node)),'48d1892809ac34d21aed7b21b3fbf6d6a4273b34a6637215e02f2d8fcefcb38e');
 assert.equal(hash(await readFile(git)),'9c75f3f41eb5686bacde4b7c4fdfcd7970e8b699ee05c8d7a0cc9c8a7ddaffe8');
 const preload=join(root,'stock-cold-fixture-no-egress.mjs');assert.equal(hash(await readFile(preload)), 'e0bf8d65ee61f33b0c5a65adad12a13103c7684d33a81bb831d924ee3eba6bb3');
 const app=join(root,'siwc-synthetic-source','checkout');
 assert.equal(await realpath(app),app);
 const rev=(...args)=>execFileSync(git,args,{cwd:app,env,encoding:'utf8',stdio:['ignore','pipe','pipe'],windowsHide:true}).trim();
 assert.equal(rev('rev-parse','HEAD'),source);assert.equal(rev('rev-parse','HEAD^{tree}'),tree);
 assert.equal(rev('status','--porcelain','--untracked-files=no'),'');
 assert.equal(hash(await readFile(join(app,'package-lock.json'))),'2eda000f5c8ccdbb2730ccb57c2b9bee1cf32d6136c14c4ddc2bc9f8ab3a68fa');
 assert.equal(hash(await readFile(join(app,'vendor','r0','framework-package-receipt.json'))),'2b5d861e08249a4763099ab07af14248204378cca0f09e0952e6f766a2a871f0');
 const assetsDirectory=join(app,'var','browser-build');
 const receiptBytes=await readFile(join(root,'windows-app-build-receipt.json'));
 assert.equal(hash(receiptBytes),'302d73f6c784067f416076b232b6255f25460005e3f5a891312f79c73113b768');
 for(const [key,value] of Object.entries(JSON.parse(receiptBytes).HTMLAndAssets)){
   assert(/^(index\.html|assets\/[A-Za-z0-9._-]+)$/.test(key));
   assert.equal(hash(await readFile(join(assetsDirectory,key))),value);
 }
 const physical=JSON.parse(execFileSync(node,['scripts/verify-mcp-pilot-package-set.mjs','--installed'],{cwd:app,env,encoding:'utf8',stdio:['ignore','pipe','pipe'],windowsHide:true}));
 assert(physical.installed&&physical.physicalRegistryCore.verified===2555&&physical.physicalRegistryCore.owners===7);
 assert.equal(physical.packageSetDigest,'sha256:f8a4fea838730f312ce680163979beee55dc84255ce8bc05d5c9118683b8b023');
 const workRoot=join(root,'siwc-synthetic-enrollment'),workspaceDirectory=join(workRoot,'workspace'),settings=join(workRoot,'settings.json');
 assert.equal(await realpath(workRoot),workRoot);assert.equal(await realpath(workspaceDirectory),workspaceDirectory);
 await regular(settings);
 const key=join(workspaceDirectory,keyName),db=join(workspaceDirectory,idName);
 const parsed=JSON.parse(await readFile(settings,'utf8'));
 assert.deepEqual(parsed,{workspaceDirectory,vaultKeyFile:key,vaultKeyProtection:'windows-dpapi',assetsDirectory});
 assert.deepEqual((await readdir(workspaceDirectory)).sort(),[idName,keyName]);
 const keyStat=await regular(key);assert(keyStat.size>=64&&keyStat.size<=4096);
 const keyBytes=await readFile(key);
 const {readWindowsDpapiVaultKey}=await import(pathToFileURL(join(app,'src','host','windows-dpapi-vault-key.ts')).href);
 const opened=readWindowsDpapiVaultKey(workspaceDirectory,key);
 try{assert.equal(opened.length,32);}finally{opened.fill(0);}
 const {readChatGptPlanHostId}=await import(pathToFileURL(join(app,'src','host','chatgpt-plan-host-id.ts')).href);
 const stableId=readChatGptPlanHostId(workspaceDirectory);assert(stableId);
 await regular(db);const held=await readFile(db);
 const noSidecars=async()=>{for(const suffix of ['-wal','-shm','-journal'])assert.equal(await present(db+suffix),false);};
 async function boot(expectPlan){
  const child=spawn(node,['--disable-warning=ExperimentalWarning','--import',pathToFileURL(preload).href,'scripts/launch-local.mts',settings],
    {cwd:app,env,stdio:['ignore','pipe','pipe','ipc'],windowsHide:true});
  child.stderr.resume();
  const exited=once(child,'exit'),lines=createInterface({input:child.stdout});
  const timeout=setTimeout(()=>child.kill(),40000);timeout.unref();
  try{
    const first=await Promise.race([once(lines,'line').then(([line])=>line),exited.then(()=>{throw Error('Stock launch refused');})]);
    const bootstrap=onlyLoopback(new URL(JSON.parse(first).bootstrap));
    const read=(url,headers)=>fetch(onlyLoopback(new URL(url,bootstrap)),{headers,redirect:'manual',signal:AbortSignal.timeout(5000)});
    assert.equal((await read('/api/workspace')).status,401);
    const issued=await read(bootstrap);assert.equal(issued.status,303);
    const cookie=issued.headers.get('set-cookie')?.split(';')[0];assert(cookie);
    assert.equal((await read(bootstrap)).status,401);
    const settingsResult=await read('/api/environment/connections',{cookie});
    assert.equal(settingsResult.status,200);
    const body=await settingsResult.json();
    assert.deepEqual(body.connections,[]);
    assert.equal(body.canSignIn===true,expectPlan);
    return {stockBootstrapOneUse:true,anonymousRefused:true,providerConnections:0,planSignInEligible:expectPlan};
  }finally{
    clearTimeout(timeout);lines.close();
    if(child.exitCode===null&&child.signalCode===null){
      if(child.connected)child.send('fixture-stop');else child.kill();
      const stop=setTimeout(()=>child.kill(),10000);
      try{const [code]=await exited;assert.equal(code,0);}finally{clearTimeout(stop);}
    }
  }
 }
 const first=await boot(true);assert.equal(readChatGptPlanHostId(workspaceDirectory),stableId);await noSidecars();
 const cold=await boot(true);assert.equal(readChatGptPlanHostId(workspaceDirectory),stableId);assert.deepEqual(await readFile(db),held);await noSidecars();
 let result;
 try{
  await regular(db);await unlink(db);
  const missing=await boot(false);assert.equal(await present(db),false);assert.equal(readChatGptPlanHostId(workspaceDirectory),undefined);await noSidecars();
  const corrupt=Buffer.from('fictional-invalid-identity');
  await writeFile(db,corrupt,{flag:'wx',mode:0o600});
  const corruptResult=await boot(false);assert.deepEqual(await readFile(db),corrupt);assert.equal(readChatGptPlanHostId(workspaceDirectory),undefined);await noSidecars();
  await regular(db);await unlink(db);
  await writeFile(db,held,{flag:'wx',mode:0o600});
  const makeWal=new DatabaseSync(db);try{makeWal.exec('PRAGMA journal_mode=WAL;');}finally{makeWal.close();}
  const wal=await readFile(db);assert.deepEqual([...wal.subarray(18,20)],[2,2]);await noSidecars();
  const walResult=await boot(false);assert.deepEqual(await readFile(db),wal);assert.equal(readChatGptPlanHostId(workspaceDirectory),undefined);await noSidecars();
  result={source,tree,nativeWindowsStock:true,dpapiCiphertextOnly:true,keyBytes:keyBytes.length,
    first,cold,hostIdentitySurvivedCold:true,missing:{...missing,noRegeneration:true},corrupt:{...corruptResult,unchanged:true},
    wal:{...walResult,noSidecars:true,unchanged:true},providerRequests:'BLOCKED',browser:'NOT RUN',accounts:'NOT USED'};
 }finally{
  await noSidecars();
  if(await present(db)){await regular(db);await unlink(db);}
  await writeFile(db,held,{flag:'wx',mode:0o600});
  assert.equal(readChatGptPlanHostId(workspaceDirectory),stableId);
  assert.deepEqual(await readFile(key),keyBytes);
 }
 assert(result);
 console.log(JSON.stringify({...result,identityRestoredByteExact:true}));
}
try{await main();}catch(error){
 console.error('Native isolated SIWC stock fixture refused. No bootstrap or provider data logged.');
 // Only source line metadata, never assertion payloads or provider/HTTP bodies.
 const local=String(error?.stack??'').split('\n').filter(x=>x.includes('stock-cold-siwc-synthetic.mjs:')).slice(0,2);
 console.error(local.join('\n'));process.exitCode=1;
}