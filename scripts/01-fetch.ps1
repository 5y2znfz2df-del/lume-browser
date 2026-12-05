# Fetch depot_tools + Chromium source into D:\chromium_work only.
#
# Notes for restricted networks:
#   * depot_tools needs Python; it normally downloads it through CIPD, which is
#     blocked here. scripts\00-python.ps1 vendors a local Python instead.
#   * hooks are skipped by default because several of them use CIPD. Pass
#     -RunHooks once CIPD is reachable (VPN/proxy) if you want them.
#
#   powershell -ExecutionPolicy Bypass -File scripts\01-fetch.ps1

[CmdletBinding()]
param(
    [string]$ChromiumTag = '',
    [switch]$RunHooks
)

$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot '00-env.ps1') -ChromiumTag $ChromiumTag

if (-not (Get-Command git -ErrorAction SilentlyContinue)) {
    throw 'git was not found on PATH. Install Git for Windows first.'
}

# Chromium checkout + build output need a lot of room; fail early instead of mid-sync.
$freeGb = [math]::Round((Get-PSDrive D).Free / 1GB, 1)
Write-Host ('[fetch] free space on D: ' + $freeGb + ' GB')
if ($freeGb -lt 120) {
    throw ('Not enough space on D: (' + $freeGb + ' GB free, need at least 120 GB for source + out\Release).')
}

# gclient writes commits/tags in some flows; make sure a git identity exists.
if (-not (git config --global user.email)) {
    & git config --global user.email 'build@lume.local'
    & git config --global user.name 'Lume Build'
    Write-Host '[fetch] set a local git identity for gclient/git operations'
}

if (-not (Test-Path (Join-Path $DepotToolsDir '.git'))) {
    if (Test-Path $DepotToolsDir) {
        throw ('depot_tools exists but is not a git clone: ' + $DepotToolsDir)
    }
    Write-Host '[fetch] cloning depot_tools ...'
    & git clone --depth 1 https://chromium.googlesource.com/chromium/tools/depot_tools.git $DepotToolsDir
    if ($LASTEXITCODE -ne 0) { throw 'git clone depot_tools failed.' }
}

# depot_tools cannot bootstrap its own Python without CIPD; vendor one locally.
if (-not (Test-Path (Join-Path $DepotToolsDir 'python3_bin_reldir.txt'))) {
    Write-Host '[fetch] bootstrapping Python for depot_tools ...'
    & powershell -NoProfile -ExecutionPolicy Bypass -File (Join-Path $PSScriptRoot '00-python.ps1')
    if ($LASTEXITCODE -ne 0) { throw 'Python bootstrap failed.' }
}

$fetchBat = Join-Path $DepotToolsDir 'fetch.bat'
$gclientBat = Join-Path $DepotToolsDir 'gclient.bat'
if (-not (Test-Path $fetchBat)) { throw ('fetch.bat not found: ' + $fetchBat) }
if (-not (Test-Path $gclientBat)) { throw ('gclient.bat not found: ' + $gclientBat) }

if (-not (Test-Path (Join-Path $SrcDir 'BUILD.gn'))) {
    Write-Host '[fetch] fetching Chromium (shallow, no hooks) ...'
    Push-Location $Root
    try {
        & $fetchBat --nohooks --no-history chromium
        if ($LASTEXITCODE -ne 0) { throw 'fetch chromium failed.' }
    }
    finally {
        Pop-Location
    }
}

if (-not (Test-Path (Join-Path $SrcDir 'BUILD.gn'))) {
    throw ('Chromium source is incomplete: ' + $SrcDir)
}

Write-Host ('[fetch] checking out ' + $ChromiumTag + ' ...')
Push-Location $SrcDir
try {
    $refspec = 'refs/tags/{0}:refs/tags/{0}' -f $ChromiumTag
    & git fetch --tags --depth 1 origin $refspec
    if ($LASTEXITCODE -ne 0) {
        throw ('Could not fetch Chromium tag ' + $ChromiumTag + '. Check the tag on chromiumdash.appspot.com.')
    }

    & git checkout --detach $ChromiumTag
    if ($LASTEXITCODE -ne 0) { throw ('git checkout ' + $ChromiumTag + ' failed.') }

    # --nohooks keeps CIPD out of the critical path (CIPD is blocked on many
    # networks). Hooks are only needed for toolchains we install ourselves.
    Write-Host '[fetch] syncing third-party dependencies ...'
    & $gclientBat sync -D --nohooks --with_branch_heads --with_tags --revision ('src@' + $ChromiumTag)
    if ($LASTEXITCODE -ne 0) { throw 'gclient sync failed. Check network/proxy access to chromium.googlesource.com.' }

    if ($RunHooks) {
        Write-Host '[fetch] running hooks ...'
        & $gclientBat runhooks
        if ($LASTEXITCODE -ne 0) { throw 'gclient runhooks failed.' }
    }
    else {
        Write-Host '[fetch] hooks skipped (-RunHooks to enable). scripts\03-build.ps1 supplies gn/ninja itself.'
    }
}
finally {
    Pop-Location
}

# DEPS hooks normally write a few generated headers into the source tree. We skip
# hooks (CIPD), so create them here with the same script the hooks call.
# Without gpu_lists_version.h, content/browser fails with:
#   fatal error: 'gpu/config/gpu_lists_version.h' file not found
$py = Join-Path $Root 'toolchain\python313\python3.exe'
$lastchange = Join-Path $SrcDir 'build\util\lastchange.py'
$hookHeaders = @(
    @{ Macro = 'GPU_LISTS_VERSION'; File = 'gpu\config\gpu_lists_version.h' },
    @{ Macro = 'SKIA_COMMIT_HASH';   File = 'skia\ext\skia_commit_hash.h' },
    @{ Macro = 'DAWN_COMMIT_HASH';   File = 'gpu\webgpu\dawn_commit_hash.h' }
)
if ((Test-Path $py) -and (Test-Path $lastchange)) {
    $env:PYTHONPATH = $DepotToolsDir
    Push-Location $SrcDir
    try {
        foreach ($h in $hookHeaders) {
            $target = Join-Path $SrcDir $h.File
            if (Test-Path $target) { continue }
            Write-Host ('[fetch] generating ' + $h.File)
            & $py $lastchange -m $h.Macro --revision-id-only --header $h.File
            if ($LASTEXITCODE -ne 0) { throw ('lastchange.py failed for ' + $h.File) }
        }
    }
    finally {
        Pop-Location
        Remove-Item Env:\PYTHONPATH -ErrorAction SilentlyContinue
    }
}

Write-Host '[fetch] done.'
Write-Host ('[fetch] source : ' + $SrcDir)
Write-Host ('[fetch] version: ' + $ChromiumTag)
