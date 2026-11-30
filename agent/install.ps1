# Installs the Office Monitor agent as a scheduled task.
# Run in PowerShell "Run as Administrator":
#   powershell -ExecutionPolicy Bypass -File .\install.ps1 -ServerUrl https://xxx.up.railway.app -Token YOUR_TOKEN
#
# -Mode User   : starts when a user logs on (needed for -ShareActiveWindow)
# -Mode System : starts at boot, even with nobody logged on (for server PCs)

param(
    [Parameter(Mandatory=$true)][string]$ServerUrl,
    [Parameter(Mandatory=$true)][string]$Token,
    [ValidateSet("User","System")][string]$Mode = "System",
    [switch]$ShareActiveWindow,
    [string]$KumaPushUrl = ""
)

$dir = "C:\ProgramData\OfficeMonitor"
New-Item -ItemType Directory -Force -Path $dir | Out-Null
Copy-Item -Force (Join-Path $PSScriptRoot "agent.ps1") "$dir\agent.ps1"

$taskArgs = "-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File `"$dir\agent.ps1`" -ServerUrl `"$ServerUrl`" -Token `"$Token`""
if ($ShareActiveWindow) { $taskArgs += " -ShareActiveWindow" }
if ($KumaPushUrl)       { $taskArgs += " -KumaPushUrl `"$KumaPushUrl`"" }

$action   = New-ScheduledTaskAction -Execute "powershell.exe" -Argument $taskArgs
$settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries `
            -ExecutionTimeLimit ([TimeSpan]::Zero) -RestartCount 999 -RestartInterval (New-TimeSpan -Minutes 1)

if ($Mode -eq "System") {
    $trigger   = New-ScheduledTaskTrigger -AtStartup
    $principal = New-ScheduledTaskPrincipal -UserId "SYSTEM" -LogonType ServiceAccount -RunLevel Highest
} else {
    $trigger   = New-ScheduledTaskTrigger -AtLogOn
    $principal = New-ScheduledTaskPrincipal -GroupId "BUILTIN\Users" -RunLevel Limited
}

Unregister-ScheduledTask -TaskName "OfficeMonitorAgent" -Confirm:$false -ErrorAction SilentlyContinue
Register-ScheduledTask -TaskName "OfficeMonitorAgent" -Action $action -Trigger $trigger `
    -Principal $principal -Settings $settings | Out-Null
Start-ScheduledTask -TaskName "OfficeMonitorAgent"

Write-Host "Installed. This PC ($env:COMPUTERNAME) should appear on the dashboard within ~10 seconds."

# desktop shortcut that opens the dashboard as this PC (locks the chat to this PC's desk)
& (Join-Path $PSScriptRoot "shortcut.ps1") -ServerUrl $ServerUrl -Token $Token
