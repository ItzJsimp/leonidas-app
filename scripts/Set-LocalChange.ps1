<#
.SYNOPSIS
  Put an approved branch in the owner's installed app now, and land it on main 2 hours later.
.DESCRIPTION
  Run Approve only after the owner said yes to the change in the chat.
  -Action Approve  Record the branch tip and build main plus all approved changes.
  -Action Update   Same change, new commits: a fix after a conflict or a failed landing. Keeps the landing time.
  -Action Remove   Take the change out of the local build. It never lands. The branch stays.
  -Action Land     Land now. Watch-LocalRuntime.ps1 calls this 2 hours after approval. A busy queue or a
                   failed push keeps the change approved, so the watcher tries again. Only a conflict or a
                   failed check sends it back to its chat.
  -Action Status   Print the build state and each change.
.EXAMPLE
  pwsh -NoProfile -File scripts/Set-LocalChange.ps1 -Action Approve -Branch task/fix-sidebar -Task fix-sidebar -ThreadId <id>
#>
[CmdletBinding()]
param(
    [Parameter(Mandatory)][ValidateSet('Approve', 'Update', 'Remove', 'Land', 'Status')][string]$Action,
    [string]$Branch,
    [string]$Id,
    [string]$Task,
    [string]$ThreadId,
    [string]$StateDir,
    # Tests set this: record the change and start no build.
    [switch]$NoBuild
)
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'lib/LocalRuntime.ps1')
$root = Get-LocalRuntimeRoot $StateDir
if (-not (Test-Path -LiteralPath (Join-Path $root 'enabled'))) { Write-Error 'Local builds are off on this computer.'; exit 1 }
$repo = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
function Start-Build {
    if ($NoBuild) { return }
    Start-Process pwsh -WindowStyle Hidden -ArgumentList '-NoProfile', '-File', "`"$(Join-Path $PSScriptRoot 'Watch-LocalRuntime.ps1')`""
}

if ($Action -eq 'Status') {
    $status = Join-Path $root 'status.json'
    if (Test-Path -LiteralPath $status) { $s = Get-Content -LiteralPath $status -Raw | ConvertFrom-Json; "build: $($s.state) $($s.message)" }
    Get-LocalChanges $root | ForEach-Object { "$($_.status) $($_.id) $($_.sha.Substring(0, 7)) approved $($_.approvedAt) $($_.error)" }
    exit 0
}

if (-not $Id) { $Id = $Branch -replace '^task/', '' -replace '[^A-Za-z0-9._-]', '-' }
if ($Id -notmatch '^[A-Za-z0-9][A-Za-z0-9._-]*$') { Write-Error 'Pass -Branch or -Id.'; exit 1 }
$file = Join-Path $root "changes/$Id.json"
$change = if (Test-Path -LiteralPath $file) { Get-Content -LiteralPath $file -Raw | ConvertFrom-Json -DateKind String }

switch ($Action) {
    { $_ -in 'Approve', 'Update' } {
        if ($Action -eq 'Update') {
            if (-not $change) { Write-Error "No approved change '$Id'. The owner must approve it first."; exit 1 }
            if (-not $Branch) { $Branch = $change.branch }
        }
        $sha = (git -C $repo rev-parse --verify -q "refs/heads/$Branch" | Out-String).Trim()
        if (-not $sha) { Write-Error "No local branch '$Branch'."; exit 1 }
        if ([int](git -C $repo rev-list --count "origin/main..$sha") -eq 0) { Write-Error "$Branch has no commit ahead of origin/main."; exit 1 }
        $notes = @(Get-ReleaseNotes $repo "origin/main..$sha" | ForEach-Object note | Select-Object -Unique)
        if (-not $notes) { $notes = @((git -C $repo log -1 --format=%s $sha).Trim()) }
        Save-LocalChange $root ([ordered]@{
                id = $Id; branch = $Branch; sha = $sha
                task = $(if ($Task) { $Task } elseif ($change) { $change.task } else { '' })
                threadId = $(if ($ThreadId) { $ThreadId } elseif ($change.threadId) { $change.threadId } else { "$env:T3CODE_THREAD_ID" })
                notes = $notes
                approvedAt = $(if ($Action -eq 'Update') { $change.approvedAt } else { [DateTime]::UtcNow.ToString('o') })
                status = 'approved'; error = ''
            })
        Start-Build
        "$($Action.ToLower())d: $Id at $($sha.Substring(0, 7)). The local build starts now."
    }
    'Remove' {
        if (-not $change) { "no change '$Id'"; exit 0 }
        if ($change.status -eq 'landing') { Write-Error "$Id is landing on main now. Wait for the result."; exit 1 }
        Remove-Item -LiteralPath $file -Force
        Start-Build
        "removed: $Id"
    }
    'Land' {
        if (-not $change) { Write-Error "No approved change '$Id'."; exit 1 }
        # Only the approved commit lands. A branch with newer commits lands through a second name.
        $landBranch = $change.branch
        if ((git -C $repo rev-parse --verify -q "refs/heads/$landBranch" | Out-String).Trim() -ne $change.sha) {
            $landBranch = "approved/$Id"
            git -C $repo branch -q -f $landBranch $change.sha
            if ($LASTEXITCODE) { Write-Error "Could not name the approved commit of $Id."; exit 1 }
        }
        Update-LocalChange $root $Id @{ status = 'landing'; error = '' }
        $queueArgs = @{ Branch = $landBranch; Wait = $true }
        # The claim goes away only when the agent has no newer work on its branch.
        if ($change.task -and $landBranch -eq $change.branch) { $queueArgs.Task = $change.task }
        Set-Location -LiteralPath $repo
        $out = try { & (Join-Path $PSScriptRoot 'Invoke-MergeQueue.ps1') @queueArgs 2>&1 | Out-String } catch { "$_" }
        if ($out -match '(?m)^result: (landed|empty)') { Remove-Item -LiteralPath $file -Force -ErrorAction SilentlyContinue; Start-Build; "landed: $Id"; exit 0 }
        # Still in line is not a failure. The entry stays in the queue, and the next try waits for the same one.
        if ($out -match '(?m)^timeout:') { Update-LocalChange $root $Id @{ status = 'approved'; error = '' }; "waiting: $Id is still in the queue"; exit 3 }
        $common = (git -C $repo rev-parse --path-format=absolute --git-common-dir).Trim()
        $result = Get-ChildItem -LiteralPath (Join-Path $common 'leonidas-queue/done') -Filter '*.json' -ErrorAction SilentlyContinue |
            Sort-Object Name -Descending | Select-Object -First 20 | ForEach-Object { Get-Content -LiteralPath $_.FullName -Raw | ConvertFrom-Json } |
            Where-Object branch -EQ $landBranch | Select-Object -First 1
        $why = if ($result) { "$($result.status): $(@($result.detail) -join '; ')" } else { $out.Trim() }
        # A conflict or a red check needs its agent. Anything else is the queue's own problem: 3 tries.
        $tries = 1 + [int]$change.tries
        $needsAgent = $result -and $result.status -in 'conflict', 'red' -and "$($result.detail)" -notmatch '^gate unavailable'
        if (-not $needsAgent -and $tries -lt 3) { Update-LocalChange $root $Id @{ status = 'approved'; error = ''; tries = $tries }; "try $tries failed, trying again: $Id. $why"; exit 3 }
        Update-LocalChange $root $Id @{ status = 'not_landed'; error = $why.Substring(0, [Math]::Min(600, $why.Length)) }
        "not landed: $Id. $why"
        exit 4
    }
}
