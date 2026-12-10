import {execFileSync} from 'node:child_process';
import {existsSync,lstatSync,mkdirSync,readdirSync,realpathSync} from 'node:fs';
import {dirname,join} from 'node:path';

/** Windows-only host qualification. DPAPI seals the workspace key to the
 * current Windows account; Tori's existing vault still owns provider secrets. */
export function openWindowsQualificationWorkspace(parent: string, name: string) {
  const fail=()=>new Error('TORI_RESTART_WORKSPACE_UNAVAILABLE');
  if(process.platform!=='win32'||!/^[a-z][a-z0-9-]+$/.test(name))throw fail();
  mkdirSync(parent,{recursive:true,mode:0o700});
  const root=realpathSync(parent);
  const directory=join(root,name);
  mkdirSync(directory,{recursive:true,mode:0o700});
  if(!lstatSync(directory).isDirectory()||dirname(realpathSync(directory))!==root)throw fail();
  const sealed=join(directory,'workspace-key.dpapi');
  const initialize=!existsSync(sealed);
  if(initialize&&readdirSync(directory).length)throw fail();
  if(!initialize&&!lstatSync(sealed).isFile())throw fail();
  try{
    const key=execFileSync('powershell.exe',['-NoProfile','-NonInteractive','-Command',`
      $ErrorActionPreference = 'Stop'
      Add-Type -AssemblyName System.Security
      $scope = [Security.Cryptography.DataProtectionScope]::CurrentUser
      $path = $env:TORI_QUALIFICATION_KEY_PATH
      $clear = $null
      try {
        if ($env:TORI_QUALIFICATION_INITIALIZE -eq '1') {
          $clear = New-Object byte[] 32
          $rng = [Security.Cryptography.RandomNumberGenerator]::Create()
          try { $rng.GetBytes($clear) } finally { $rng.Dispose() }
          $sealed = [Security.Cryptography.ProtectedData]::Protect($clear, $null, $scope)
          $file = [IO.File]::Open($path,[IO.FileMode]::CreateNew,[IO.FileAccess]::Write,[IO.FileShare]::None)
          try { $file.Write($sealed,0,$sealed.Length); $file.Flush($true) } finally { $file.Dispose() }
        } else {
          $clear = [Security.Cryptography.ProtectedData]::Unprotect([IO.File]::ReadAllBytes($path), $null, $scope)
        }
        $out = [Console]::OpenStandardOutput()
        $out.Write($clear,0,$clear.Length)
        $out.Flush()
      } finally {
        if ($null -ne $clear) { [Array]::Clear($clear,0,$clear.Length) }
      }`],{windowsHide:true,stdio:['ignore','pipe','pipe'],maxBuffer:64*1024,env:{...process.env,
        TORI_QUALIFICATION_INITIALIZE:initialize?'1':'0',TORI_QUALIFICATION_KEY_PATH:sealed}});
    if(key.byteLength===32)return {directory,key};
    key.fill(0);
  }catch{/* Never surface raw child output or Windows crypto errors. */}
  throw fail();
}
