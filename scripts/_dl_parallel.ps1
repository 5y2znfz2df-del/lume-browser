param(
  [Parameter(Mandatory=$true)][string]$ObjectName,   # e.g. Win/rust-toolchain-xxx.tar.xz
  [Parameter(Mandatory=$true)][string]$OutFile,
  [int]$Parts = 8
)

$ErrorActionPreference = 'Stop'
$enc = [uri]::EscapeDataString($ObjectName)
$url = "https://storage.googleapis.com/download/storage/v1/b/chromium-browser-clang/o/$enc`?alt=media"

# Query total size with a 1-byte range request.
$hdr = & curl.exe -s -D - -o NUL --max-time 60 -r 0-0 $url
$total = $null
foreach ($line in $hdr) {
  if ($line -match 'Content-Range:\s*bytes\s+\d+-\d+/(\d+)') { $total = [int64]$Matches[1] }
}
if (-not $total) { throw "Unable to determine object size for $ObjectName" }
Write-Output ("object size: {0:N0} bytes, parts={1}" -f $total, $Parts)

$chunk = [int64][math]::Ceiling($total / $Parts)
$partDir = Split-Path -Parent $OutFile
$baseName = Split-Path -Leaf $OutFile
$procs = @()
$partFiles = @()
for ($i = 0; $i -lt $Parts; $i++) {
  $start = [int64]$i * $chunk
  $end = [int64](($start + $chunk) - 1)
  if ($end -ge $total) { $end = $total - 1 }
  $pf = Join-Path $partDir ("{0}.part{1}" -f $baseName, $i)
  $partFiles += $pf
  $args = @('-sS','-L','--retry','10','--retry-delay','2','--max-time','3600','-r',("$start-$end"),'-o',$pf,$url)
  $procs += Start-Process -FilePath 'curl.exe' -ArgumentList $args -NoNewWindow -PassThru
}
Write-Output "started $($procs.Count) parallel downloads"
$procs | Wait-Process
foreach ($p in $procs) {
  if ($p.ExitCode -ne 0) { throw ("curl part failed with exit code {0}" -f $p.ExitCode) }
}

# Concatenate parts in order.
$fs = [System.IO.File]::Create($OutFile)
try {
  foreach ($pf in $partFiles) {
    if (-not (Test-Path $pf)) { throw "missing part $pf" }
    $in = [System.IO.File]::OpenRead($pf)
    try { $in.CopyTo($fs) } finally { $in.Dispose() }
  }
} finally { $fs.Dispose() }

$len = (Get-Item $OutFile).Length
Write-Output ("assembled: {0:N0} bytes (expected {1:N0})" -f $len, $total)
if ($len -ne $total) { throw "size mismatch" }
foreach ($pf in $partFiles) { Remove-Item $pf -Force }
Write-Output "done"
