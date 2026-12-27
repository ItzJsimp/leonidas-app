<#
.SYNOPSIS
  Build a new local build when main or an approved change moved, and land approved changes after 2 hours.
.DESCRIPTION
  Set-LocalChange.ps1 and the merge queue start this at once. A scheduled task also runs it every
  2 minutes, for landings from elsewhere, the 2 hour clock and the 8 AM release. Does nothing unless local-runtime/enabled exists.
  -Install registers the task. -Uninstall removes it. -DryRun prints the sha it would stage.
#>
[CmdletBinding()]
param([switch]$Install, [switch]$Uninstall, [switch]$DryRun)
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'lib/LocalRuntime.ps1')
$landAfter = [TimeSpan]::FromHours(2)
$taskName = 'Leonidas-LocalRuntime-Watch'

if ($Uninstall) { Unregister-ScheduledTask -TaskName $taskName -Confirm:$false; exit 0 }
if ($Install) {
    # conhost --headless runs pwsh with no window flash every 2 minutes.
    $action = New-ScheduledTaskAction -Execute 'conhost.exe' -Argument "--headless pwsh -NoProfile -File `"$PSCommandPath`""
    $trigger = New-ScheduledTaskTrigger -Once -At (Get-Date) -RepetitionInterval (New-TimeSpan -Minutes 2)
    $settings = New-ScheduledTaskSettingsSet -MultipleInstances IgnoreNew -StartWhenAvailable -ExecutionTimeLimit (New-TimeSpan -Minutes ($StageLimitMinutes + 5))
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
# The rest runs from a clean checkout of origin/main that nobody edits. The main checkout can stay behind for
# days when it holds unsaved work, and a task worktree disappears after its landing.
$runner = Join-Path $root 'runner'
if ($repo -ne $runner) {
    if (-not (Test-Path -LiteralPath $runner)) { git -C $main worktree add -q --detach $runner origin/main 2>&1 | Out-Null }
    else { git -C $runner checkout -q --detach --force origin/main 2>&1 | Out-Null }
    $script = Join-Path $runner 'scripts/Watch-LocalRuntime.ps1'
    if (-not (Test-Path -LiteralPath $script)) { Write-LocalStatus $root 'failed' 'The local build scripts could not update.'; exit 1 }
    & $script @PSBoundParameters
    exit $LASTEXITCODE
}
if (-not $DryRun) { try { Repair-TaskPriority $taskName } catch { Write-Warning "The task priority did not change: $_" } }
# Builds and landings give way to the apps in use. This lowers the CPU priority only, not the disk priority.
(Get-Process -Id $PID).PriorityClass = 'BelowNormal'
# Kept for people who read the main checkout. ff-only never discards local work: it just fails.
git -C $main merge --ff-only -q origin/main 2>&1 | Out-Null

# GitHub runs the 20 minute schedule of release-batch.yml only every few hours, so this computer asks at 8:00, 8:20
# and 8:40 AM Pacific. release-batch.sh still decides, so a second ask never makes a second release.
$slot = Get-ReleaseSlot ([DateTime]::UtcNow)
$slotFile = Join-Path $root 'release.last'
if ($slot -and -not $DryRun -and "$(Get-Content -LiteralPath $slotFile -ErrorAction SilentlyContinue)" -ne $slot) {
    & gh workflow run release-batch.yml -R ItzJsimp/leonidas-app *> $null
    if ($LASTEXITCODE -eq 0) { Set-Content -LiteralPath $slotFile -Value $slot }
}

if (-not $DryRun) { Remove-LandedChanges $root $main | Out-Null }
# One landing per run, in its own process: the merge checks take minutes and must not hold the build.
$due = Get-LocalChanges $root | Where-Object { $_.status -eq 'approved' -and [DateTime]::UtcNow - [DateTime]::Parse($_.approvedAt).ToUniversalTime() -ge $landAfter } | Select-Object -First 1
$landing = Get-LocalChanges $root | Where-Object status -EQ 'landing'
if ($due -and -not $landing) {
    if ($DryRun) { "would land $($due.id)" }
    else { Start-Process pwsh -WindowStyle Hidden -ArgumentList '-NoProfile', '-File', "`"$(Join-Path $PSScriptRoot 'Set-LocalChange.ps1')`"", '-Action', 'Land', '-Id', $due.id }
}
# A restart can kill a landing. After 90 minutes the change is due again. A second try is safe.
$landing | Where-Object { (Get-Item -LiteralPath (Join-Path $root "changes/$($_.id).json")).LastWriteTime -lt (Get-Date).AddMinutes(-90) } |
    ForEach-Object { if (-not $DryRun) { Update-LocalChange $root $_.id @{ status = 'approved'; error = '' } } }

$installedExe = Join-Path $env:LOCALAPPDATA 'Programs/t3code/Leonidas Code.exe'
$last = Join-Path $root 'watch.last'
$lock = Join-Path $root 'stage.lock'
# A change that arrives during a build starts the next build at once.
foreach ($round in 1..5) {
    $sha = (git -C $main rev-parse origin/main).Trim()
    $version = if (Test-Path -LiteralPath $installedExe) { (Get-Item -LiteralPath $installedExe).VersionInfo.ProductVersion } else { '' }
    $key = (@($sha, $version) + @(Get-LocalChanges $root | ForEach-Object { "$($_.id)@$($_.sha)" })) -join ' '
    # shortcut: a failed build is tried once, not retried until main or a change moves again.
    if ((Test-Path -LiteralPath $last) -and ((Get-Content -LiteralPath $last -Raw).Trim() -eq $key)) { exit 0 }
    # A running stage would refuse this one. Its own watcher picks the new key up when it ends.
    if ((Test-Path -LiteralPath $lock) -and ((Get-Date) - (Get-Item -LiteralPath $lock).LastWriteTime).TotalMinutes -lt ($StageLimitMinutes + 1)) { exit 0 }
    if ($DryRun) { "would stage $key"; exit 0 }
    Set-Content -LiteralPath $last -Value $key
    & (Join-Path $PSScriptRoot 'Stage-LocalRuntime.ps1') -Sha $sha
}
