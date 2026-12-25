<#
.SYNOPSIS
  Cheap CI healer trigger. Checks the newest run on main of each watched workflow with plain `gh`
  calls (no AI), and starts a headless Claude fix run only for a code failure.
.DESCRIPTION
  Run by the "Leonidas CI Healer" scheduled task every 15 minutes (see Install-CiHealerTask.ps1).
  - Runner outage (no failed job got past runner setup): log and toast once, no agent.
  - Code failure: one Claude run per tick, at most 3 tries per failed commit and 6 runs per day.
    The agent fixes the root cause in a claimed worktree and lands it through the merge queue.
  - Expired Claude login: the try does not count, and no agent starts until the login is renewed
    (one new try each day covers a login that is not in the credentials file).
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

# Culprit: the one first-parent commit between the last green CI run and the failing one. Two or more
# commits give no safe pick (shortcut: no per-commit test bisect, upgrade when a window holds several).
function Find-Culprit([string]$failingSha) {
    $runs = @(& gh run list -R $Repo -w CI -b main -L 40 --json headSha,conclusion | ConvertFrom-Json)
    $green = $runs | Where-Object { $_.conclusion -eq 'success' } | Select-Object -First 1
    if (-not $green) { return $null }
    $commits = @(& git -C $repoRoot log --first-parent --format=%H "$($green.headSha)..$failingSha")
    if ($commits.Count -ne 1) { return $null }
    $subject = (& git -C $repoRoot log -1 --format=%s $commits[0])
    if ($subject -like 'Revert*') { return $null }
    return $commits[0]
}

# Revert the culprit through the merge queue. The queue gate still runs, so a bad revert cannot land.
function Invoke-OffMainRevert([string]$culprit) {
    $slug = "ci-revert-$($culprit.Substring(0, 8))"
    $claim = & pwsh -NoProfile -File (Join-Path $PSScriptRoot 'Start-AgentTask.ps1') -Task $slug 2>&1 | Out-String
    if ($claim -notmatch 'claimed: \S+ by \S+ in (\S+) on') { Write-Log "revert claim failed: $claim"; return $false }
    $tree = $Matches[1]
    $parents = @((& git -C $tree log -1 --format=%P $culprit) -split ' ' | Where-Object { $_ })
    $mainline = if ($parents.Count -gt 1) { @('-m', '1') } else { @() }
    & git -C $tree revert --no-edit @mainline $culprit 2>&1 | Out-Null
    if ($LASTEXITCODE -ne 0) { & git -C $tree revert --abort 2>&1 | Out-Null; Write-Log "revert conflict for $culprit"; return $false }
    $msg = "Revert: take $($culprit.Substring(0, 10)) off main until it passes CI`n`nThe CI healer could not fix it in $MaxTriesPerCommit tries.`n`nRelease-Note: none"
    & git -C $tree commit --amend -q -m $msg 2>&1 | Out-Null
    $result = & pwsh -NoProfile -File (Join-Path $PSScriptRoot 'Invoke-MergeQueue.ps1') -Branch "task/$slug" -Task $slug -Wait 2>&1 | Select-Object -Last 1
    Write-Log "revert of ${culprit}: $result"
    return ("$result" -like 'result: landed*')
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
# Counts failed tries only: the try that healed an entry does not use up the cap.
# shortcut: counts every try of an entry last tried today, upgrade to a per-try list if the cap misfires.
$runsToday = (@($ledger.Values | Where-Object { $_ -is [hashtable] } | Where-Object { "$($_.lastTry)" -like "$today*" } | ForEach-Object { [int]$_.tries - [int]($_.state -eq 'fixed') }) | Measure-Object -Sum).Sum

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
        if ($workflow -eq 'CI' -and -not $DryRun) {
            $culprit = Find-Culprit $run.headSha
            if ($culprit -and (Invoke-OffMainRevert $culprit)) {
                $entry.state = 'reverted'; $entry.culprit = $culprit; Save-Ledger $ledger
                Send-HealerToast "CI was red on $short. I reverted $($culprit.Substring(0, 10)) off main. A task card holds the details."
                $summary = "$summary Reverted $culprit off main."
            }
        }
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
    if ($runsToday -ge $MaxRunsPerDay) {
        Write-Log "skip: $MaxRunsPerDay fix runs already today"
        if ($ledger['cap-toast'] -ne $today) {
            $ledger['cap-toast'] = $today; Save-Ledger $ledger
            Send-HealerToast "$workflow is red on $short, but the healer used its $MaxRunsPerDay fix runs today. It resumes tomorrow. Fix it by hand or raise -MaxRunsPerDay."
        }
        break
    }

    # An expired login ends every run in seconds. Wait until the login file changes or the day is over.
    if ("$($ledger['claude-auth'])" -like "$today*") {
        $login = Join-Path $(if ($env:CLAUDE_CONFIG_DIR) { $env:CLAUDE_CONFIG_DIR } else { Join-Path $HOME '.claude' }) '.credentials.json'
        $renewed = (Test-Path -LiteralPath $login) -and (Get-Item -LiteralPath $login -Force).LastWriteTime -gt [datetime]$ledger['claude-auth']
        if (-not $renewed) { Write-Log 'skip: the Claude login is expired'; break }
    }

    $slug = "ci-heal-$($run.headSha.Substring(0, 8))-$($entry.tries + 1)"
    $prompt = @"
GitHub Actions run $($run.databaseId) of workflow "$workflow" failed on main at $($run.headSha). Make main green again.
1. Read the failures: gh run view $($run.databaseId) -R $Repo --log-failed. Strip ANSI codes and grep for FAIL, error and AssertionError.
2. Claim a worktree: pwsh scripts/Start-AgentTask.ps1 -Task $slug. It installs the dependencies.
3. Reproduce each failure with scoped checks (vp test run <files>, vp lint <files>, vp run knip:check, node scripts/lint-ratchet.ts).
4. Fix the root cause. Never weaken, skip or delete a test, guard or budget to pass. Update a test only when git log shows the code change was intended, and name that commit in the message.
5. Commit on task/$slug. Subject: fix(ci): <what>. Add Release-Note: none for internal work, or a real note for a user-visible fix. Add a Phone-Web: trailer when the guard asks.
6. Add one immune guard: a deterministic check (a scoped test or a guard rule) that fails on this failure signature. Register it in scripts/immune-guards.json with id, signature, check, created_at (today) and last_triggered (null). Then run node scripts/prune-immune-guards.ts.
7. Land: pwsh scripts/Invoke-MergeQueue.ps1 -Branch task/$slug -Task $slug -Wait. When the gate is red, fix the cause and land again.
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
        # A SessionEnd hook may print after the agent's verdict, so look for the verdict line, not the last line.
        $lines = @(($output.Trim() -split "`n") | ForEach-Object { $_.Trim() })
        $last = @($lines | Where-Object { $_ -match '^(NOT )?HEALED' } | Select-Object -Last 1)[0]
        if (-not $last) { $last = $lines[-1] }
        if ($last -notmatch '^(NOT )?HEALED' -and $output -match 'Failed to authenticate') {
            $entry.tries -= 1; $ledger['claude-auth'] = (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'); Save-Ledger $ledger
            Send-HealerToast 'The Claude login is expired, so no CI fix can run. Run: claude auth login'
            break
        }
        Write-Log "agent finished ${key}: $last"
        if ($last -like 'HEALED*') { $entry.state = 'fixed'; Save-Ledger $ledger }
    } catch {
        Write-Log "run failed: $_"
    } finally {
        Remove-Item -LiteralPath $lock -Force -ErrorAction SilentlyContinue
    }
    break
}
