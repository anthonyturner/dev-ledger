<#
.SYNOPSIS
  Starts Dev Ledger when you sign in to Windows, and backs it up every day.

.DESCRIPTION
  Registers two scheduled tasks for the current user (no administrator rights needed):
    "Dev Ledger"         at sign-in: runs `npm start` hidden, bound to 127.0.0.1:3000; restarts if it stops.
    "Dev Ledger backup"  daily at the given time: runs `npm run db:backup -- <BackupDir> --keep <Keep>`.
  Logs go to %LOCALAPPDATA%\DevLedger\logs. Run from the repository folder after `npm ci` and `npm run build`.

.EXAMPLE
  powershell -ExecutionPolicy Bypass -File scripts\windows\install-startup.ps1 -BackupDir "D:\DevLedgerBackups"
.EXAMPLE
  powershell -ExecutionPolicy Bypass -File scripts\windows\install-startup.ps1 -Uninstall
.EXAMPLE
  powershell -ExecutionPolicy Bypass -File scripts\windows\install-startup.ps1 -BackupOnly -BackupDir "D:\DevLedgerBackups"
  With the desktop app: only the daily backup task (of DATABASE_URL in .env.local); removes the always-on server task.
#>
param(
  [string]$BackupDir = (Join-Path $env:USERPROFILE "DevLedger\backups"),
  [int]$Keep = 30,
  [string]$BackupTime = "21:00",
  [switch]$Uninstall,
  [switch]$BackupOnly
)
$ErrorActionPreference = "Stop"
$repo = (Resolve-Path (Join-Path $PSScriptRoot "..\..")).Path
$logs = Join-Path $env:LOCALAPPDATA "DevLedger\logs"
$names = @("Dev Ledger", "Dev Ledger backup")

if ($Uninstall) {
  & (Join-Path $PSScriptRoot "stop.ps1")
  foreach ($name in $names) { Unregister-ScheduledTask -TaskName $name -Confirm:$false -ErrorAction SilentlyContinue }
  Write-Host "Removed the Dev Ledger scheduled tasks. Your database and backups were not touched."
  exit 0
}

if (-not $BackupOnly -and -not (Test-Path (Join-Path $repo ".next\BUILD_ID"))) { throw "Build first: run 'npm ci' and 'npm run build' in $repo" }
if (-not (Test-Path (Join-Path $repo ".env.local"))) { throw "Create .env.local from .env.example first (see SETUP.md)." }
$npm = (Get-Command npm.cmd -ErrorAction Stop).Source
New-Item -ItemType Directory -Force -Path $logs, $BackupDir | Out-Null

function Hidden-Action([string]$command) {
  $script = "Set-Location -LiteralPath '$repo'; $command"
  New-ScheduledTaskAction -Execute "powershell.exe" -Argument "-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -Command `"$script`""
}

$backup = Hidden-Action "& '$npm' run db:backup -- '$BackupDir' --keep $Keep *>> '$logs\backup.log'"
$backupSettings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable
Register-ScheduledTask -TaskName "Dev Ledger backup" -Force -Action $backup -Settings $backupSettings `
  -Trigger (New-ScheduledTaskTrigger -Daily -At $BackupTime) -Description "Daily Dev Ledger backup to $BackupDir" | Out-Null

if ($BackupOnly) {
  # The desktop app runs its own server, so the always-on one isn't needed.
  & (Join-Path $PSScriptRoot "stop.ps1")
  Unregister-ScheduledTask -TaskName "Dev Ledger" -Confirm:$false -ErrorAction SilentlyContinue
  Write-Host "Daily backup at $BackupTime to $BackupDir, keeping the newest $Keep. Logs: $logs"
  exit 0
}

$user = "$env:USERDOMAIN\$env:USERNAME"
$server = Hidden-Action "& '$npm' start *>> '$logs\server.log'"
$serverSettings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit ([TimeSpan]::Zero) `
  -RestartCount 5 -RestartInterval (New-TimeSpan -Minutes 1) -MultipleInstances IgnoreNew
Register-ScheduledTask -TaskName "Dev Ledger" -Force -Action $server -Settings $serverSettings `
  -Trigger (New-ScheduledTaskTrigger -AtLogOn -User $user) -Description "Dev Ledger on http://127.0.0.1:3000" | Out-Null

& (Join-Path $PSScriptRoot "stop.ps1")
Start-ScheduledTask -TaskName "Dev Ledger"
Write-Host "Dev Ledger will start at sign-in (started now): http://127.0.0.1:3000"
Write-Host "Daily backup at $BackupTime to $BackupDir, keeping the newest $Keep. Logs: $logs"
