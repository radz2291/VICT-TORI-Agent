import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createInterface } from 'node:readline/promises';
import { realpath, readFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createHash } from 'node:crypto';

const root=await realpath(fileURLToPath(new URL('./',import.meta.url)));
const expectedRoot=String.raw`X:\ReviewFixture\Tori-Isolated\Tori-SIWC-Synthetic-Gate`;
const expectedParent=String.raw`X:\ReviewFixture\Tori-Isolated`;
const trustedGit=String.raw`X:\ReviewFixture\TrustedGit\git.exe`;
const exactNode=join(expectedParent,'portable-node','node-v24.24.0-win-x64','node.exe');
const hash=b=>createHash('sha256').update(b).digest('hex');
const reviewed='d9cc749ccac1318653d26eb6e5f2349945fe7633';
const reviewedTree='d0d4ced915c4d2096ce57630acb4a0abeb6c00e0';
async function start(){
 const checkOnly=process.argv.length===3&&process.argv[2]==='--check-only';
 assert(checkOnly||(process.argv.length===3&&process.argv[2]==='--prepare-synthetic'),'Explicit synthetic qualification only.');
 assert.equal(root,expectedRoot); assert.equal(basename(root),'Tori-SIWC-Synthetic-Gate');
 assert(checkOnly||(process.stdin.isTTY&&process.stdout.isTTY&&process.stderr.isTTY),'Open a foreground local console; do not redirect or record the bootstrap.');
 assert.equal(process.platform,'win32');assert.equal(process.arch,'x64');
 assert.equal(process.env.COMPUTERNAME,'REPLACE-WITH-ISOLATED-MACHINE');
 assert.equal(process.version,'v24.24.0');
 const expectedWindowsRoot=String.raw`C:\WINDOWS`;
 assert.equal(process.env.SystemRoot,expectedWindowsRoot);
 const osPowerShell=join(expectedWindowsRoot,'System32','WindowsPowerShell','v1.0','powershell.exe');
 assert.equal(hash(await readFile(osPowerShell)),'95ce2acbc6cd9d7f4a22759d39a8d40fc2a53ceeecf068ef856849f0d2076961');
 const app=join(root,'siwc-synthetic-source','checkout');
 assert.equal(await realpath(app),app);
 assert.equal(await realpath(process.execPath),exactNode);
 assert.equal(hash(await readFile(exactNode)),'48d1892809ac34d21aed7b21b3fbf6d6a4273b34a6637215e02f2d8fcefcb38e');
 assert.equal(await realpath(trustedGit),trustedGit);
 assert.equal(hash(await readFile(trustedGit)),'9c75f3f41eb5686bacde4b7c4fdfcd7970e8b699ee05c8d7a0cc9c8a7ddaffe8');
 assert.equal(await realpath(join(root,'runtime-temp')),join(root,'runtime-temp'));
 const temp=join(root,'runtime-temp'),blank=join(root,'empty.gitconfig');
 assert.equal((await readFile(blank)).length,0);
 const childEnv={
   SystemRoot:expectedWindowsRoot,WINDIR:expectedWindowsRoot,SystemDrive:'C:',COMPUTERNAME:'REPLACE-WITH-ISOLATED-MACHINE',
   PATH:[join(expectedWindowsRoot,'System32'),expectedWindowsRoot].join(';'),
   TEMP:temp,TMP:temp,TMPDIR:temp,HOME:temp,USERPROFILE:temp,APPDATA:temp,LOCALAPPDATA:temp,
   GIT_CONFIG_NOSYSTEM:'1',GIT_CONFIG_GLOBAL:blank,GIT_CONFIG_SYSTEM:blank,GIT_OPTIONAL_LOCKS:'0',
   GIT_TERMINAL_PROMPT:'0',GIT_ALLOW_PROTOCOL:'',GIT_NO_LAZY_FETCH:'1',
   NPM_CONFIG_CACHE:join(expectedParent,'cache'),NPM_CONFIG_OFFLINE:'true',NPM_CONFIG_UPDATE_NOTIFIER:'false',
 };
 const inputEnvAllowed=new Set(Object.keys(childEnv).map(k=>k.toLowerCase()));
 assert(Object.keys(process.env).every(k=>inputEnvAllowed.has(k.toLowerCase())));
 const git=(...args)=>execFileSync(trustedGit,args,{cwd:app,encoding:'utf8',windowsHide:true,env:childEnv}).trim();
 assert.equal(git('rev-parse','HEAD'),reviewed);
 assert.equal(git('rev-parse','HEAD^{tree}'),reviewedTree);
 assert.equal(git('status','--porcelain','--untracked-files=no'),'');
 assert.equal(hash(await readFile(join(app,'package-lock.json'))),'2eda000f5c8ccdbb2730ccb57c2b9bee1cf32d6136c14c4ddc2bc9f8ab3a68fa');
 assert.equal(hash(await readFile(join(app,'vendor','r0','framework-package-receipt.json'))),'2b5d861e08249a4763099ab07af14248204378cca0f09e0952e6f766a2a871f0');
 const assetsDirectory=join(app,'var','browser-build'),assetEvidence=await readFile(join(root,'windows-app-build-receipt.json'));
 assert.equal(hash(assetEvidence),'302d73f6c784067f416076b232b6255f25460005e3f5a891312f79c73113b768');
 for(const [key,val] of Object.entries(JSON.parse(assetEvidence).HTMLAndAssets)){
  assert(/^(index\.html|assets\/[A-Za-z0-9._-]+)$/.test(key));
  assert.equal(hash(await readFile(join(assetsDirectory,key))),val);
 }
 const helperPath=join(root,'prepare-siwc-synthetic-workspace.mjs');
 assert.equal(hash(await readFile(helperPath)),'9963a391d4a4cd6495f238f48b3cac91c9962c3d8a98e78a1194cd26fc34f2be');
 const {assertFreshSyntheticDestination,prepareSiwcSyntheticWorkspace}=await import(pathToFileURL(helperPath).href);
 await assertFreshSyntheticDestination(root);
 const installed=JSON.parse(execFileSync(process.execPath,['scripts/verify-mcp-pilot-package-set.mjs','--installed'],{
   cwd:app,windowsHide:true,encoding:'utf8',stdio:['ignore','pipe','pipe'],env:childEnv,
 }));
 assert.equal(installed.frameworkBuildCommit,'d50b737445154d596bd32263366839df4e14cbf8');assert(installed.installed);
 assert.equal(installed.packageSetDigest,'sha256:f8a4fea838730f312ce680163979beee55dc84255ce8bc05d5c9118683b8b023');
 if(checkOnly){console.log('PASS EXACT SYNTHETIC PREFLIGHT; NO PROFILE OR LISTENER');return;}
 const answer=createInterface({input:process.stdin,output:process.stdout});
 let next;try{next=await answer.question('Type PREPARE-SYNTHETIC to prepare one new disconnected workspace: ');}finally{answer.close();}
 if(next!=='PREPARE-SYNTHETIC')return;
 const acl=String.raw`
$ErrorActionPreference='Stop'
$path=$env:TORI_NEW_PRIVATE_ROOT
$sid=[Security.Principal.WindowsIdentity]::GetCurrent().User
$acl=New-Object Security.AccessControl.DirectorySecurity
$acl.SetOwner($sid)
$acl.SetAccessRuleProtection($true,$false)
foreach($id in @($sid,(New-Object Security.Principal.SecurityIdentifier('S-1-5-18')),(New-Object Security.Principal.SecurityIdentifier('S-1-5-32-544')))){
  $rule=New-Object Security.AccessControl.FileSystemAccessRule($id,'FullControl','ContainerInherit, ObjectInherit','None','Allow')
  $acl.AddAccessRule($rule)
}
[IO.Directory]::SetAccessControl($path,$acl)
$check=[IO.Directory]::GetAccessControl($path)
if(!$check.AreAccessRulesProtected -or $check.GetOwner([Security.Principal.SecurityIdentifier]).Value -ne $sid.Value){throw 'Private owner ACL not established'}
`;
 const {initializeWindowsDpapiVaultKey,readWindowsDpapiVaultKey}=await import(pathToFileURL(join(app,'src','host','windows-dpapi-vault-key.ts')).href);
 const {initializeChatGptPlanHostId,readChatGptPlanHostId}=await import(pathToFileURL(join(app,'src','host','chatgpt-plan-host-id.ts')).href);
 const result=await prepareSiwcSyntheticWorkspace({root,assetsDirectory,ports:{
   restrictOwnerAcl(scratch){
     execFileSync(osPowerShell,['-NoProfile','-NonInteractive','-Command',acl],{
       stdio:['ignore','ignore','ignore'],windowsHide:true,env:{...childEnv,TORI_NEW_PRIVATE_ROOT:scratch},
     });
   },
   initializeDpapi:initializeWindowsDpapiVaultKey,
   verifyDpapi(workspace,keyFile){const key=readWindowsDpapiVaultKey(workspace,keyFile);key.fill(0);},
   initializeHost:initializeChatGptPlanHostId,
   readHost:readChatGptPlanHostId,
 }});
 console.log(JSON.stringify(result));
}
try{await start();}catch{console.error('Synthetic SIWC preparation refused. No browser, provider or listener was opened.');process.exitCode=1;}
