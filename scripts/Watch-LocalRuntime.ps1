<#
.SYNOPSIS
  Stage origin/main for the installed app whenever it moves (opt-in hot apply).
.DESCRIPTION
  A scheduled task runs this every 2 minutes, so staging does not depend on an agent shell
  starting a hidden child after a landing. Does nothing unless local-runtime/enabled exists.
  -Install registers the task. -Uninstall removes it. -DryRun prints the sha it would stage.
#>
[CmdletBinding()]
param([switch]$Install, [switch]$Uninstall, [switch]$DryRun)
$ErrorActionPreference = 'Stop'
$taskName = 'Leonidas-LocalRuntime-Watch'

if ($Uninstall) { Unregister-ScheduledTask -TaskName $taskName -Confirm:$false; exit 0 }
if ($Install) {
    # conhost --headless runs pwsh with no window flash every 2 minutes.
    $action = New-ScheduledTaskAction -Execute 'conhost.exe' -Argument "--headless pwsh -NoProfile -File `"$PSCommandPath`""
    $trigger = New-ScheduledTaskTrigger -Once -At (Get-Date) -RepetitionInterval (New-TimeSpan -Minutes 2)
    $settings = New-ScheduledTaskSettingsSet -MultipleInstances IgnoreNew -StartWhenAvailable -ExecutionTimeLimit (New-TimeSpan -Minutes 30)
    Register-ScheduledTask -TaskName $taskName -Action $action -Trigger $trigger -Settings $settings -Force | Out-Null
    "installed: $taskName"; exit 0
}

$stateDir = Join-Path $(if ($env:T3CODE_HOME) { $env:T3CODE_HOME } else { Join-Path $HOME '.t3' }) 'userdata'
$root = Join-Path $stateDir 'local-runtime'
if (-not (Test-Path -LiteralPath (Join-Path $root 'enabled'))) { exit 0 }

$repo = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$main = Split-Path -Parent (git -C $repo rev-parse --path-format=absolute --git-common-dir)
git -C $main fetch -q origin main
if ($LASTEXITCODE) { Write-Error 'fetch failed'; exit 1 }
# The stager runs from the main checkout, so keep it on origin/main. ff-only never discards local work: it just fails.
git -C $main merge --ff-only -q origin/main 2>$null
$sha = (git -C $main rev-parse origin/main).Trim()

# shortcut: a failed or refused sha is tried once, not retried until main moves again.
$last = Join-Path $root 'watch.last'
if ((Test-Path -LiteralPath $last) -and ((Get-Content -LiteralPath $last -Raw).Trim() -eq $sha)) { exit 0 }
if (Test-Path -LiteralPath (Join-Path $root "slots/$sha/slot.json")) { exit 0 }

# A running stage skips any other sha, so wait: marking it tried now would lose it.
$lock = Join-Path $root 'stage.lock'
if ((Test-Path -LiteralPath $lock) -and ((Get-Date) - (Get-Item -LiteralPath $lock).LastWriteTime).TotalMinutes -lt 15) { exit 0 }

if ($DryRun) { "would stage $sha"; exit 0 }
Set-Content -LiteralPath $last -Value $sha
& (Join-Path $PSScriptRoot 'Stage-LocalRuntime.ps1') -Sha $sha
