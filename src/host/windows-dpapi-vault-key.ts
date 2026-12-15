import { execFileSync } from 'node:child_process';
import { lstatSync, realpathSync, readFileSync } from 'node:fs';
import { dirname, isAbsolute, join, resolve } from 'node:path';

const denied=()=>Error('TORI_WINDOWS_DPAPI_VAULT_UNAVAILABLE');
const currentUserCheck = String.raw`
$ErrorActionPreference='Stop'
$identity=[Security.Principal.WindowsIdentity]::GetCurrent()
$sid=$identity.User.Value
$admins='S-1-5-32-544'; $system='S-1-5-18'
$workspace=$env:TORI_DPAPI_WORKSPACE; $key=$env:TORI_DPAPI_KEY
$initialize=$env:TORI_DPAPI_INITIALIZE -eq '1'
$paths=if($initialize){@($workspace)}else{@($workspace,$key)}
foreach($path in $paths){
  $item=Get-Item -LiteralPath $path -Force
  if($item.Attributes -band [IO.FileAttributes]::ReparsePoint){throw 'Reparse point'}
  for($cursor=$item; $null -ne $cursor; ){
    if($cursor.Attributes -band [IO.FileAttributes]::ReparsePoint){throw 'Reparse ancestor'}
    if($cursor.PSIsContainer){$cursor=$cursor.Parent}else{$cursor=$cursor.Directory}
  }
  $acl=if($item.PSIsContainer){[IO.Directory]::GetAccessControl($path)}else{[IO.File]::GetAccessControl($path)}
  if($acl.GetOwner([Security.Principal.SecurityIdentifier]).Value -ne $sid){throw 'Unexpected owner'}
  $ownerAllow=$false
  foreach($ace in $acl.GetAccessRules($true,$true,[Security.Principal.SecurityIdentifier])){
    $principal=$ace.IdentityReference.Value
    if($ace.AccessControlType -eq 'Allow'){
      if($principal -ne $sid -and $principal -ne $admins -and $principal -ne $system){throw 'Other principal access'}
      if($principal -eq $sid){$ownerAllow=$true}
    }
  }
  if(!$ownerAllow){throw 'Owner inaccessible'}
}
Add-Type -AssemblyName System.Security
$entropy=[Text.Encoding]::UTF8.GetBytes('Tori Windows local vault v1:'+ $workspace.ToLowerInvariant())
$clear=$null
try{
  if($initialize){
    if((Get-ChildItem -LiteralPath $workspace -Force|Measure-Object).Count){throw 'New workspace must be empty'}
    $clear=New-Object byte[] 32
    $rng=[Security.Cryptography.RandomNumberGenerator]::Create()
    try{$rng.GetBytes($clear)}finally{$rng.Dispose()}
    $cipher=[Security.Cryptography.ProtectedData]::Protect($clear,$entropy,[Security.Cryptography.DataProtectionScope]::CurrentUser)
    $file=[IO.File]::Open($key,[IO.FileMode]::CreateNew,[IO.FileAccess]::Write,[IO.FileShare]::None)
    try{$file.Write($cipher,0,$cipher.Length);$file.Flush($true)}finally{$file.Dispose()}
    return
  }
  $memory=New-Object IO.MemoryStream
  try{[Console]::OpenStandardInput().CopyTo($memory); $cipher=$memory.ToArray()}finally{$memory.Dispose()}
  if($cipher.Length -lt 64 -or $cipher.Length -gt 4096){throw 'Invalid DPAPI envelope'}
  $clear=[Security.Cryptography.ProtectedData]::Unprotect($cipher,$entropy,[Security.Cryptography.DataProtectionScope]::CurrentUser)
  if($clear.Length -ne 32){throw 'Invalid key length'}
  $out=[Console]::OpenStandardOutput();$out.Write($clear,0,$clear.Length);$out.Flush()
}finally{if($null -ne $clear){[Array]::Clear($clear,0,$clear.Length)}}
`;

/** This mode accepts only the current user's sealed workspace key, never a raw key file. */
export function readWindowsDpapiVaultKey(workspace:string, sealed:string):Buffer {
  let key:Buffer|undefined;
  try{
    if(process.platform!=='win32'||!isAbsolute(workspace)||!isAbsolute(sealed)||
       resolve(workspace)!==realpathSync(workspace)||resolve(sealed)!==realpathSync(sealed)||
       sealed!==join(workspace,'workspace-key.dpapi')||dirname(sealed)!==workspace)throw denied();
    const dirStat=lstatSync(workspace), keyStat=lstatSync(sealed);
    if(!dirStat.isDirectory()||dirStat.isSymbolicLink()||!keyStat.isFile()||keyStat.isSymbolicLink()||
       keyStat.nlink!==1||keyStat.size<64||keyStat.size>4096)throw denied();
    const systemRoot=process.env.SystemRoot;
    if(!systemRoot||!isAbsolute(systemRoot)||realpathSync(systemRoot).toLowerCase()!==systemRoot.toLowerCase())throw denied();
    const exe=join(systemRoot,'System32','WindowsPowerShell','v1.0','powershell.exe');
    if(realpathSync(exe).toLowerCase()!==exe.toLowerCase()||!lstatSync(exe).isFile()||lstatSync(exe).isSymbolicLink())throw denied();
    key=execFileSync(exe,['-NoProfile','-NonInteractive','-Command',currentUserCheck],{
      input:readFileSync(sealed),stdio:['pipe','pipe','pipe'],windowsHide:true,timeout:15000,maxBuffer:32768,
      env:{SystemRoot:systemRoot,WINDIR:systemRoot,TEMP:workspace,TMP:workspace,TORI_DPAPI_WORKSPACE:workspace,TORI_DPAPI_KEY:sealed,TORI_DPAPI_INITIALIZE:'0'},
    });
    if(key.length!==32)throw denied();
    return key;
  }catch(error){
    key?.fill(0);
    const captured=(error as {stdout?:unknown}|undefined)?.stdout;
    if(Buffer.isBuffer(captured))captured.fill(0);
    // Never return PowerShell output, a sealed envelope, a path or key bytes as an error.
    throw denied();
  }
}
/** Called explicitly for a new empty ACL-protected workspace, before the normal lease. */
export function initializeWindowsDpapiVaultKey(workspace:string):string {
  try{
    if(process.platform!=='win32'||!isAbsolute(workspace)||resolve(workspace)!==realpathSync(workspace)
       ||!lstatSync(workspace).isDirectory()||lstatSync(workspace).isSymbolicLink())throw denied();
    const systemRoot=process.env.SystemRoot;
    if(!systemRoot||!isAbsolute(systemRoot)||realpathSync(systemRoot).toLowerCase()!==systemRoot.toLowerCase())throw denied();
    const sealed=join(workspace,'workspace-key.dpapi');
    const exe=join(systemRoot,'System32','WindowsPowerShell','v1.0','powershell.exe');
    if(realpathSync(exe).toLowerCase()!==exe.toLowerCase()||!lstatSync(exe).isFile()||lstatSync(exe).isSymbolicLink())throw denied();
    execFileSync(exe,['-NoProfile','-NonInteractive','-Command',currentUserCheck],{
      stdio:['ignore','ignore','pipe'],windowsHide:true,timeout:15000,maxBuffer:32768,
      env:{SystemRoot:systemRoot,WINDIR:systemRoot,TEMP:workspace,TMP:workspace,TORI_DPAPI_WORKSPACE:workspace,TORI_DPAPI_KEY:sealed,TORI_DPAPI_INITIALIZE:'1'},
    });
    if(lstatSync(sealed).isSymbolicLink()||lstatSync(sealed).nlink!==1||realpathSync(sealed)!==sealed)throw denied();
    return sealed;
  }catch{throw denied();}
}