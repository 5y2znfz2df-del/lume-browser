# Install the build tools that Chromium's hooks would normally fetch through
# CIPD: ninja and gn. Both are obtained without CIPD so the build works on
# networks where chrome-infra-packages.appspot.com is unreachable.
#
#   powershell -ExecutionPolicy Bypass -File scripts\00-toolchain.ps1
#
# Outputs (all under D:\chromium_work\toolchain):
#   ninja\ninja.exe
#   gn\gn.exe            (built from the gn source mirror when CIPD is blocked)

[CmdletBinding()]
param(
    [switch]$Force
)

$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot '00-env.ps1')

$CacheDir   = Join-Path $Root 'cache'
$NinjaDir   = Join-Path $Root 'toolchain\ninja'
$NinjaExe   = Join-Path $NinjaDir 'ninja.exe'
$GnDir      = Join-Path $Root 'toolchain\gn'
$GnExe      = Join-Path $GnDir 'gn.exe'
$NinjaZip   = Join-Path $CacheDir 'ninja-win.zip'
$NinjaUrl   = 'https://github.com/ninja-build/ninja/releases/download/v1.12.1/ninja-win.zip'

New-Item -ItemType Directory -Force -Path $CacheDir, $NinjaDir, $GnDir | Out-Null

# ---------------------------------------------------------------- ninja
if ((Test-Path $NinjaExe) -and -not $Force) {
    Write-Host ('[toolchain] ninja present: ' + (& $NinjaExe --version))
}
else {
    if (-not (Test-Path $NinjaZip) -or $Force) {
        Write-Host ('[toolchain] downloading ' + $NinjaUrl)
        & curl.exe --ssl-no-revoke -sSL -m 180 $NinjaUrl -o $NinjaZip
        if ($LASTEXITCODE -ne 0) { throw 'ninja download failed.' }
    }
    Expand-Archive -LiteralPath $NinjaZip -DestinationPath $NinjaDir -Force
    if (-not (Test-Path $NinjaExe)) { throw ('ninja.exe missing after extract: ' + $NinjaExe) }
    Write-Host ('[toolchain] ninja installed: ' + (& $NinjaExe --version))
}

# ---------------------------------------------------------------- gn
# The prebuilt gn normally comes from CIPD (chrome-infra-packages.appspot.com),
# which is unreachable on some networks. Fall back to building gn from the
# upstream source mirror on GitHub. Note: a CHROMIUM CHECKOUT DOES NOT CONTAIN
# THE GN SOURCES - src\tools\gn only holds the tarball bootstrap helper.
function Test-Gn {
    param([string]$Path)
    if (-not (Test-Path $Path)) { return $false }
    try { & $Path --version | Out-Null; return ($LASTEXITCODE -eq 0) } catch { return $false }
}

if ((Test-Gn $GnExe) -and -not $Force) {
    Write-Host ('[toolchain] gn present: ' + (& $GnExe --version))
    exit 0
}

$Python = Join-Path $Root 'toolchain\python313\python3.exe'
if (-not (Test-Path $Python)) { throw ('Python missing: ' + $Python + '. Run scripts\00-python.ps1 first.') }

$GnCache  = Join-Path $CacheDir 'gn-github'
$GnRepo   = 'https://github.com/timniederhausen/gn.git'
$GnPin    = $env:LUME_GN_COMMIT   # optional: pin a gn commit

if (-not (Test-Path (Join-Path $GnCache 'build\gen.py'))) {
    if (Test-Path $GnCache) { Remove-Item -Recurse -Force $GnCache }
    Write-Host ('[toolchain] cloning gn from ' + $GnRepo)
    & git clone --quiet --depth 100 $GnRepo $GnCache
    if ($LASTEXITCODE -ne 0) { throw 'gn clone failed. Check network access to github.com.' }
}

if ($GnPin) {
    & git -C $GnCache fetch --quiet --depth 1 origin $GnPin
    if ($LASTEXITCODE -eq 0) {
        & git -C $GnCache checkout --quiet $GnPin
    }
    else {
        Write-Host ('[toolchain] warning: gn commit ' + $GnPin + ' not in mirror, using HEAD')
    }
}

$vsPath = $script:vsPath
if (-not $vsPath) { $vsPath = $env:VSINSTALLDIR }
if (-not $vsPath) { throw 'Visual Studio not found. Install VS 2022 Build Tools with the C++ workload.' }
$DevShell = Join-Path $vsPath 'Common7\Tools\Microsoft.VisualStudio.DevShell.dll'
if (-not (Test-Path $DevShell)) { throw ('Visual Studio DevShell module missing: ' + $DevShell) }

Write-Host '[toolchain] building gn from source ...'
Import-Module $DevShell -ErrorAction Stop
Enter-VsDevShell -VsInstallPath $vsPath -SkipAutomaticLocation -DevCmdArguments '-arch=x64 -host_arch=x64' 2>&1 | Out-Null

Push-Location $GnCache
try {
    # --allow-warnings: on a CP936 (Chinese) Windows the sources trip C4819,
    # which /WX would turn into a hard error.
    & $Python 'build\gen.py' --allow-warnings --out-path=(Join-Path $GnCache 'out')
    if ($LASTEXITCODE -ne 0) { throw 'gn configure (build\gen.py) failed.' }

    & $NinjaExe -C out gn.exe
    if ($LASTEXITCODE -ne 0) { throw 'building gn with ninja failed.' }
}
finally {
    Pop-Location
}

$BuiltGn = Join-Path $GnCache 'out\gn.exe'
if (-not (Test-Path $BuiltGn)) { throw ('gn.exe was not produced at ' + $BuiltGn) }
[IO.File]::Copy($BuiltGn, $GnExe, $true)

# Chromium's build helpers look for gn next to the checkout as well.
$BuildtoolsGn = Join-Path $SrcDir 'buildtools\win\gn.exe'
New-Item -ItemType Directory -Force -Path (Split-Path $BuildtoolsGn) | Out-Null
[IO.File]::Copy($BuiltGn, $BuildtoolsGn, $true)
Write-Host ('[toolchain] gn installed: ' + (& $GnExe --version))
