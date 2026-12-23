# Optional Authenticode signing for the Windows release artefacts.
#
# Runs after `npm run tauri build` and before scripts/package_release.py. It only signs when
# WINDOWS_CERTIFICATE_PFX_BASE64 (the base64 of a code-signing .pfx) and WINDOWS_CERTIFICATE_PASSWORD
# are present in the environment; otherwise it prints a notice and exits 0, leaving the build unsigned
# exactly as before. The NSIS installer is signed too, which changes its bytes, so the updater
# signature (.sig) is refreshed afterwards with `tauri signer sign` (needs TAURI_SIGNING_PRIVATE_KEY
# and TAURI_SIGNING_PRIVATE_KEY_PASSWORD).

$ErrorActionPreference = "Stop"

if (-not $env:WINDOWS_CERTIFICATE_PFX_BASE64) {
    Write-Host "WINDOWS_CERTIFICATE_PFX_BASE64 is not set - skipping Authenticode signing (binaries stay unsigned)."
    exit 0
}

$root = Split-Path -Parent $PSScriptRoot
$ver = (Get-Content (Join-Path $root "src-tauri\tauri.conf.json") -Raw | ConvertFrom-Json).version
$app = Join-Path $root "src-tauri\target\release\rebellpack-studio.exe"
$bundle = Join-Path $root "src-tauri\target\release\bundle\nsis"
$setup = Join-Path $bundle "RebellPack Studio_${ver}_x64-setup.exe"

$signtool = Get-ChildItem "${env:ProgramFiles(x86)}\Windows Kits\10\bin\*\x64\signtool.exe" -ErrorAction SilentlyContinue |
    Sort-Object FullName -Descending | Select-Object -First 1
if (-not $signtool) {
    $signtool = Get-ChildItem "$env:ProgramFiles\Windows Kits\10\bin\*\x64\signtool.exe" -ErrorAction SilentlyContinue |
        Sort-Object FullName -Descending | Select-Object -First 1
}
if (-not $signtool) { throw "signtool.exe not found - the Windows SDK is missing on this runner" }

$pfx = Join-Path ([IO.Path]::GetTempPath()) "rebellpack-codesign.pfx"
[IO.File]::WriteAllBytes($pfx, [Convert]::FromBase64String($env:WINDOWS_CERTIFICATE_PFX_BASE64))
try {
    foreach ($file in @($app, $setup)) {
        & $signtool.FullName sign /fd SHA256 /td SHA256 /tr "http://timestamp.digicert.com" /f $pfx /p "$env:WINDOWS_CERTIFICATE_PASSWORD" "$file"
        if ($LASTEXITCODE -ne 0) { throw "signtool sign failed for $file (exit $LASTEXITCODE)" }
        Write-Host "Authenticode-signed $file"
    }
} finally {
    Remove-Item $pfx -ErrorAction SilentlyContinue
}

# The installer bytes changed after Tauri computed its updater signature, so sign it again.
# Push-Location so `npx --no-install tauri` finds the project's local @tauri-apps/cli regardless of cwd.
if (-not $env:TAURI_SIGNING_PRIVATE_KEY) { throw "TAURI_SIGNING_PRIVATE_KEY is not set - cannot refresh the updater signature" }
Push-Location $root
try {
    & npx --no-install tauri signer sign "$setup"
    if ($LASTEXITCODE -ne 0) { throw "tauri signer sign failed (exit $LASTEXITCODE)" }
} finally {
    Pop-Location
}
Write-Host "Refreshed the updater signature for $setup"
