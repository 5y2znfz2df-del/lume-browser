# Rebrand remaining user-visible "Chrome" strings to "Lume".
# Only touches message bodies and translations; never message names, IDs or URLs.
$ErrorActionPreference = 'Stop'
$root = 'D:\chromium_work\src\chrome\app'

$files = @(
  (Join-Path $root 'generated_resources.grd'),
  (Join-Path $root 'extensions_strings.grdp'),
  (Join-Path $root 'settings_strings.grdp'),
  (Join-Path $root 'chromium_strings.grd')
)
$files += (Get-ChildItem (Join-Path $root 'resources') -Filter '*.xtb' -File | ForEach-Object { $_.FullName })

$enc = New-Object System.Text.UTF8Encoding($false)
$rx = [regex]'(?<![A-Za-z])Chrome(?![A-Za-z])'
$total = 0
$touched = 0

foreach ($f in $files) {
  if (-not (Test-Path -LiteralPath $f)) { continue }
  $raw = [IO.File]::ReadAllText($f, [Text.Encoding]::UTF8)
  $nl = if ($raw.Contains("`r`n")) { "`r`n" } else { "`n" }
  $lines = $raw -split "`r?`n"
  $changed = 0
  for ($i = 0; $i -lt $lines.Count; $i++) {
    $l = $lines[$i]
    # skip XML comments, technical names and accelerator labels
    if ($l -match '<!--') { continue }
    if ($l -cmatch 'Chrome Root Store|Chrome for Testing|&Labs') { continue }
    $new = $rx.Replace($l, 'Lume')
    if ($new -ne $l) { $lines[$i] = $new; $changed++ }
  }
  if ($changed -gt 0) {
    [IO.File]::WriteAllText($f, ($lines -join $nl), $enc)
    $total += $changed
    $touched++
    Write-Host ("{0,-46} {1} lines" -f [IO.Path]::GetFileName($f), $changed)
  }
}
Write-Host ("DONE: {0} lines in {1} files" -f $total, $touched)
