# Lume / Chromium build helper
# Applies Chromium's trusted-types modifications to the TypeScript 7 (tsgo)
# package lib.dom.d.ts. Chromium ships a patched tsc via CIPD; when the
# official npm tarball is used instead, tsc rejects valid WebUI code such as
#   template.innerHTML = (string | TrustedHTML)
# Mirrors third_party/node/patches/typescript.patch. Idempotent.

$ErrorActionPreference = 'Stop'

$lib = 'D:\chromium_work\src\third_party\typescript\windows-amd64\src\lib\lib.dom.d.ts'
if (-not (Test-Path $lib)) {
  Write-Host "skip: $lib not found (TypeScript package not installed yet)"
  exit 0
}

$text = Get-Content -Raw -LiteralPath $lib

if ($text.Contains('Chromium modification to work around')) {
  Write-Host 'already patched'
  exit 0
}

$text = $text.Replace(
  "    innerHTML: string;",
  @'
    // Chromium modification to work around
    // https://github.com/microsoft/TypeScript/issues/30024.
    get innerHTML(): string;
    set innerHTML(html: string|TrustedHTML);
'@.TrimEnd("`r", "`n"))

$text = $text.Replace(
  '    hidden: boolean | "until-found";',
  @'
    // Chromium modification since a lot of errors are thrown when `hidden` is boolean|"until-found"
    hidden: boolean;
'@.TrimEnd("`r", "`n"))

$text = $text.Replace(
  @'
     * [MDN Reference](https://developer.mozilla.org/docs/Web/API/HTMLScriptElement/src)
     */
    src: string;
'@.TrimEnd("`r", "`n"),
  @'
     * [MDN Reference](https://developer.mozilla.org/docs/Web/API/HTMLScriptElement/src)
     */
    // Chromium modification to work around
    // https://github.com/microsoft/TypeScript/issues/30024.
    get src(): string;
    set src(url: string|TrustedScriptURL);
'@.TrimEnd("`r", "`n"))

Set-Content -LiteralPath $lib -Value $text -NoNewline
Write-Host "patched $lib"
