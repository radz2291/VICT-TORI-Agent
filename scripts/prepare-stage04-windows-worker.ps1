param(
    [Parameter(Mandatory)][string]$Wasmtime,
    [Parameter(Mandatory)][string]$QuickJsWasi,
    [Parameter(Mandatory)][string]$OutputDirectory
)
$ErrorActionPreference = 'Stop'
function Get-Sha256([string]$Path) {
    (Get-FileHash -LiteralPath $Path -Algorithm SHA256).Hash.ToLowerInvariant()
}
if ((Get-Sha256 $Wasmtime) -ne 'dd471c8fb59a8c9e8161c62c5a1ec1128b1edf3fef2d1166148e1f37110d84b4') {
    throw 'Expected official Wasmtime 48.0.11 Windows x64 CLI'
}
if ((Get-Sha256 $QuickJsWasi) -ne '2c218412cb8b17e46ee91bea7556ec38f5b9b6bd6312fddd3ceeed14aa71eaaa') {
    throw 'Expected official QuickJS-NG 0.18.0 WASI module'
}
$Wasmtime = (Resolve-Path -LiteralPath $Wasmtime).Path
$QuickJsWasi = (Resolve-Path -LiteralPath $QuickJsWasi).Path
$target = (New-Item -ItemType Directory -Path $OutputDirectory -Force).FullName
$source = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '../src/stage04/worker/windows-helper/WorkerSupervisor.cs')).Path
$engine = Join-Path $target 'wasmtime.exe'
$helper = Join-Path $target 'supervisor.exe'
$guest = Join-Path $target 'guest.cwasm'
Copy-Item -LiteralPath $Wasmtime -Destination $engine
$compiler = Join-Path $env:SystemRoot 'Microsoft.NET/Framework64/v4.0.30319/csc.exe'
& $compiler /nologo /optimize+ /target:exe /platform:x64 /out:$helper $source
if ($LASTEXITCODE -ne 0) { throw 'Windows supervisor compilation failed' }
& $engine compile --target pulley64 -C cache=n -o $guest $QuickJsWasi
if ($LASTEXITCODE -ne 0) { throw 'WASI module compilation failed' }
$manifest = @{
    version = 1
    helperSource = Get-Sha256 $source
    compiler = Get-Sha256 $compiler
    helper = Get-Sha256 $helper
    engine = Get-Sha256 $engine
    guest = Get-Sha256 $guest
    guestSource = Get-Sha256 $QuickJsWasi
}
$manifest | ConvertTo-Json | Set-Content -LiteralPath (Join-Path $target 'worker.json') -Encoding utf8NoBOM
$manifest | ConvertTo-Json
