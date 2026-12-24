<#
.SYNOPSIS
  Claim a task and give this agent its own worktree. A second claim on the same task gets "taken".
.DESCRIPTION
  The claim is a file in the shared git folder: <git-common-dir>/leonidas-claims/<task>.json.
  It is created with CreateNew, so exactly one process wins, even when 30 agents start at once.
  The claim records owner, worktree, branch and time. Then the winner gets worktree <Root>/<task>
  on a new branch task/<task>, cut from origin/main. When the merge queue parked a landed worktree
  (<git-common-dir>/leonidas-pool), the winner reuses it instead: its install then only adds the changes,
  in seconds, where a new worktree writes 30k files plus a full install. The path is then the parked folder.
  Exit 0 = claimed (last line: "claimed: ..."). Exit 2 = taken (last line: "taken: ..."). Exit 1 = error.
  In a builder's AIOS, -Card <name> must name an existing tasks/<name>.md card; the claim is refused without one.
  Finish with a pull request (AGENTS.md, Flow). After the merge, free the claim with -Release.
  scripts/Invoke-MergeQueue.ps1 -Branch task/<task> lands the work when the owner asks, and frees the claim itself.
.EXAMPLE
  pwsh -NoProfile -File scripts/Start-AgentTask.ps1 -Task fix-sidebar-scroll -Card fix-the-sidebar-scroll -Owner claude-7
  pwsh -NoProfile -File scripts/Start-AgentTask.ps1 -Task fix-sidebar-scroll -Release
#>
[CmdletBinding()]
param(
    [Parameter(Mandatory)][string]$Task,
    [string]$Owner = "$env:USERNAME-$PID",
    [string]$Root = $(if ($env:LEONIDAS_WORKTREE_ROOT) { $env:LEONIDAS_WORKTREE_ROOT } else { 'C:/lcw' }),
    [string]$Card,
    [switch]$Release,
    [switch]$NoWorktree,
    # Print the install command and skip the install (a worktree without node_modules cannot commit).
    [switch]$NoInstall
)
$ErrorActionPreference = 'Stop'
# The task id becomes a file name, a folder and a branch name: allow only a plain slug.
if ($Task -notmatch '^[a-z0-9][a-z0-9-]{0,79}$') { Write-Error "Task must be a lowercase slug (a-z, 0-9, -): '$Task'"; exit 1 }

$common = (git rev-parse --path-format=absolute --git-common-dir).Trim()
if ($LASTEXITCODE) { Write-Error 'Run this inside the repo or one of its worktrees.'; exit 1 }
$dir = Join-Path $common 'leonidas-claims'
New-Item -ItemType Directory -Force -Path $dir | Out-Null
$file = Join-Path $dir "$Task.json"

if ($Release) {
    Remove-Item -LiteralPath $file -ErrorAction SilentlyContinue
    "released: $Task"
    exit 0
}

# In a builder's AIOS (two folders above this checkout), no card means no claim: work starts from a task card.
$aios = Split-Path (Split-Path (Split-Path $common))
if ($aios -and (Test-Path -LiteralPath (Join-Path $aios 'AGENTS.md')) -and (Test-Path -LiteralPath (Join-Path $aios 'tasks'))) {
    # The board names a card task-<slug>; its file is <slug>.md.
    if ($Card -like 'task-*' -and -not (Test-Path -LiteralPath (Join-Path $aios "tasks/$Card.md"))) { $Card = $Card.Substring(5) }
    if (-not $Card -or -not (Test-Path -LiteralPath (Join-Path $aios "tasks/$Card.md"))) {
        Write-Error "No task card: pass -Card <name> for an existing tasks/<name>.md. Create one first: pwsh $aios/scripts/New-Task.ps1 -Name '<verb-first title>'"
        exit 1
    }
}

$worktree = (Join-Path $Root $Task) -replace '\\', '/'
$branch = "task/$Task"
# A claim stays ready=false until its checkout ends. When the process that made it is gone, nobody was told
# the worktree is theirs, so this run takes the claim over and finishes the checkout. The move is atomic: one wins.
$old = try { Get-Content -LiteralPath $file -Raw -ErrorAction Stop | ConvertFrom-Json } catch { $null }
if ($old -and $old.ready -eq $false) {
    $maker = Get-Process -Id $old.pid -ErrorAction SilentlyContinue
    if (-not $maker -or $maker.StartTime -gt ([datetime]$old.claimedAt)) {
        try {
            [System.IO.File]::Move($file, "$file.$PID"); Remove-Item -LiteralPath "$file.$PID"
            "resuming: an earlier claim of $Task stopped before its checkout ended"
        } catch { }
    }
}
try {
    $stream = [System.IO.File]::Open($file, [System.IO.FileMode]::CreateNew, [System.IO.FileAccess]::Write, [System.IO.FileShare]::Read)
} catch [System.IO.IOException] {
    # Another agent holds it. Its file can be empty for a few ms while it is written.
    $claim = $null
    foreach ($i in 1..20) {
        $raw = Get-Content -LiteralPath $file -Raw -ErrorAction SilentlyContinue
        if ($raw) { try { $claim = $raw | ConvertFrom-Json; break } catch { } }
        Start-Sleep -Milliseconds 50
    }
    if (-not $claim) { "taken: $Task (claim is being written)"; exit 2 }
    $at = [datetime]$claim.claimedAt
    # A new claim has no worktree for a few seconds, so only an old claim with no worktree is stale.
    $stale = if ($claim.worktree -and ((Get-Date) - $at).TotalMinutes -gt 10 -and -not (Test-Path -LiteralPath $claim.worktree)) { ' (stale: worktree is gone; run with -Release to free it)' } else { '' }
    "taken: $Task by $($claim.owner) in $($claim.worktree) since $($at.ToString('yyyy-MM-dd HH:mm:ss'))$stale"
    exit 2
}
try {
    $json = [ordered]@{ task = $Task; owner = $Owner; worktree = $worktree; branch = $branch; claimedAt = (Get-Date).ToString('o'); card = $Card; ready = [bool]$NoWorktree; pid = $PID } | ConvertTo-Json
    $bytes = [System.Text.Encoding]::UTF8.GetBytes($json)
    $stream.Write($bytes, 0, $bytes.Length)
} finally { $stream.Dispose() }

if (-not $NoWorktree) {
    # Parallel fetches can collide on ref locks; an old origin/main is still a valid base.
    git fetch -q origin main 2>$null
    # Reuse a parked worktree. Moving its entry file is atomic, so one agent wins each entry.
    $reused = $false
    # A stopped run can leave the branch, its worktree or both. A branch with no worktree and no work of its own goes.
    $half = (git for-each-ref --format='%(worktreepath)' "refs/heads/$branch" | Out-String).Trim()
    if ($half -and -not (Test-Path -LiteralPath $half)) { git worktree unlock $half 2>$null; git worktree prune; $half = '' }
    if (-not $half) { git branch -q -d $branch 2>$null }
    if ($half) {
        # Only a half-made checkout may be reset: a finished one can hold an agent's work.
        if (-not $old -or $old.ready -ne $false) {
            Remove-Item -LiteralPath $file -ErrorAction SilentlyContinue
            Write-Error "Claim released: $branch is already checked out in $half."; exit 1
        }
        $worktree = $half
    }
    foreach ($m in @(if (-not $half) { Get-ChildItem -LiteralPath (Join-Path $common 'leonidas-pool') -Filter *.json -ErrorAction SilentlyContinue })) {
        $mine = "$($m.FullName).$PID"
        try { [System.IO.File]::Move($m.FullName, $mine) } catch { continue }
        $p = (Get-Content -LiteralPath $mine -Raw).Trim()
        Remove-Item -LiteralPath $mine
        if (-not (Test-Path -LiteralPath (Join-Path $p '.git')) -or (git -C $p status --porcelain)) { continue }
        Write-Host "checkout: updating the parked worktree $p"
        git -C $p checkout -q -b $branch origin/main 2>$null
        if ($LASTEXITCODE -eq 0) {
            $worktree = $p -replace '\\', '/'; $reused = $true
            $c = Get-Content -LiteralPath $file -Raw | ConvertFrom-Json; $c.worktree = $worktree
            $c | ConvertTo-Json | Set-Content -LiteralPath $file
            break
        }
    }
    # Parallel worktree adds collide on git lock files: retry with a random wait.
    # The add writes no files. The checkout below does, so it can print progress and be run again.
    if (-not $reused -and -not $half) { foreach ($try in 1..8) {
        $err = git worktree add -q --no-checkout $worktree -b $branch origin/main 2>&1 | Out-String
        if ($LASTEXITCODE -eq 0) { break }
        if ($err -notmatch '\.lock|lock') { break }
        git worktree prune 2>$null
        # Delete a half-made branch only when it holds no work (it still points at origin/main).
        if ((git rev-parse -q --verify "refs/heads/$branch" 2>$null) -eq (git rev-parse origin/main)) { git branch -q -D $branch 2>$null }
        Start-Sleep -Milliseconds (Get-Random -Minimum 100 -Maximum 600)
    } }
    if (-not $reused -and -not $half -and $LASTEXITCODE) {
        Remove-Item -LiteralPath $file -ErrorAction SilentlyContinue
        Write-Error "Claim released: git worktree add $worktree -b $branch failed: $($err.Trim())"
        exit 1
    }
    if (-not $reused) {
        # A killed git leaves index.lock. Windows refuses the delete while a git still holds it, so a live one is safe.
        $lock = (git -C $worktree rev-parse --path-format=absolute --git-path index.lock).Trim()
        if (Test-Path -LiteralPath $lock) {
            try { Remove-Item -LiteralPath $lock -Force }
            catch { Remove-Item -LiteralPath $file; Write-Error "Claim released: a git process still writes $worktree. Run this again when it ends."; exit 1 }
        }
        Write-Host "checkout: writing files into $worktree (several minutes on a large repo)"
        git -C $worktree checkout --progress --force $branch
        if ($LASTEXITCODE) { Write-Error "Checkout failed in $worktree. Run this command again to finish it."; exit 1 }
        Write-Host 'checkout: done'
    }
    $c = Get-Content -LiteralPath $file -Raw | ConvertFrom-Json; $c.ready = $true
    $c | ConvertTo-Json | Set-Content -LiteralPath $file
    # In a builder's AIOS (two folders above this checkout), link the AIOS skills this project uses into the new
    # worktree, git-excluded. A worktree holds only committed skills otherwise. A failure never blocks the claim.
    try {
        $linker = Join-Path $worktree 'scripts/Sync-DefaultSkills.ps1'
        if ($aios -and (Test-Path -LiteralPath (Join-Path $aios 'AGENTS.md')) -and (Test-Path -LiteralPath (Join-Path $aios 'projects')) -and (Test-Path -LiteralPath $linker)) {
            & $linker -RepoPath $aios -SourceRoot $aios -ProjectPath $worktree -SkillsOnly *>$null
        }
    } catch { Write-Warning "AIOS skills were not linked into ${worktree}: $($_.Exception.Message)" }
    # core.hooksPath is .vite-hooks/_, which is gitignored, so copy it so commit-msg and pre-commit run locally.
    try {
        $mainRepo = Split-Path $common -Parent
        $hooksSrc = Join-Path $mainRepo '.vite-hooks/_'
        $hooksDst = Join-Path $worktree '.vite-hooks/_'
        if ((Test-Path -LiteralPath $hooksSrc) -and -not (Test-Path -LiteralPath $hooksDst)) {
            New-Item -ItemType Directory -Force -Path (Split-Path $hooksDst -Parent) | Out-Null
            Copy-Item -LiteralPath $hooksSrc -Destination $hooksDst -Recurse -Force
        }
    } catch { Write-Warning "Git hooks were not copied into ${worktree}: $($_.Exception.Message)" }
}
"claimed: $Task by $Owner in $worktree on $branch$(if ($reused) { ' (reused)' })"
if (-not $NoWorktree) {
    # pnpm fails in Git Bash (missing corepack file): use the main checkout's vp.
    $vp = "$((Split-Path $common -Parent) -replace '\\', '/')/node_modules/.bin/vp"
    # CI=true: a reused worktree's install purges node_modules, and pnpm aborts that purge with no TTY.
    $installCommand = "cd $worktree; `$env:CI='true'; $vp i --frozen-lockfile"
    if ($NoInstall) { "install: $installCommand" }
    else {
        # pwsh runs the .cmd shim; the extensionless vp is a shell script.
        $vpExe = if (Test-Path -LiteralPath "$vp.cmd") { "$vp.cmd" } else { $vp }
        Push-Location $worktree
        $previousCi = $env:CI
        $env:CI = 'true'
        Write-Host "install: vp i --frozen-lockfile (10 minutes or more in a new worktree)"
        try { & $vpExe i --frozen-lockfile 2>&1 | ForEach-Object { Write-Host "$_" }; $installCode = $LASTEXITCODE }
        catch { $installCode = 127 } # vp missing: take the warning branch below, not a crash
        finally { Pop-Location; $env:CI = $previousCi }
        if ($installCode -eq 0) { "installed: dependencies are ready in $worktree" }
        else { Write-Warning "Install failed (exit $installCode). Run it by hand: $installCommand"; "install: $installCommand" }
    }
}
exit 0
