<#
.SYNOPSIS
  Read-only health snapshot of this PC. Prints a score from 0 to 100 and a findings table. Changes nothing.
  The penalty for each check is listed in references/scoring.md.
#>
param([switch]$IncludeTemp)  # the temp folder walk takes about 13 s on a big folder, so it is opt-in
$ErrorActionPreference = 'SilentlyContinue'
$rows = [System.Collections.Generic.List[object]]::new()
function Add-Row($check, $reading, $penalty) {
    $sev = if ($penalty -ge 15) { 'high' } elseif ($penalty -gt 0) { 'medium' } else { 'ok' }
    $rows.Add([pscustomobject]@{ Check = $check; Reading = $reading; Penalty = $penalty; Severity = $sev })
}

# 1. Free space on each fixed drive
foreach ($v in (Get-Volume | Where-Object { $_.DriveType -eq 'Fixed' -and $_.DriveLetter -and $_.Size })) {
    $pct = [math]::Round(100 * $v.SizeRemaining / $v.Size)
    $p = if ($pct -lt 10) { 20 } elseif ($pct -lt 20) { 10 } else { 0 }
    Add-Row "Free space $($v.DriveLetter):" "$pct% of $([math]::Round($v.Size/1GB)) GB" $p
}

# 2. Memory commit pressure
$commit = [math]::Round((Get-Counter '\Memory\% Committed Bytes In Use').CounterSamples[0].CookedValue)
Add-Row 'Memory commit' "$commit% in use" $(if ($commit -gt 85) { 15 } elseif ($commit -gt 70) { 5 } else { 0 })

# 3. Uptime
$up = [math]::Round(((Get-Date) - (Get-CimInstance Win32_OperatingSystem).LastBootUpTime).TotalDays, 1)
Add-Row 'Uptime' "$up days" $(if ($up -gt 14) { 5 } else { 0 })

# 4. Pending reboot
$pending = (Test-Path 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Component Based Servicing\RebootPending') -or
           (Test-Path 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\WindowsUpdate\Auto Update\RebootRequired')
Add-Row 'Pending reboot' $(if ($pending) { 'yes' } else { 'no' }) $(if ($pending) { 5 } else { 0 })

# 5. Startup items
$startup = @(Get-CimInstance Win32_StartupCommand).Count
Add-Row 'Startup items' "$startup" $(if ($startup -gt 25) { 10 } elseif ($startup -gt 15) { 5 } else { 0 })

# 6. Last boot duration (Diagnostics-Performance event 100)
$boot = Get-WinEvent -FilterHashtable @{ LogName = 'Microsoft-Windows-Diagnostics-Performance/Operational'; Id = 100 } -MaxEvents 1
if ($boot) {
    $sec = [math]::Round(([xml]$boot.ToXml()).Event.EventData.Data.Where({ $_.Name -eq 'BootTime' }).'#text' / 1000)
    Add-Row 'Last boot time' "$sec s" $(if ($sec -gt 120) { 10 } elseif ($sec -gt 60) { 5 } else { 0 })
}

# 7. Disk health
foreach ($d in Get-PhysicalDisk) {
    Add-Row "Disk health: $($d.FriendlyName)" "$($d.HealthStatus)" $(if ($d.HealthStatus -ne 'Healthy') { 25 } else { 0 })
}

# 8. Hardware errors and unclean shutdowns in the last 30 days
$since = (Get-Date).AddDays(-30)
$whea = @(Get-WinEvent -FilterHashtable @{ LogName = 'System'; ProviderName = 'Microsoft-Windows-WHEA-Logger'; StartTime = $since }).Count
$k41  = @(Get-WinEvent -FilterHashtable @{ LogName = 'System'; ProviderName = 'Microsoft-Windows-Kernel-Power'; Id = 41; StartTime = $since }).Count
Add-Row 'Hardware errors (WHEA), 30 days' "$whea" $(if ($whea -gt 0) { 15 } else { 0 })
Add-Row 'Unclean shutdowns (Event 41), 30 days' "$k41" $(if ($k41 -gt 0) { 10 } else { 0 })

# 9. Defender real-time protection
$mp = Get-MpComputerStatus
if ($mp) { Add-Row 'Defender real-time protection' "$($mp.RealTimeProtectionEnabled)" $(if (-not $mp.RealTimeProtectionEnabled) { 10 } else { 0 }) }

# 10. Temp folder size (opt-in)
if ($IncludeTemp) {
    $tmp = [math]::Round((Get-ChildItem $env:TEMP -Recurse -Force -File | Measure-Object Length -Sum).Sum / 1GB, 1)
    Add-Row 'User temp folder' "$tmp GB" $(if ($tmp -gt 5) { 3 } else { 0 })
}

$score = [math]::Max(0, 100 - ($rows | Measure-Object Penalty -Sum).Sum)
"## Health snapshot $(Get-Date -Format 'yyyy-MM-dd HH:mm') on $env:COMPUTERNAME"
""
"Score: $score/100"
""
"| Check | Reading | Severity |"
"| --- | --- | --- |"
$rows | ForEach-Object { "| $($_.Check) | $($_.Reading) | $($_.Severity) |" }
""
"Power plan: $((powercfg /getactivescheme) -replace '^.*: ','')"
""
"Top 5 processes by memory:"
Get-Process | Sort-Object WS -Descending | Select-Object -First 5 | ForEach-Object { "- $($_.ProcessName): $([math]::Round($_.WS/1MB)) MB" }
