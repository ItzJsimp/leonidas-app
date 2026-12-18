<#
.SYNOPSIS
  Cheap CI healer trigger. Checks the newest run on main of each watched workflow with plain `gh`
  calls (no AI), and starts a headless Claude fix run only for a code failure.
.DESCRIPTION
  Run by the "Leonidas CI Healer" scheduled task every 15 minutes (see Install-CiHealerTask.ps1).
  - Runner outage (no failed job got past runner setup): log and toast once, no agent.
  - Code failure: one Claude run per tick, at most 3 tries per failed commit and 6 runs per day.
    The agent fixes the root cause in a claimed worktree and lands it through the merge queue.
  - 3 failed tries: toast and, when the operator AIOS is present, a task card.
  State and log: %LOCALAPPDATA%/LeonidasCiHealer (ledger.json, healer.log).
#>
[CmdletBinding()]
param(
    [string]$Repo = 'ItzJsimp/leonidas-app',
    [string[]]$Workflows = @('CI', 'Team release', 'Mac release'),
    [string]$StateDir = (Join-Path $env:LOCALAPPDATA 'LeonidasCiHealer'),
    [int]$MaxTriesPerCommit = 3,
    [int]$MaxRunsPerDay = 6,
    [string]$BudgetUsd = '2',
    # Print what would run without starting the agent, a toast or a task card.
    [switch]$DryRun
)
$ErrorActionPreference = 'Stop'
$repoRoot = Split-Path -Parent $PSScriptRoot
$log = Join-Path $StateDir 'healer.log'
$ledgerPath = Join-Path $StateDir 'ledger.json'
$lock = Join-Path $StateDir 'running.lock'
New-Item -ItemType Directory -Force -Path $StateDir | Out-Null
function Write-Log([string]$message) { Add-Content -LiteralPath $log -Value "$(Get-Date -Format s) $message" }

function Send-HealerToast([string]$message) {
    Write-Log "toast: $message"
    if ($DryRun -or -not (Get-Module -ListAvailable BurntToast)) { return }
    try { Import-Module BurntToast; New-BurntToastNotification -Text 'Leonidas CI healer', $message } catch { Write-Log "toast failed: $_" }
}

# Outage: every failed job stopped at runner setup, so no repo code ran.
function Get-CiFailureClass($jobs) {
    $failed = @($jobs | Where-Object { $_.conclusion -in 'failure', 'timed_out', 'cancelled' })
    if ($failed.Count -eq 0) { return 'none' }
    foreach ($job in $failed) {
        $ran = @($job.steps | Where-Object { $_.name -ne 'Set up job' -and $_.conclusion -notin 'skipped', $null, '' })
        if ($ran.Count -gt 0) { return 'code' }
    }
    return 'outage'
}

function Save-Ledger($ledger) { $ledger | ConvertTo-Json -Depth 5 | Set-Content -LiteralPath $ledgerPath }

# A crashed run leaves its lock behind; ignore locks older than 3 hours.
if ((Test-Path -LiteralPath $lock) -and ((Get-Date) - (Get-Item -LiteralPath $lock).LastWriteTime).TotalHours -lt 3) {
    Write-Log 'skip: a healer run is already in progress'
    return
}
$ledger = if (Test-Path -LiteralPath $ledgerPath) { Get-Content -LiteralPath $ledgerPath -Raw | ConvertFrom-Json -AsHashtable } else { @{} }
if (-not $ledger) { $ledger = @{} }
$today = Get-Date -Format 'yyyy-MM-dd'
# A logged-out gh makes every check below fail quietly. Say so once a day.
$null = & gh auth status 2>&1
if ($LASTEXITCODE -ne 0) {
    if ($ledger['gh-auth'] -ne $today) {
        $ledger['gh-auth'] = $today; Save-Ledger $ledger
        Send-HealerToast 'gh is logged out, so CI checks stopped. Run: gh auth login'
    }
    Write-Log 'skip: gh is logged out'
    return
}
# shortcut: counts every try of an entry last tried today, upgrade to a per-try list if the cap misfires.
$runsToday = (@($ledger.Values | Where-Object { $_ -is [hashtable] } | Where-Object { "$($_.lastTry)" -like "$today*" } | ForEach-Object { [int]$_.tries }) | Measure-Object -Sum).Sum

foreach ($workflow in $Workflows) {
    $json = & gh run list -R $Repo -w $workflow -b main -L 1 --json databaseId,headSha,status,conclusion 2>&1
    if ($LASTEXITCODE -ne 0) { Write-Log "gh failed for ${workflow}: $json"; continue }
    $run = @($json | ConvertFrom-Json)[0]
    if (-not $run -or $run.status -ne 'completed' -or $run.conclusion -ne 'failure') { continue }
    $short = $run.headSha.Substring(0, 10)
    $key = "$workflow@$($run.headSha)"
    $entry = $ledger[$key]
    if (-not $entry) {
        $entry = @{ workflow = $workflow; sha = $run.headSha; runId = $run.databaseId; tries = 0; state = 'open'; lastTry = '' }
        $ledger[$key] = $entry
    }
    if ($entry.state -ne 'open') { continue }

    $jobs = (& gh run view $run.databaseId -R $Repo --json jobs | ConvertFrom-Json).jobs
    if ((Get-CiFailureClass $jobs) -eq 'outage') {
        $entry.state = 'outage'; Save-Ledger $ledger
        Send-HealerToast "$workflow failed on runner setup for $short. No code fix needed."
        continue
    }
    if ($entry.tries -ge $MaxTriesPerCommit) {
        $entry.state = 'gave-up'; Save-Ledger $ledger
        $summary = "$workflow is still red on $short after $($entry.tries) fix tries."
        Send-HealerToast $summary
        $newTask = Join-Path $repoRoot '../../scripts/New-Task.ps1'
        if (-not $DryRun -and (Test-Path -LiteralPath $newTask)) {
            try {
                & pwsh -NoProfile -File $newTask -Name "Fix red $workflow on main ($short)" -Priority High -Project leonidas-app `
                    -Content "$summary Run: https://github.com/$Repo/actions/runs/$($run.databaseId). Log: $log" `
                    -Verify "gh run list -R $Repo -w '$workflow' -b main -L 1 shows success" | Out-Null
            } catch { Write-Log "task card failed: $_" }
        }
        continue
    }
    if ($runsToday -ge $MaxRunsPerDay) { Write-Log "skip: $MaxRunsPerDay fix runs already today"; break }

    $slug = "ci-heal-$($run.headSha.Substring(0, 8))-$($entry.tries + 1)"
    $prompt = @"
GitHub Actions run $($run.databaseId) of workflow "$workflow" failed on main at $($run.headSha). Make main green again.
1. Read the failures: gh run view $($run.databaseId) -R $Repo --log-failed. Strip ANSI codes and grep for FAIL, error and AssertionError.
2. Claim a worktree: pwsh scripts/Start-AgentTask.ps1 -Task $slug. It installs the dependencies.
3. Reproduce each failure with scoped checks (vp test run <files>, vp lint <files>, vp run knip:check, node scripts/lint-ratchet.ts).
4. Fix the root cause. Never weaken, skip or delete a test, guard or budget to pass. Update a test only when git log shows the code change was intended, and name that commit in the message.
5. Commit on task/$slug. Subject: fix(ci): <what>. Add Release-Note: none for internal work, or a real note for a user-visible fix. Add a Phone-Web: trailer when the guard asks.
6. Land: pwsh scripts/Invoke-MergeQueue.ps1 -Branch task/$slug -Task $slug -Wait. When the gate is red, fix the cause and land again.
Never git push yourself. Never use mouse or keyboard automation. Last line: HEALED <sha> or NOT HEALED: <reason>.
"@
    $allowed = @(
        'Read', 'Grep', 'Glob', 'Edit', 'Write',
        'Bash(gh run:*)', 'Bash(gh api:*)', 'Bash(git:*)', 'Bash(pwsh:*)', 'Bash(node:*)', 'Bash(cd:*)',
        'Bash(vp:*)', 'Bash(./node_modules/.bin/vp:*)', 'Bash(../../node_modules/.bin/vp:*)',
        'Bash(grep:*)', 'Bash(sed:*)', 'Bash(tail:*)', 'Bash(head:*)'
    )
    $claudeArgs = @('-p', $prompt, '--allowedTools') + $allowed + @('--disallowedTools', 'Bash(git push:*)', '--max-budget-usd', $BudgetUsd)
    # Not ISO: ConvertFrom-Json would turn an ISO time into a DateTime and break the daily cap.
    $entry.tries += 1; $entry.lastTry = (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'); $entry.runId = $run.databaseId; Save-Ledger $ledger
    if ($DryRun) { Write-Output "would heal $key (try $($entry.tries)) with: claude -p ... --max-budget-usd $BudgetUsd"; break }
    try {
        Set-Content -LiteralPath $lock -Value (Get-Date -Format s)
        Write-Log "healing $key (try $($entry.tries))"
        Push-Location $repoRoot
        try { $output = & claude @claudeArgs 2>&1 | Out-String } finally { Pop-Location }
        $last = (($output.Trim() -split "`n") | Select-Object -Last 1).Trim()
        Write-Log "agent finished ${key}: $last"
        if ($last -like 'HEALED*') { $entry.state = 'fixed'; Save-Ledger $ledger }
    } catch {
        Write-Log "run failed: $_"
    } finally {
        Remove-Item -LiteralPath $lock -Force -ErrorAction SilentlyContinue
    }
    break
}
