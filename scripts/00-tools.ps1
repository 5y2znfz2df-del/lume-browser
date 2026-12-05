# Install the packaging toolchain (Inno Setup 6) under D:\chromium_work\toolchain.
# Nothing is written to C: except the unavoidable per-user registry entry.
#
#   powershell -ExecutionPolicy Bypass -File scripts\00-tools.ps1
#
# The installer is downloaded to D:\chromium_work\cache and verified by its
# Authenticode signature before running. Use -Force to reinstall.

[CmdletBinding()]
param(
    [switch]$Force
)

$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot '00-env.ps1')

$Version   = '6.7.4'
$CacheDir  = Join-Path $Root 'cache'
$Installer = Join-Path $CacheDir ('innosetup-' + $Version + '.exe')
$InstallDir = Join-Path $Root 'toolchain\innosetup'
$Iscc      = Join-Path $InstallDir 'ISCC.exe'

New-Item -ItemType Directory -Force -Path $CacheDir | Out-Null

if ((Test-Path $Iscc) -and -not $Force) {
    Write-Host ('[tools] Inno Setup already present: ' + $Iscc)
    exit 0
}

# GitHub release assets are unreachable from some networks; try the direct host,
# then a mirror. Nothing is installed until the signature checks out.
$urls = @(
    'https://github.com/jrsoftware/issrc/releases/download/is-6_7_4/innosetup-6.7.4.exe',
    'https://ghfast.top/https://github.com/jrsoftware/issrc/releases/download/is-6_7_4/innosetup-6.7.4.exe'
)

if (-not (Test-Path $Installer) -or (Get-Item $Installer).Length -lt 5MB) {
    $downloaded = $false
    foreach ($url in $urls) {
        Write-Host ('[tools] downloading ' + $url)
        & curl.exe --ssl-no-revoke -sSL -m 280 $url -o $Installer
        if ((Test-Path $Installer) -and (Get-Item $Installer).Length -gt 5MB) {
            $downloaded = $true
            break
        }
        Write-Host '[tools] download failed, trying next source'
    }
    if (-not $downloaded) {
        throw 'Could not download Inno Setup. Download it manually and pass -Installer <path>.'
    }
}

$sig = Get-AuthenticodeSignature -LiteralPath $Installer
if ($sig.Status -ne 'Valid') {
    throw ('Inno Setup installer signature invalid: ' + $sig.Status)
}
Write-Host ('[tools] signature ok: ' + $sig.SignerCertificate.Subject)

Write-Host ('[tools] installing to ' + $InstallDir)
$proc = Start-Process -FilePath $Installer -PassThru -Wait -ArgumentList @(
    '/VERYSILENT', '/SUPPRESSMSGBOXES', '/NORESTART', '/CURRENTUSER',
    ('/DIR=' + $InstallDir)
)
if ($proc.ExitCode -ne 0) { throw ('Inno Setup install failed, exit code ' + $proc.ExitCode) }
if (-not (Test-Path $Iscc)) { throw ('ISCC.exe missing after install: ' + $Iscc) }

Write-Host ('[tools] ready: ' + $Iscc)
