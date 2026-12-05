# One-shot pipeline: fetch -> patch -> build -> package.
# Every step can be skipped with a switch when resuming.

[CmdletBinding()]
param(
    [switch]$SkipFetch,
    [switch]$SkipPatch,
    [switch]$SkipBuild,
    [switch]$SkipPackage,
    [switch]$IncludeOptionalPatches
)

$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot '00-env.ps1')

function Invoke-Step([string]$label, [string]$script, [string[]]$extraArgs) {
    Write-Host ''
    Write-Host ('==== ' + $label + ' ====')
    & (Join-Path $PSScriptRoot $script) @extraArgs
    if (-not $?) { throw ($label + ' failed.') }
}

if (-not $SkipFetch) { Invoke-Step 'fetch source' '01-fetch.ps1' @() }

if (-not $SkipPatch) {
    $patchArgs = @()
    if ($IncludeOptionalPatches) { $patchArgs += '-IncludeOptional' }
    Invoke-Step 'apply patches' '02-apply-patches.ps1' $patchArgs
}

if (-not $SkipBuild) { Invoke-Step 'build chrome' '03-build.ps1' @() }
if (-not $SkipPackage) { Invoke-Step 'package' '04-package.ps1' @() }

Write-Host ''
Write-Host '[all] pipeline finished.'
Write-Host ('[all] artifacts: ' + $DistDir)
