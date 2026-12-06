<#
.SYNOPSIS
  Updates Dev Ledger to the latest version and restarts it.

.DESCRIPTION
  Stops the server, pulls the latest code, installs dependencies, builds, and starts the "Dev Ledger" task again.
  Your database, .env.local and backups are not touched. Use -RestartOnly to just restart the server.

.EXAMPLE
  powershell -ExecutionPolicy Bypass -File scripts\windows\update.ps1
.EXAMPLE
  powershell -ExecutionPolicy Bypass -File scripts\windows\update.ps1 -RestartOnly
#>
param([switch]$RestartOnly)
$ErrorActionPreference = "Stop"
$repo = (Resolve-Path (Join-Path $PSScriptRoot "..\..")).Path
Set-Location -LiteralPath $repo

& (Join-Path $PSScriptRoot "stop.ps1")

if (-not $RestartOnly) {
  git pull --ff-only; if ($LASTEXITCODE) { throw "git pull failed. Dev Ledger is stopped; fix the error and run this again." }
  npm ci; if ($LASTEXITCODE) { throw "npm ci failed. Dev Ledger is stopped; fix the error and run this again." }
  npm run build; if ($LASTEXITCODE) { throw "The build failed. Dev Ledger is stopped; fix the error and run this again." }
}

Start-ScheduledTask -TaskName "Dev Ledger"
for ($i = 0; $i -lt 60; $i++) {
  try { Invoke-WebRequest -UseBasicParsing -Uri "http://127.0.0.1:3000/manifest.webmanifest" -TimeoutSec 2 | Out-Null; Write-Host "Dev Ledger is running: http://127.0.0.1:3000"; exit 0 }
  catch { Start-Sleep -Milliseconds 500 }
}
throw "Dev Ledger did not start within 30 seconds. See $env:LOCALAPPDATA\DevLedger\logs\server.log"
