<#
.SYNOPSIS
  Stops the Dev Ledger server completely.

.DESCRIPTION
  Stop-ScheduledTask only ends the hidden PowerShell window, and the Node server it started keeps running
  and holding port 3000. This stops the task, then ends any Node process listening on 127.0.0.1:3000 or
  running from this repository. Other Node programs are left alone.
#>
$ErrorActionPreference = "Stop"
$repo = (Resolve-Path (Join-Path $PSScriptRoot "..\..")).Path

Stop-ScheduledTask -TaskName "Dev Ledger" -ErrorAction SilentlyContinue

$ids = @()
$ids += Get-NetTCPConnection -LocalPort 3000 -State Listen -ErrorAction SilentlyContinue | Select-Object -ExpandProperty OwningProcess
$ids += Get-CimInstance Win32_Process -Filter "Name = 'node.exe'" |
  Where-Object { $_.CommandLine -and $_.CommandLine.IndexOf($repo, [StringComparison]::OrdinalIgnoreCase) -ge 0 } |
  Select-Object -ExpandProperty ProcessId

foreach ($id in ($ids | Where-Object { $_ } | Sort-Object -Unique)) {
  $process = Get-Process -Id $id -ErrorAction SilentlyContinue
  if ($process -and $process.ProcessName -eq "node") { Stop-Process -Id $id -Force; Write-Host "Stopped Dev Ledger server (process $id)." }
}

for ($i = 0; $i -lt 20 -and (Get-NetTCPConnection -LocalPort 3000 -State Listen -ErrorAction SilentlyContinue); $i++) { Start-Sleep -Milliseconds 250 }
if (Get-NetTCPConnection -LocalPort 3000 -State Listen -ErrorAction SilentlyContinue) { throw "Something other than Dev Ledger is still using port 3000." }
