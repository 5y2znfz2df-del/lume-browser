# Lume build environment. Dot-source this file; do not run it alone.
# All writable locations are forced onto D: for the lifetime of this shell.

[CmdletBinding()]
param(
    [string]$ChromiumTag = ''
)

$ErrorActionPreference = 'Stop'

$Root           = 'D:\chromium_work'
$SrcDir         = Join-Path $Root 'src'
$DepotToolsDir  = Join-Path $Root 'depot_tools'
$OutDir         = Join-Path $Root 'out\Release'
$DistDir        = Join-Path $Root 'dist'
$CacheDir       = Join-Path $Root 'cache'
$HomeDir        = Join-Path $Root 'home'
$TempDir        = Join-Path $CacheDir 'temp'
$CipdDir        = Join-Path $CacheDir 'cipd'
$VpythonDir     = Join-Path $CacheDir 'vpython'
$PipDir         = Join-Path $CacheDir 'pip'
$PycacheDir     = Join-Path $CacheDir 'pycache'

$tagOverride = $ChromiumTag
. (Join-Path $Root 'config\version.ps1')
if ($tagOverride) {
    $ChromiumTag = $tagOverride
}

$directories = @($Root, $CacheDir, $HomeDir, $TempDir, $CipdDir, $VpythonDir, $PipDir, $PycacheDir, $DistDir)
foreach ($dir in $directories) {
    if (-not (Test-Path $dir)) {
        New-Item -ItemType Directory -Force -Path $dir | Out-Null
    }
}

# Redirect every well-known cache/temp location used by depot_tools, git and Python.
$env:HOME                    = $HomeDir
$env:USERPROFILE             = $HomeDir
$env:HOMEDRIVE               = 'D:'
$env:HOMEPATH                = '\chromium_work\home'
$env:TEMP                    = $TempDir
$env:TMP                     = $TempDir
$env:CIPD_CACHE_DIR          = $CipdDir
$env:VPYTHON_ROOT            = $VpythonDir
$env:PIP_CACHE_DIR           = $PipDir
$env:PYTHONPYCACHEPREFIX     = $PycacheDir
$env:GIT_CONFIG_GLOBAL       = Join-Path $HomeDir '.gitconfig'
$env:CHROMIUM_BUILDTOOLS_PATH = Join-Path $SrcDir 'buildtools'
$env:GYP_MSVS_VERSION        = '2022'
$env:NINJA_SUMMARIZE_BUILD   = '1'

if (-not $env:DEPOT_TOOLS_WIN_TOOLCHAIN) {
    # 0 = use the locally installed Visual Studio 2022 (required for non-Googlers).
    # 1 = download Google's hermetic toolchain, which needs an @google.com login.
    $env:DEPOT_TOOLS_WIN_TOOLCHAIN = '0'
}

# Keep depot_tools at the revision we cloned; auto-update mid-build breaks reproducibility.
$env:DEPOT_TOOLS_UPDATE = '0'

if (($env:PATH -split ';') -notcontains $DepotToolsDir) {
    $env:PATH = $DepotToolsDir + ';' + $env:PATH
}

Write-Host ('[env] root      : ' + $Root)
Write-Host ('[env] chromium  : ' + $ChromiumTag)
Write-Host ('[env] product   : ' + $LumeVersion)
Write-Host ('[env] temp/home : ' + $TempDir)
Write-Host ('[env] toolchain : DEPOT_TOOLS_WIN_TOOLCHAIN=' + $env:DEPOT_TOOLS_WIN_TOOLCHAIN)

# Fail fast with a clear message instead of a cryptic GN error hours later.
$vswhere = 'C:\Program Files (x86)\Microsoft Visual Studio\Installer\vswhere.exe'
$vsPath = ''
if (Test-Path $vswhere) {
    $vsPath = & $vswhere -products * -requires Microsoft.VisualStudio.Component.VC.Tools.x86.x64 -property installationPath -latest 2>$null
}
if ($vsPath) {
    $vsPath = $vsPath.Trim()
    Write-Host ('[env] visualstudio: ' + $vsPath)
    # build/vs_toolchain.py only probes %ProgramFiles%, so tell it about the
    # Visual Studio installed on D: through the documented vs2022_install hint.
    if (-not $env:vs2022_install) {
        $env:vs2022_install = $vsPath
    }
}
else {
    Write-Host '[env] visualstudio: NOT FOUND (install VS 2022 Build Tools with the C++ workload before fetching)'
}
