# Configure and build the Lume chrome target, then stage the AI panel extension.
# Everything stays under D:\chromium_work.

[CmdletBinding()]
param(
    [switch]$SkipGen,
    [switch]$SkipStage
)

$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot '00-env.ps1')

$ArgsSrc   = Join-Path $Root 'config\args.gn'
$PanelSrc  = Join-Path $Root 'resources\ai_panel'
$PanelDst  = Join-Path $OutDir 'resources\lume_ai'
$ThemeSrc  = Join-Path $Root 'resources\lume_theme'
$ThemeDst  = Join-Path $OutDir 'resources\lume_theme'
$ChromeExe = Join-Path $OutDir 'chrome.exe'

if (-not (Test-Path (Join-Path $SrcDir 'BUILD.gn'))) {
    throw ('Chromium source not found in ' + $SrcDir + '. Run scripts\01-fetch.ps1 first.')
}
if (-not (Test-Path $ArgsSrc)) { throw ('GN args not found: ' + $ArgsSrc) }
if (-not (Test-Path $PanelSrc)) { throw ('AI panel source not found: ' + $PanelSrc) }

New-Item -ItemType Directory -Force -Path $OutDir | Out-Null
# Only re-copy when config/args.gn is newer, so auto-disabled args survive re-runs.
$ArgsDst = Join-Path $OutDir 'args.gn'
if (-not (Test-Path $ArgsDst) -or (Get-Item $ArgsSrc).LastWriteTimeUtc -gt (Get-Item $ArgsDst).LastWriteTimeUtc) {
    Copy-Item -LiteralPath $ArgsSrc -Destination $ArgsDst -Force
}
Write-Host ('[build] args.gn -> ' + $ArgsDst)

$GnExe = Join-Path $Root 'toolchain\gn\gn.exe'
if (-not (Test-Path $GnExe)) {
    $GnExe = Join-Path $SrcDir 'buildtools\win\gn.exe'
}
if (-not (Test-Path $GnExe)) {
    $gnCmd = Get-Command 'gn.exe' -ErrorAction SilentlyContinue
    if ($gnCmd) { $GnExe = $gnCmd.Source }
    else { throw ('gn.exe not found. Run scripts\00-toolchain.ps1 to build it from src\tools\gn.') }
}

if (-not $SkipGen) {
    Write-Host ('[build] gn gen ' + $OutDir)
    Push-Location $SrcDir
    try {
        # Chromium deletes/renames GN vars between milestones. Rather than
        # aborting the whole build, comment out the offending args.gn lines
        # and retry, printing what was disabled.
        for ($attempt = 1; $attempt -le 12; $attempt++) {
            $genOut = & $GnExe gen $OutDir 2>&1 | Out-String
            Write-Host $genOut.TrimEnd()
            if ($LASTEXITCODE -eq 0) { break }

            $dead = [regex]::Matches($genOut, 'args\.gn:(\d+):\d+: Build argument has no effect\.\s*\r?\n\s*([A-Za-z0-9_]+)') |
                ForEach-Object { [pscustomobject]@{ Line = [int]$_.Groups[1].Value; Name = $_.Groups[2].Value } } |
                Sort-Object Line -Unique

            if (-not $dead) {
                throw 'gn gen failed with an error unrelated to unknown build arguments. Read the output above.'
            }

            $argsFile = Join-Path $OutDir 'args.gn'
            $lines = [System.Collections.Generic.List[string]](Get-Content -LiteralPath $argsFile)
            foreach ($arg in $dead) {
                $idx = $arg.Line - 1
                if ($idx -ge 0 -and $idx -lt $lines.Count -and $lines[$idx] -notmatch '^\s*#') {
                    $lines[$idx] = '# [auto-disabled] ' + $lines[$idx]
                    Write-Host ('[build] this Chromium has no "' + $arg.Name + '", commented out in args.gn')
                }
            }
            [IO.File]::WriteAllLines($argsFile, $lines)
        }

        if ($LASTEXITCODE -ne 0) { throw 'gn gen still failing after disabling unknown arguments. See output above.' }
    }
    finally { Pop-Location }
}

# autoninja needs CIPD-provided tooling on some networks, so prefer plain ninja
# from toolchain\ninja and fall back to autoninja only when it is available.
$NinjaExe = Join-Path $Root 'toolchain\ninja\ninja.exe'
$AutoNinja = Join-Path $DepotToolsDir 'autoninja.bat'

Write-Host '[build] compiling chrome (first build can take many hours) ...'
Push-Location $SrcDir
try {
    if (Test-Path $NinjaExe) {
        & $NinjaExe -C $OutDir chrome
    }
    elseif (Test-Path $AutoNinja) {
        & $AutoNinja -C $OutDir chrome
    }
    else {
        throw ('Neither ninja.exe (' + $NinjaExe + ') nor autoninja.bat (' + $AutoNinja + ') was found.')
    }
    if ($LASTEXITCODE -ne 0) { throw 'Chromium compilation failed. See ninja output above.' }
}
finally { Pop-Location }

if (-not (Test-Path $ChromeExe)) { throw ('Build finished but chrome.exe is missing: ' + $ChromeExe) }

if (-not $SkipStage) {
    New-Item -ItemType Directory -Force -Path $PanelDst | Out-Null
    Copy-Item -Path (Join-Path $PanelSrc '*') -Destination $PanelDst -Recurse -Force
    Write-Host ('[build] AI panel -> ' + $PanelDst)

    if (Test-Path $ThemeSrc) {
        New-Item -ItemType Directory -Force -Path $ThemeDst | Out-Null
        Copy-Item -Path (Join-Path $ThemeSrc '*') -Destination $ThemeDst -Recurse -Force
        Write-Host ('[build] Lume theme -> ' + $ThemeDst)
    }
}

Write-Host '[build] done.'
Write-Host ('[build] chrome: ' + $ChromeExe)
