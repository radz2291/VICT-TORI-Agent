param([ValidateSet('--check-only','--prepare-synthetic')][string]$Mode='--check-only')
$ErrorActionPreference='Stop'
$r='X:\ReviewFixture\Tori-Isolated'
$d=Join-Path $r 'Tori-SIWC-Synthetic-Gate'
if($env:COMPUTERNAME -ne 'REPLACE-WITH-ISOLATED-MACHINE' -or $PSScriptRoot -cne $d -or (Resolve-Path -LiteralPath $d).Path -cne $d -or ((Get-Item -LiteralPath $d).Attributes -band [IO.FileAttributes]::ReparsePoint) -or ([IO.DriveInfo]::new('C')).AvailableFreeSpace -lt 7GB){throw 'Expected isolated Windows synthetic scope unavailable'}
$target=Join-Path $d 'siwc-synthetic-enrollment'
if(Get-Item -LiteralPath $target -Force -ErrorAction SilentlyContinue){throw 'Existing synthetic destination refused'}
$wrapper=Join-Path $d 'prepare-exact-siwc-synthetic-native-guarded.mjs'
$node=Join-Path $r 'portable-node\node-v24.24.0-win-x64\node.exe'
$git='X:\ReviewFixture\TrustedGit\git.exe'
$sys=[Environment]::GetFolderPath([Environment+SpecialFolder]::Windows)
$ps=Join-Path $sys 'System32\WindowsPowerShell\v1.0\powershell.exe'
if($sys -cne 'C:\WINDOWS'){throw 'Wrong OS system root'}
foreach($e in @(
 @{Path=$wrapper;SHA='52fb9752947256a646225af9c87f520be96b777e891a6fea3f88d14e1c445591'},
 @{Path=$node;SHA='48d1892809ac34d21aed7b21b3fbf6d6a4273b34a6637215e02f2d8fcefcb38e'},
 @{Path=$git;SHA='9c75f3f41eb5686bacde4b7c4fdfcd7970e8b699ee05c8d7a0cc9c8a7ddaffe8'},
 @{Path=$ps;SHA='95ce2acbc6cd9d7f4a22759d39a8d40fc2a53ceeecf068ef856849f0d2076961'}
)){if((Resolve-Path -LiteralPath $e.Path).Path -cne $e.Path -or ((Get-Item -LiteralPath $e.Path).Attributes -band [IO.FileAttributes]::ReparsePoint) -or (Get-FileHash -LiteralPath $e.Path).Hash.ToLowerInvariant() -ne $e.SHA){throw 'Pinned binary/wrapper mismatch'}}
if((Get-AuthenticodeSignature -LiteralPath $node).Status.ToString() -ne 'Valid' -or (Get-AuthenticodeSignature -LiteralPath $ps).Status.ToString() -ne 'Valid'){throw 'OS/runtime signer mismatch'}
$temp=Join-Path $d 'runtime-temp';$blank=Join-Path $d 'empty.gitconfig'
if((Resolve-Path -LiteralPath $temp).Path -cne $temp -or ((Get-Item -LiteralPath $temp).Attributes -band [IO.FileAttributes]::ReparsePoint) -or (Get-Item -LiteralPath $blank).Length -ne 0){throw 'Scratch runtime configuration unsafe'}

$set=@{SystemRoot=$sys;WINDIR=$sys;SystemDrive='C:';COMPUTERNAME='REPLACE-WITH-ISOLATED-MACHINE';PATH=(Join-Path $sys 'System32')+';'+$sys;TEMP=$temp;TMP=$temp;TMPDIR=$temp;HOME=$temp;USERPROFILE=$temp;APPDATA=$temp;LOCALAPPDATA=$temp;GIT_CONFIG_NOSYSTEM='1';GIT_CONFIG_GLOBAL=$blank;GIT_CONFIG_SYSTEM=$blank;GIT_OPTIONAL_LOCKS='0';GIT_TERMINAL_PROMPT='0';GIT_NO_LAZY_FETCH='1';NPM_CONFIG_CACHE=(Join-Path $r 'cache');NPM_CONFIG_OFFLINE='true';NPM_CONFIG_UPDATE_NOTIFIER='false'}
$psi=[Diagnostics.ProcessStartInfo]::new()
$psi.FileName=$node
$psi.WorkingDirectory=$d
$psi.UseShellExecute=$false
$psi.Environment.Clear()
foreach($k in $set.Keys){$psi.Environment[$k]=[string]$set[$k]}
$psi.ArgumentList.Add($wrapper)
$psi.ArgumentList.Add($Mode)
$proc=[Diagnostics.Process]::Start($psi)
try{
  if(!$proc.WaitForExit(90000)){$proc.Kill($true);$proc.WaitForExit();throw 'Bounded synthetic wrapper timeout'}
  if($proc.ExitCode -ne 0){throw 'Exact detached qualification wrapper refused'}
}finally{$proc.Dispose()}
if($Mode -eq '--check-only' -and (Get-Item -LiteralPath $target -Force -ErrorAction SilentlyContinue)){throw 'Preflight mutated workspace'}