# Assemble a clean runtime folder, then produce a portable zip and (optionally) an Inno Setup installer.
# All inputs and outputs stay under D:\chromium_work.

[CmdletBinding()]
param(
    [switch]$SkipZip,
    [switch]$SkipInstaller
)

$ErrorActionPreference = 'Stop'
# Capture the real profile before 00-env.ps1 redirects USERPROFILE onto D:,
# otherwise the "copy to Downloads" step below would target D:\chromium_work\home.
$RealUserProfile = $env:USERPROFILE
. (Join-Path $PSScriptRoot '00-env.ps1')

$ChromeExe = Join-Path $OutDir 'chrome.exe'
$StageDir  = Join-Path $DistDir 'Lume'
$ZipPath   = Join-Path $DistDir ('Lume-' + $LumeVersion + '-win64-portable.zip')
$IssFile   = Join-Path $Root 'packaging\lume.iss'

if (-not (Test-Path $ChromeExe)) {
    throw ('chrome.exe not found: ' + $ChromeExe + '. Run scripts\03-build.ps1 first.')
}

# ---------------------------------------------------------------------------
# 1) Fresh staging directory
# ---------------------------------------------------------------------------
if (Test-Path $StageDir) {
    Remove-Item -LiteralPath $StageDir -Recurse -Force
}
New-Item -ItemType Directory -Force -Path $StageDir | Out-Null

# Copy only what the browser needs at runtime. out\Release also contains every
# test binary, fuzzer and build tool, so copying the whole folder produced a
# multi-gigabyte package full of junk.
$runtimeFiles = @(
    # Core browser
    'chrome.exe', 'chrome.dll', 'chrome_renderer.dll', 'chrome_elf.dll',
    'chrome_wer.dll', 'chrome_proxy.exe', 'chrome_pwa_launcher.exe',
    # Resources / data
    'chrome_100_percent.pak', 'chrome_200_percent.pak', 'resources.pak',
    'icudtl.dat', 'snapshot_blob.bin', 'v8_context_snapshot.bin',
    # Helper processes
    'notification_helper.exe', 'elevation_service.exe',
    'elevated_tracing_service.exe', 'eventlog_provider.dll',
    # Graphics / media
    'd3dcompiler_47.dll', 'dxcompiler.dll', 'libEGL.dll', 'libGLESv2.dll',
    'vk_swiftshader.dll', 'vk_swiftshader_icd.json', 'vulkan-1.dll',
    # CRT
    'msvcp140.dll', 'msvcp140_atomic_wait.dll', 'vcruntime140.dll',
    'vcruntime140_1.dll', 'vccorlib140.dll',
    # Crash reporting
    'dbghelp.dll', 'symsrv.dll'
)

$missing = @()
foreach ($name in $runtimeFiles) {
    $src = Join-Path $OutDir $name
    if (Test-Path $src) {
        Copy-Item -LiteralPath $src -Destination $StageDir -Force
    }
    else {
        $missing += $name
    }
}
if ($missing) { Write-Warning ('Runtime file(s) not produced by this build: ' + ($missing -join ', ')) }

# chrome.exe embeds a side-by-side dependency on a versioned assembly manifest
# (<version>.manifest next to the binaries). Without it the exe dies at startup
# with "side-by-side configuration is incorrect".
Get-ChildItem -LiteralPath $OutDir -Filter '*.manifest' -File |
    ForEach-Object { Copy-Item -LiteralPath $_.FullName -Destination $StageDir -Force }

# Subdirectories the browser loads at runtime.
$runtimeDirs = @('angledata', 'hyphen-data', 'MEIPreload', 'IwaKeyDistribution')
foreach ($dir in $runtimeDirs) {
    $src = Join-Path $OutDir $dir
    if (Test-Path $src) {
        Copy-Item -LiteralPath $src -Destination (Join-Path $StageDir $dir) -Recurse -Force
    }
}

# Required subdirectories.
$ResourcesSrc = Join-Path $OutDir 'resources'
if (-not (Test-Path $ResourcesSrc)) { throw ('resources directory missing: ' + $ResourcesSrc) }
Copy-Item -LiteralPath $ResourcesSrc -Destination $StageDir -Recurse -Force

$LocalesSrc = Join-Path $OutDir 'locales'
if (Test-Path $LocalesSrc) {
    $LocalesDst = Join-Path $StageDir 'locales'
    New-Item -ItemType Directory -Force -Path $LocalesDst | Out-Null
    foreach ($name in @('zh-CN.pak', 'en-US.pak')) {
        $src = Join-Path $LocalesSrc $name
        if (Test-Path $src) { Copy-Item -LiteralPath $src -Destination $LocalesDst -Force }
    }
}

# Licenses and user-facing docs.
foreach ($doc in @('LICENSE', 'README.md')) {
    $p = Join-Path $Root $doc
    if (Test-Path $p) { Copy-Item -LiteralPath $p -Destination $StageDir -Force }
}
# First-run defaults (developer mode on so .crx drag & drop works out of the box).
$InitPrefs = Join-Path $Root 'config\initial_preferences'
if (Test-Path $InitPrefs) {
    Copy-Item -LiteralPath $InitPrefs -Destination (Join-Path $StageDir 'initial_preferences') -Force
}
$DocsDir = Join-Path $Root 'docs'
if (Test-Path $DocsDir) {
    Copy-Item -LiteralPath $DocsDir -Destination (Join-Path $StageDir 'docs') -Recurse -Force
}

# ---------------------------------------------------------------------------
# 2) Sanity checks
# ---------------------------------------------------------------------------
$panelManifest = Join-Path $StageDir 'resources\lume_ai\manifest.json'
if (-not (Test-Path $panelManifest)) {
    throw ('AI panel was not staged. Run scripts\03-build.ps1 (without -SkipStage).')
}
foreach ($required in @('chrome.exe', 'chrome.dll', 'chrome_elf.dll', 'icudtl.dat', 'resources.pak')) {
    if (-not (Test-Path (Join-Path $StageDir $required))) {
        Write-Warning ('Runtime file missing from stage: ' + $required)
    }
}

# ---------------------------------------------------------------------------
# 3) Portable zip
# ---------------------------------------------------------------------------
if (-not $SkipZip) {
    if (Test-Path $ZipPath) { Remove-Item -LiteralPath $ZipPath -Force }
    Write-Host ('[pack] compressing ' + $StageDir)
    Compress-Archive -Path (Join-Path $StageDir '*') -DestinationPath $ZipPath -CompressionLevel Optimal
    $zipHash = (Get-FileHash -LiteralPath $ZipPath -Algorithm SHA256).Hash
    Write-Host ('[pack] zip   : ' + $ZipPath)
    Write-Host ('[pack] sha256: ' + $zipHash)
}

# ---------------------------------------------------------------------------
# 4) Optional Inno Setup installer
# ---------------------------------------------------------------------------
if (-not $SkipInstaller) {
    $iscc = Join-Path $Root 'toolchain\innosetup\ISCC.exe'
    if (-not (Test-Path $iscc)) {
        $cmd = Get-Command 'ISCC.exe' -ErrorAction SilentlyContinue
        if ($cmd) { $iscc = $cmd.Source }
    }

    if (-not ($iscc -and (Test-Path $IssFile))) {
        throw @(
            'Inno Setup 6 (ISCC.exe) not found, cannot build the EXE installer.',
            'Install it onto D: with the bundled helper, then re-run this script:',
            '  powershell -ExecutionPolicy Bypass -File D:\chromium_work\scripts\00-tools.ps1',
            'Expect: D:\chromium_work\toolchain\innosetup\ISCC.exe',
            'Or pass -SkipInstaller for a zip-only package.'
        ) -join [Environment]::NewLine
    }

    Write-Host ('[pack] building installer with ' + $iscc)
    & $iscc ('/DMyAppVersion=' + $LumeVersion) ('/DStageDir=' + $StageDir) ('/DOutputDir=' + $DistDir) $IssFile
    if ($LASTEXITCODE -ne 0) { throw 'ISCC failed. See installer script output above.' }

    $setup = Join-Path $DistDir ('LumeSetup-' + $LumeVersion + '.exe')
    if (-not (Test-Path $setup)) { throw ('ISCC finished but installer is missing: ' + $setup) }
    $setupHash = (Get-FileHash -LiteralPath $setup -Algorithm SHA256).Hash
    $setupMb = [math]::Round((Get-Item -LiteralPath $setup).Length / 1MB, 1)
    Write-Host ('[pack] setup : ' + $setup + '  (' + $setupMb + ' MB)')
    Write-Host ('[pack] sha256: ' + $setupHash)

    # Copy the finished installer to the user's Downloads folder for convenience.
    # Build inputs/outputs still live on D:; this is just a delivery copy.
    $downloads = Join-Path $RealUserProfile 'Downloads'
    if (Test-Path $downloads) {
        $dest = Join-Path $downloads (Split-Path -Leaf $setup)
        Copy-Item -LiteralPath $setup -Destination $dest -Force
        Write-Host ('[pack] copied to Downloads: ' + $dest)
    } else {
        Write-Warning ('Downloads folder not found, skipping copy: ' + $downloads)
    }
}

Write-Host '[pack] done.'
Write-Host ('[pack] stage : ' + $StageDir)
