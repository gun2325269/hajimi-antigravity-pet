param(
    [switch]$SwitchOnly
)

$ErrorActionPreference = "Stop"
$RepoRoot = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
$SrcPack = Join-Path $RepoRoot "pets\hajimi"
$DstPack = Join-Path $env:USERPROFILE ".antigravity-pet\pets\hajimi"

if (-not $SwitchOnly) {
    if (-not (Test-Path (Join-Path $SrcPack "pet.json"))) {
        throw "Missing pets/hajimi/pet.json under $RepoRoot"
    }
    if (Test-Path $DstPack) { Remove-Item $DstPack -Recurse -Force }
    New-Item -ItemType Directory -Force -Path (Split-Path $DstPack) | Out-Null
    Copy-Item $SrcPack $DstPack -Recurse -Force
    Write-Host "Installed Hajimi animated pet pack to: $DstPack" -ForegroundColor Green
}

try {
    Invoke-RestMethod -Uri "http://127.0.0.1:47821/reload" -Method Post -Body '{}' -ContentType "application/json" -TimeoutSec 3 | Out-Null
    Invoke-RestMethod -Uri "http://127.0.0.1:47821/skin" -Method Post -Body '{"skin":"hajimi"}' -ContentType "application/json" -TimeoutSec 3 | Out-Null
    Write-Host "Reloaded and switched active skin to: hajimi (哈吉米)" -ForegroundColor Cyan
} catch {
    Write-Warning "AntigravityPet overlay is not responding on 127.0.0.1:47821. Launch it first via .\build.ps1 -Launch, then re-run this script."
}
