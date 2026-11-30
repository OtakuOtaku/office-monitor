# Updates the Office Monitor agent on a PC where install.ps1 was already run.
# Copies the new agent.ps1 and restarts the scheduled task (keeps the same ServerUrl / Token).
# Run in PowerShell "Run as Administrator" from this folder:
#   powershell -ExecutionPolicy Bypass -File .\update.ps1

$dir = "C:\ProgramData\OfficeMonitor"
if (-not (Get-ScheduledTask -TaskName "OfficeMonitorAgent" -ErrorAction SilentlyContinue)) {
    Write-Host "Agent is not installed on this PC. Run install.ps1 instead." -ForegroundColor Yellow
    exit 1
}
Stop-ScheduledTask -TaskName "OfficeMonitorAgent" -ErrorAction SilentlyContinue
Copy-Item -Force (Join-Path $PSScriptRoot "agent.ps1") "$dir\agent.ps1"
Start-ScheduledTask -TaskName "OfficeMonitorAgent"
Write-Host "Updated. $env:COMPUTERNAME will send the new data within ~10 seconds."
