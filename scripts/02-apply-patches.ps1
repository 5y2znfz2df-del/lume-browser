# Apply the Lume kernel patch layer and branding overlay to D:\chromium_work\src.
# Idempotent: a patch that is already applied is skipped.

[CmdletBinding()]
param(
    [switch]$IncludeOptional
)

$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot '00-env.ps1')

$PatchesRoot   = Join-Path $Root 'patches'
$SeriesFile    = Join-Path $PatchesRoot 'series.txt'
$BrandingSrc   = Join-Path $Root 'branding\BRANDING'
$BrandingDst   = Join-Path $SrcDir 'chrome\app\theme\chromium\BRANDING'
$OptionalRoot  = Join-Path $PatchesRoot 'optional'

if (-not (Test-Path (Join-Path $SrcDir 'BUILD.gn'))) {
    throw ('Chromium source not found in ' + $SrcDir + '. Run scripts\01-fetch.ps1 first.')
}

# ---------------------------------------------------------------------------
# 1) Branding overlay: copy the product strings into the Chromium tree.
#    A plain file copy is more robust than a patch across milestone bumps.
# ---------------------------------------------------------------------------
if (Test-Path $BrandingSrc) {
    $brandingDir = Split-Path $BrandingDst
    if (-not (Test-Path $brandingDir)) {
        throw ('Unexpected Chromium layout, branding directory missing: ' + $brandingDir)
    }
    Copy-Item -LiteralPath $BrandingSrc -Destination $BrandingDst -Force
    Write-Host '[patch] branding overlay -> chrome\app\theme\chromium\BRANDING'
}
else {
    Write-Host '[patch] branding\BRANDING not found, skipped.'
}

# ---------------------------------------------------------------------------
# 2) Kernel patches from series.txt (plus optional\*.patch with -IncludeOptional)
# ---------------------------------------------------------------------------
if (-not (Test-Path $SeriesFile)) { throw ('Patch series not found: ' + $SeriesFile) }

$entries = @(
    Get-Content -LiteralPath $SeriesFile |
        ForEach-Object { $_.Trim() } |
        Where-Object { $_ -and -not $_.StartsWith('#') }
)

if ($IncludeOptional -and (Test-Path $OptionalRoot)) {
    $entries += @(
        Get-ChildItem -LiteralPath $OptionalRoot -Filter '*.patch' -File |
            Sort-Object Name |
            ForEach-Object { 'optional\' + $_.Name }
    )
}

if ($entries.Count -eq 0) { Write-Host '[patch] no patches listed.' }

Push-Location $SrcDir
# Native tools (git) write diagnostics to stderr. With ErrorActionPreference
# 'Stop', PowerShell 5 turns those into terminating NativeCommandError records,
# so relax it here and rely on $LASTEXITCODE instead.
$prevEap = $ErrorActionPreference
$ErrorActionPreference = 'Continue'
try {
    foreach ($entry in $entries) {
        $patchPath = Join-Path $PatchesRoot $entry
        if (-not (Test-Path $patchPath)) { throw ('Patch not found: ' + $patchPath) }

        # Already applied? A reverse dry-run succeeds only when every hunk is present.
        $reverse = & git apply --reverse --check $patchPath 2>&1
        if ($LASTEXITCODE -eq 0) {
            Write-Host ('[patch] already applied: ' + $entry)
            continue
        }

        $forward = & git apply --check --3way $patchPath 2>&1
        if ($LASTEXITCODE -ne 0) {
            $forward | ForEach-Object { Write-Host $_ }
            throw ('Patch does not apply cleanly: ' + $entry + '. Rebase it against tag ' + $ChromiumTag + '.')
        }

        & git apply --3way $patchPath
        if ($LASTEXITCODE -ne 0) { throw ('git apply failed: ' + $entry) }
        Write-Host ('[patch] applied: ' + $entry)
    }
}
finally {
    $ErrorActionPreference = $prevEap
    Pop-Location
}

Write-Host '[patch] done.'
Write-Host ('[patch] source: ' + $SrcDir)
