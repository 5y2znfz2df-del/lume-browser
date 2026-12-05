# Install the Go toolchain that Dawn/Tint code generators expect.
#
# Dawn's DEPS pins infra/3pp/tools/go (version:3@1.26.6) and copies it to
#   src/third_party/dawn/tools/golang/<cipd-platform>/bin/go.exe
# CIPD is unreachable from this build network, so we drop the official Go
# distribution in that exact layout instead. Idempotent: skips if already valid.

[CmdletBinding()]
param(
    [string]$GoVersion = '1.26.6'
)

$ErrorActionPreference = 'Stop'

$Root    = Split-Path -Parent $PSScriptRoot
$DstDir  = Join-Path $Root 'src\third_party\dawn\tools\golang\windows-amd64'
$GoExe   = Join-Path $DstDir 'bin\go.exe'
$CacheDir = Join-Path $Root 'cache'
$ZipPath = Join-Path $CacheDir ('go' + $GoVersion + '.windows-amd64.zip')
$TmpDir  = Join-Path $CacheDir ('go' + $GoVersion)

if (Test-Path $GoExe) {
    $existing = (& $GoExe version) 2>$null
    if ($LASTEXITCODE -eq 0) {
        Write-Host ('[go] already installed: ' + $existing)
        return
    }
}

New-Item -ItemType Directory -Force -Path $CacheDir | Out-Null
if (-not (Test-Path $ZipPath)) {
    $url = 'https://mirrors.aliyun.com/golang/go' + $GoVersion + '.windows-amd64.zip'
    Write-Host ('[go] downloading ' + $url)
    $ProgressPreference = 'SilentlyContinue'
    Invoke-WebRequest -Uri $url -OutFile $ZipPath -UseBasicParsing -TimeoutSec 900
}

if (Test-Path $TmpDir) { Remove-Item -LiteralPath $TmpDir -Recurse -Force }
Expand-Archive -LiteralPath $ZipPath -DestinationPath $TmpDir -Force

New-Item -ItemType Directory -Force -Path $DstDir | Out-Null
Copy-Item -Path (Join-Path $TmpDir 'go\*') -Destination $DstDir -Recurse -Force

Write-Host ('[go] installed: ' + (& $GoExe version))
Write-Host ('[go] expected by Dawn at: ' + $GoExe)
