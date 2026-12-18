<#
.SYNOPSIS
  Registers the "Leonidas CI Healer" scheduled task (current user, no admin): every 15 minutes it
  runs Invoke-CiHealer.ps1, which only starts an AI run when a run on main failed on code.
  Remove it with: Unregister-ScheduledTask -TaskName 'Leonidas CI Healer' -Confirm:$false
#>
$ErrorActionPreference = 'Stop'
$taskName = 'Leonidas CI Healer'
$pwsh = (Get-Command pwsh -ErrorAction Stop).Source
# Store updates change the versioned path; the WindowsApps alias survives them.
if ($pwsh -match 'WindowsApps\\Microsoft\.PowerShell_') { $pwsh = Join-Path $env:LOCALAPPDATA 'Microsoft\WindowsApps\pwsh.exe' }
# Agent worktrees under C:/lcw are recycled. A task that points inside one loses its script.
$here = [IO.Path]::GetFullPath($PSScriptRoot)
if ($here -match '^[A-Za-z]:[\\/]lcw[\\/]') { throw "Refusing to register from a pooled worktree ($here). Run it from the main checkout." }
$script = Join-Path $PSScriptRoot 'Invoke-CiHealer.ps1'
$action = New-ScheduledTaskAction -Execute $pwsh -WorkingDirectory (Split-Path -Parent $PSScriptRoot) `
    -Argument "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$script`""
$settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries `
    -StartWhenAvailable -Hidden -ExecutionTimeLimit (New-TimeSpan -Hours 2) -MultipleInstances IgnoreNew
$trigger = New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(1) -RepetitionInterval (New-TimeSpan -Minutes 15)
Register-ScheduledTask -TaskName $taskName -Force -Settings $settings -Action $action -Trigger $trigger `
    -Principal (New-ScheduledTaskPrincipal -UserId $env:USERNAME -LogonType S4U -RunLevel Limited) | Out-Null
Write-Output "Registered '$taskName' (every 15 minutes). Log: $env:LOCALAPPDATA/LeonidasCiHealer/healer.log"
