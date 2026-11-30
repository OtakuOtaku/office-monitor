# Office Monitor agent for Windows (PowerShell 5.1+)
# Sends this PC's status to the Office Monitor web every few seconds.
# Outbound HTTPS only - no ports to open.

param(
    [string]$ServerUrl = "https://YOUR-APP.up.railway.app",
    [string]$Token = "CHANGE_ME",
    [int]$IntervalSec = 10,
    # Show the title of the window the user is working in.
    # Keep $false unless users have been told (PDPA).
    [switch]$ShareActiveWindow,
    # Optional: Uptime Kuma Push URL for this PC (gives Kuma down-alerts too)
    [string]$KumaPushUrl = ""
)

$ErrorActionPreference = "SilentlyContinue"
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

if ($ShareActiveWindow) {
    Add-Type @"
using System;
using System.Text;
using System.Runtime.InteropServices;
public class FgWin {
    [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
    [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
}
"@
}

$cores = (Get-CimInstance Win32_ComputerSystem).NumberOfLogicalProcessors
if (-not $cores) { $cores = 1 }

function Get-ActiveWindow {
    $h = [FgWin]::GetForegroundWindow()
    if ($h -eq [IntPtr]::Zero) { return $null }
    $sb = New-Object System.Text.StringBuilder 512
    [void][FgWin]::GetWindowText($h, $sb, 512)
    $procId = [uint32]0
    [void][FgWin]::GetWindowThreadProcessId($h, [ref]$procId)
    $p = Get-Process -Id $procId
    return @{ app = $p.ProcessName; title = $sb.ToString() }
}

function Get-Status {
    # Using CIM perf classes (counter names are not localized, works on Thai Windows)
    $cpu = (Get-CimInstance Win32_PerfFormattedData_PerfOS_Processor -Filter "Name='_Total'").PercentProcessorTime
    $os  = Get-CimInstance Win32_OperatingSystem
    $ramTotal = [math]::Round($os.TotalVisibleMemorySize / 1MB, 1)
    $ramUsed  = [math]::Round(($os.TotalVisibleMemorySize - $os.FreePhysicalMemory) / 1MB, 1)
    $uptimeH  = [math]::Round(((Get-Date) - $os.LastBootUpTime).TotalHours, 1)

    # CPU per program: instances like "Code", "Code#1", "Code#2" are added up into "Code"
    $cpuByName = @{}
    Get-CimInstance Win32_PerfFormattedData_PerfProc_Process |
        Where-Object { $_.Name -ne "_Total" -and $_.Name -ne "Idle" } |
        ForEach-Object {
            $n = $_.Name -replace '#\d+$', ''
            $cpuByName[$n] = [double]$cpuByName[$n] + $_.PercentProcessorTime / $cores
        }
    $top = $cpuByName.GetEnumerator() |
        Where-Object { $_.Value -gt 0 } |
        Sort-Object Value -Descending |
        Select-Object -First 5 |
        ForEach-Object { @{ name = $_.Key; cpu = [math]::Round($_.Value, 1) } }

    # Apps open in the user's session (skips Windows' own programs and background helpers)
    $skip = @("msedgewebview2", "conhost", "MicrosoftEdgeUpdate", "GoogleUpdate", "OneDrive.Sync.Service", "CrossDeviceResume")
    $apps = Get-Process |
        Where-Object { $_.SessionId -gt 0 -and $_.Path -and
                       -not $_.Path.StartsWith($env:windir, [StringComparison]::OrdinalIgnoreCase) -and
                       $skip -notcontains $_.Name } |
        Group-Object Name |
        ForEach-Object {
            $p = $_.Group[0]
            $desc = $p.Description
            if (-not $desc) { $desc = $p.Product }
            if (-not $desc) { $desc = $_.Name }
            @{
                name  = $_.Name
                desc  = $desc
                memMB = [math]::Round((($_.Group | Measure-Object WorkingSet64 -Sum).Sum) / 1MB)
                cpu   = [math]::Round([double]$cpuByName[$_.Name], 1)
            }
        } |
        Sort-Object @{ Expression = { $_.cpu }; Descending = $true }, @{ Expression = { $_.memMB }; Descending = $true } |
        Select-Object -First 8

    $user = (Get-CimInstance Win32_ComputerSystem).UserName

    $status = [ordered]@{
        hostname  = $env:COMPUTERNAME
        user      = $user
        os        = $os.Caption
        cpu       = [int]$cpu
        ramUsedGB = $ramUsed
        ramTotalGB= $ramTotal
        uptimeH   = $uptimeH
        topProcs  = @($top)
        apps      = @($apps)
    }
    if ($ShareActiveWindow) { $status.activeWindow = Get-ActiveWindow }
    return $status
}

$headers = @{ Authorization = "Bearer $Token" }
$endpoint = $ServerUrl.TrimEnd('/') + "/api/report"

while ($true) {
    try {
        $body = Get-Status | ConvertTo-Json -Depth 4 -Compress
        $bytes = [Text.Encoding]::UTF8.GetBytes($body)
        Invoke-RestMethod -Uri $endpoint -Method Post -Headers $headers `
            -ContentType "application/json; charset=utf-8" -Body $bytes -TimeoutSec 8 | Out-Null
    } catch { }
    if ($KumaPushUrl) {
        try { Invoke-WebRequest -Uri $KumaPushUrl -UseBasicParsing -TimeoutSec 8 | Out-Null } catch { }
    }
    Start-Sleep -Seconds $IntervalSec
}
