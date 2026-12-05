# Static verification for the Lume project.
# Checks the AI panel manifest, required assets, JavaScript syntax, obvious secret
# leaks, insecure http:// endpoints, and PowerShell script syntax.
# No network access and no build required.

[CmdletBinding()]
param()

$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot '00-env.ps1')

$panelDir = Join-Path $Root 'resources\ai_panel'
$failures = New-Object System.Collections.Generic.List[string]
$warnings = New-Object System.Collections.Generic.List[string]

function Fail([string]$msg) { $failures.Add($msg) | Out-Null; Write-Host ('[FAIL] ' + $msg) }
function Warn([string]$msg) { $warnings.Add($msg) | Out-Null; Write-Host ('[WARN] ' + $msg) }
function Ok([string]$msg) { Write-Host ('[ OK ] ' + $msg) }

# ---------------------------------------------------------------------------
# 1) Manifest
# ---------------------------------------------------------------------------
$manifestPath = Join-Path $panelDir 'manifest.json'
if (-not (Test-Path $manifestPath)) {
    Fail 'manifest.json missing'
}
else {
    try {
        $manifest = Get-Content -LiteralPath $manifestPath -Raw -Encoding UTF8 | ConvertFrom-Json
        if ($manifest.manifest_version -ne 3) { Fail 'manifest_version must be 3' } else { Ok 'manifest_version = 3' }
        if (-not $manifest.key) { Fail 'manifest "key" is required for a stable component extension ID' }
        else {
            $spki = [Convert]::FromBase64String($manifest.key)
            $sha = [System.Security.Cryptography.SHA256]::Create()
            $hash = $sha.ComputeHash($spki)
            $sb = New-Object System.Text.StringBuilder
            foreach ($b in $hash[0..15]) {
                [void]$sb.Append([char](97 + ($b -shr 4)))
                [void]$sb.Append([char](97 + ($b -band 0x0F)))
            }
            Ok ('extension id = ' + $sb.ToString())
        }
        if (-not $manifest.side_panel.default_path) { Fail 'side_panel.default_path missing' } else { Ok 'side_panel.default_path set' }
        if (-not $manifest.background.service_worker) { Fail 'background.service_worker missing' } else { Ok 'MV3 service worker set' }
    }
    catch { Fail ('manifest.json is not valid JSON: ' + $_.Exception.Message) }
}

# ---------------------------------------------------------------------------
# 2) Assets referenced by the manifest
# ---------------------------------------------------------------------------
foreach ($rel in @('sidepanel.html', 'styles.css', 'background.js', 'js/app.js', 'js/providers.js', 'js/store.js', 'js/sse.js', 'js/markdown.js', 'icons/icon16.png', 'icons/icon32.png', 'icons/icon48.png', 'icons/icon128.png')) {
    $p = Join-Path $panelDir ($rel -replace '/', '\')
    if (-not (Test-Path $p)) { Fail ('missing asset: ' + $rel) }
    elseif ((Get-Item -LiteralPath $p).Length -eq 0) { Fail ('empty asset: ' + $rel) }
}
Ok 'asset inventory checked'

# ---------------------------------------------------------------------------
# 3) JavaScript syntax (requires Node.js)
# ---------------------------------------------------------------------------
$node = Get-Command 'node' -ErrorAction SilentlyContinue
if (-not $node) {
    Warn 'node not found; JavaScript syntax check skipped'
}
else {
    $jsFiles = Get-ChildItem -LiteralPath $panelDir -Recurse -Filter '*.js' -File
    $ErrorActionPreference = 'Continue'
    foreach ($js in $jsFiles) {
        $code = Get-Content -LiteralPath $js.FullName -Raw -Encoding UTF8
        $out = $code | & node --input-type=module --check 2>&1
        if ($LASTEXITCODE -ne 0) {
            $script:nodeFailed = $true
            Fail ('JS syntax error in ' + $js.Name)
            $out | Select-Object -First 8 | ForEach-Object { Write-Host ('       ' + $_) }
        }
    }
    $ErrorActionPreference = 'Stop'
    if ($script:nodeFailed) { Write-Host '[FAIL] JavaScript syntax check failed' }
    else { Ok ('checked ' + $jsFiles.Count + ' JavaScript file(s)') }
}

# ---------------------------------------------------------------------------
# 4) Security / hygiene scans
# ---------------------------------------------------------------------------
$scannable = Get-ChildItem -LiteralPath $panelDir -Recurse -File |
    Where-Object { $_.Extension -in @('.js', '.html', '.css', '.json') }

foreach ($file in $scannable) {
    $text = Get-Content -LiteralPath $file.FullName -Raw -Encoding UTF8
    if ($text -match 'https?://[^"''\s]*?\.(js|css)') { Warn ('remote script/style reference in ' + $file.Name) }
    if ($text -match '\beval\s*\(') { Fail ('eval() found in ' + $file.Name) }
    if ($text -match 'new\s+Function\s*\(') { Fail ('new Function() found in ' + $file.Name) }
    if ($text -match '(?i)(api[_-]?key|secret)\s*[:=]\s*[''"][A-Za-z0-9_\-]{16,}[''"]') {
        Warn ('possible hardcoded credential in ' + $file.Name)
    }
    if ($file.Extension -ne '.json' -and $text -match 'http://(?!localhost|127\.0\.0\.1)') {
        Warn ('plain http:// endpoint in ' + $file.Name)
    }
}
Ok 'secret / unsafe-API scan complete'

# ---------------------------------------------------------------------------
# 5) PowerShell syntax
# ---------------------------------------------------------------------------
$psFiles = Get-ChildItem -LiteralPath (Join-Path $Root 'scripts') -Filter '*.ps1' -File
foreach ($ps in $psFiles) {
    $tokens = $null
    $errors = $null
    [void][System.Management.Automation.Language.Parser]::ParseFile($ps.FullName, [ref]$tokens, [ref]$errors)
    if ($errors.Count -gt 0) {
        foreach ($e in $errors) { Fail ('PowerShell syntax: ' + $ps.Name + ' :: ' + $e.Message) }
    }
}
Ok ('checked ' + $psFiles.Count + ' PowerShell script(s)')

# ---------------------------------------------------------------------------
# Result
# ---------------------------------------------------------------------------
Write-Host ''
Write-Host ('[verify] failures: ' + $failures.Count + ', warnings: ' + $warnings.Count)
if ($failures.Count -gt 0) { exit 1 }
Write-Host '[verify] OK'
