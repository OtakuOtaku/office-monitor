# Run as Administrator
Stop-ScheduledTask -TaskName "OfficeMonitorAgent" -ErrorAction SilentlyContinue
Unregister-ScheduledTask -TaskName "OfficeMonitorAgent" -Confirm:$false -ErrorAction SilentlyContinue
Remove-Item -Recurse -Force "C:\ProgramData\OfficeMonitor" -ErrorAction SilentlyContinue
Write-Host "Office Monitor agent removed."
