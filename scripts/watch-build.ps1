# Lume build watchdog.
#
# Runs forever (until chrome.exe appears), checking every N minutes:
#   - if chrome.exe exists            -> stop, the build is done
#   - if a ninja process is building  -> nothing to do
#   - otherwise                       -> relaunch "ninja chrome"
#
# Why this exists: long Chromium builds die on a single missing file and then
# sit idle for hours. This script makes the build self-healing overnight.
#
# Every (re)start is appended to out\watchdog.log together with the last progress
# line, so it is obvious afterwards how many interruptions happened and where.

[CmdletBinding()]
param(
    [int]$IntervalMinutes = 5,
    # Give up only after this many restarts that make no forward progress.
    [int]$MaxStalledRestarts = 8
)

$ErrorActionPreference = 'Continue'

$Root      = 'D:\chromium_work'
$SrcDir    = Join-Path $Root 'src'
$OutDir    = Join-Path $Root 'out\Release'
$BuildLog  = Join-Path $Root 'out\build-release.log'
$WatchLog  = Join-Path $Root 'out\watchdog.log'
$NinjaExe  = Join-Path $Root 'toolchain\ninja\ninja.exe'
$ChromeExe = Join-Path $OutDir 'chrome.exe'

# Toolchain / cache locations must match the interactive build exactly, otherwise
# the restarted ninja would use a different compiler and redo everything.
$env:DEPOT_TOOLS_WIN_TOOLCHAIN = '0'
$env:DEPOT_TOOLS_UPDATE        = '0'
$env:GYP_MSVS_OVERRIDE_PATH    = Join-Path $Root 'toolchain\vs'
$env:vs2022_install            = Join-Path $Root 'toolchain\vs'
$env:WINDOWSSDKDIR             = 'C:\Program Files (x86)\Windows Kits\10'
$env:GOROOT                    = Join-Path $SrcDir 'third_party\dawn\tools\golang\windows-amd64'
$env:GOPATH                    = Join-Path $Root 'cache\gopath'
$env:GOMODCACHE                = Join-Path $Root 'cache\gopath\pkg\mod'
$env:GOPROXY                   = 'https://goproxy.cn,direct'
$env:GOTOOLCHAIN               = 'local'
$depotTools = Join-Path $Root 'depot_tools'
if (($env:PATH -split ';') -notcontains $depotTools) {
    $env:PATH = $depotTools + ';' + $env:PATH
}

function Write-Watch {
    param([string]$Message)
    $line = (Get-Date).ToString('MM-dd HH:mm:ss') + '  ' + $Message
    Add-Content -LiteralPath $WatchLog -Value $line -Encoding utf8
    Write-Host $line
}

function Get-LastProgress {
    if (-not (Test-Path $BuildLog)) { return '(no log)' }
    $tail = Get-Content -LiteralPath $BuildLog -Tail 60 -ErrorAction SilentlyContinue
    $steps = @($tail | Select-String -Pattern '^\[\d+/\d+\]')
    if ($steps.Count -gt 0) { return $steps[-1].Line }
    return '(no step line)'
}

function Get-BuildNinjaProcesses {
    # Match on the command line so unrelated ninja.exe processes are ignored.
    Get-CimInstance Win32_Process -Filter "Name = 'ninja.exe'" -ErrorAction SilentlyContinue |
        Where-Object { $_.CommandLine -and $_.CommandLine -like ('*' + $OutDir + '*') }
}

function Start-Build {
    # cmd.exe is used so ninja's stderr and stdout both land in the same log file.
    # The ">>" append keeps earlier output, which is what the progress parser reads.
    $args = '"{0}" -C "{1}" chrome >> "{2}" 2>&1' -f $NinjaExe, $OutDir, $BuildLog
    Start-Process -FilePath 'cmd.exe' -ArgumentList '/c', $args -WindowStyle Hidden | Out-Null
}

New-Item -ItemType Directory -Force -Path (Split-Path -Parent $WatchLog) | Out-Null
Write-Watch ('watchdog start (interval {0} min)' -f $IntervalMinutes)

$lastProgress   = ''
$stalled        = 0
$restarts       = 0

while ($true) {
    if (Test-Path $ChromeExe) {
        Write-Watch 'chrome.exe found - build finished, watchdog exiting'
        break
    }

    $procs = @(Get-BuildNinjaProcesses)
    $progress = Get-LastProgress

    if ($procs.Count -gt 0) {
        # Healthy: a ninja process is compiling. Track progress to detect a
        # process that is alive but wedged on the same step.
        if ($progress -eq $lastProgress) {
            $stalled++
        } else {
            $stalled = 0
        }
        if ($stalled -ge $MaxStalledRestarts) {
            Write-Watch ('WARNING: no progress for {0} checks at: {1}' -f $stalled, $progress)
        }
        Write-Watch ('running  ' + $progress)
    }
    else {
        if ($progress -eq $lastProgress) {
            $stalled++
        } else {
            $stalled = 0
        }
        if ($stalled -ge $MaxStalledRestarts) {
            Write-Watch ('GIVING UP: {0} restarts without progress; last: {1}' -f $stalled, $progress)
            break
        }
        $restarts++
        Write-Watch ('restart #{0}  from: {1}' -f $restarts, $progress)
        Start-Build
        Start-Sleep -Seconds 20
        Write-Watch ('after restart: ' + (Get-LastProgress))
    }

    $lastProgress = $progress
    Start-Sleep -Seconds ($IntervalMinutes * 60)
}

Write-Watch 'watchdog stopped'
