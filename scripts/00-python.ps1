# Bootstrap depot_tools without CIPD.
# The CIPD service (chrome-infra-packages.appspot.com) is unreachable on this
# network, so depot_tools cannot download its own Python. Instead we vendor a
# private copy of the system Python 3 under D:\chromium_work\toolchain, then
# point depot_tools at it.
#
#   powershell -ExecutionPolicy Bypass -File scripts\00-python.ps1

[CmdletBinding()]
param()

$ErrorActionPreference = 'Stop'

$Root        = 'D:\chromium_work'
$DepotTools  = Join-Path $Root 'depot_tools'
$PyTarget    = Join-Path $Root 'toolchain\python313'
$RelDirFile  = Join-Path $DepotTools 'python3_bin_reldir.txt'

$candidates = @(
    'C:\Users\XiangFu\AppData\Local\Programs\Python\Python313\python.exe',
    'C:\Users\XiangFu\AppData\Local\Programs\Python\Python312\python.exe'
)
$sourceExe = $candidates | Where-Object { Test-Path $_ } | Select-Object -First 1
if (-not $sourceExe) { throw 'No system Python 3.12/3.13 found. Install Python 3 first.' }
$sourceDir = Split-Path $sourceExe

if (-not (Test-Path (Join-Path $PyTarget 'python.exe'))) {
    Write-Host ('[python] vendoring ' + $sourceDir + ' -> ' + $PyTarget)
    New-Item -ItemType Directory -Force -Path $PyTarget | Out-Null
    # Skip __pycache__ and the bundled Scripts' caches; keep Lib intact.
    & robocopy $sourceDir $PyTarget /E /NFL /NDL /NJH /NJS /NP /XD __pycache__ /XF '*.pyc' | Out-Null
    if ($LASTEXITCODE -ge 8) { throw ('robocopy failed with code ' + $LASTEXITCODE) }
}
else {
    Write-Host ('[python] already vendored: ' + $PyTarget)
}

# depot_tools hardcodes a "python3.exe" name in its wrappers.
$py3 = Join-Path $PyTarget 'python3.exe'
if (-not (Test-Path $py3)) {
    [IO.File]::Copy((Join-Path $PyTarget 'python.exe'), $py3)
}

$ver = & $py3 -c "import sys; print(sys.version.split()[0]); print(sys.prefix)"
Write-Host ('[python] version: ' + ($ver -join ' | '))
if ($LASTEXITCODE -ne 0) { throw 'Vendored python3.exe does not run.' }

# Tell depot_tools where its interpreter lives (relative to depot_tools).
New-Item -ItemType Directory -Force -Path $DepotTools | Out-Null
[IO.File]::WriteAllText($RelDirFile, '..\toolchain\python313')
Write-Host ('[python] wrote ' + $RelDirFile + ' -> ..\toolchain\python313')

# vpython3 normally comes from CIPD. Point it at the same interpreter so hooks
# that merely need "a python" keep working.
$vpython = Join-Path $DepotTools 'vpython3.bat'
$shim = @(
    '@echo off',
    ':: Local shim: CIPD is unreachable on this network, so vpython3 == python3.',
    'call "%~dp0python-bin\python3.bat" %*'
) -join "`r`n"
[IO.File]::WriteAllText($vpython, $shim + "`r`n")

Write-Host '[python] done.'
Write-Host ('[python] interpreter: ' + $py3)
