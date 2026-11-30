# Creates an "Office Monitor" desktop shortcut for THIS PC.
# Opening the dashboard from it locks the team chat to this PC's desk (its cat).
# install.ps1 runs this automatically. To add the shortcut to a PC that already has the agent:
#   powershell -ExecutionPolicy Bypass -File .\shortcut.ps1 -ServerUrl https://xxx.up.railway.app -Token YOUR_TOKEN
# Use the same Token as the agent (AGENT_TOKEN on Railway).

param(
    [Parameter(Mandatory=$true)][string]$ServerUrl,
    [Parameter(Mandatory=$true)][string]$Token
)

$pc = $env:COMPUTERNAME.ToUpper()

# key = HMAC-SHA256(Token, "chat:" + PC), first 32 hex chars (must match server.js deviceKey)
$hmac = New-Object System.Security.Cryptography.HMACSHA256
$hmac.Key = [Text.Encoding]::UTF8.GetBytes($Token)
$hash = $hmac.ComputeHash([Text.Encoding]::UTF8.GetBytes("chat:" + $pc))
$key = (-join ($hash | ForEach-Object { $_.ToString("x2") })).Substring(0, 32)

$url = $ServerUrl.TrimEnd('/') + "/?pc=" + [Uri]::EscapeDataString($pc) + "&k=" + $key
$content = "[InternetShortcut]`r`nURL=$url`r`n"

# All users' desktop when running as admin, otherwise this user's desktop
$targets = @("$env:PUBLIC\Desktop", [Environment]::GetFolderPath("Desktop"))
foreach ($dir in $targets) {
    try {
        $file = Join-Path $dir "Office Monitor.url"
        Set-Content -Path $file -Value $content -Encoding ASCII -ErrorAction Stop
        Write-Host "Shortcut created: $file"
        break
    } catch { }
}
