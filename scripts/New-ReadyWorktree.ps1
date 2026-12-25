<#
.SYNOPSIS
  Park one installed worktree in <git-common-dir>/leonidas-pool, so the next Start-AgentTask.ps1 claim takes seconds.
.DESCRIPTION
  Start-AgentTask.ps1 starts this in the background. It does nothing when the pool already holds an entry or
  another copy runs. The worktree gets no task branch and no skill links: the claim adds both.
  The pool entry is written last, so a claim never gets a worktree with a partial install.
  Log: <git-common-dir>/leonidas-ready-worktree.log
#>
[CmdletBinding()]
param([string]$Root = $(if ($env:LEONIDAS_WORKTREE_ROOT) { $env:LEONIDAS_WORKTREE_ROOT } else { 'C:/lcw' }))
$ErrorActionPreference = 'Stop'
$common = (git rev-parse --path-format=absolute --git-common-dir).Trim()
$pool = Join-Path $common 'leonidas-pool'
New-Item -ItemType Directory -Force -Path $pool | Out-Null
try { $lock = [System.IO.File]::Open((Join-Path $common 'leonidas-ready-worktree.lock'), 'OpenOrCreate', 'ReadWrite', 'None') }
catch [System.IO.IOException] { 'another copy prepares a worktree'; exit 0 }
try {
    if (Get-ChildItem -LiteralPath $pool -Filter *.json) { 'a worktree is ready'; exit 0 }
    $name = "ready-$([guid]::NewGuid().ToString('N').Substring(0, 8))"
    $worktree = (Join-Path $Root $name) -replace '\\', '/'
    $log = Join-Path $common 'leonidas-ready-worktree.log'
    git worktree add -q --detach $worktree origin/main *> $log
    if ($LASTEXITCODE) { "worktree add failed: see $log"; exit 1 }
    $vp = Join-Path (Split-Path $common -Parent) 'node_modules/.bin/vp'
    if (Test-Path -LiteralPath "$vp.cmd") { $vp = "$vp.cmd" }
    $env:CI = 'true'
    Push-Location $worktree
    try { & $vp i --frozen-lockfile *>> $log; $code = $LASTEXITCODE } catch { "$_" >> $log; $code = 127 } finally { Pop-Location }
    if ($code) {
        # This worktree is new and holds no work and no outside links, so a plain remove is safe.
        git worktree remove --force $worktree *>> $log
        "install failed (exit $code): see $log"
        exit 1
    }
    $entry = Join-Path $pool "$name.json"
    Set-Content -LiteralPath "$entry.tmp" $worktree
    Move-Item -LiteralPath "$entry.tmp" -Destination $entry
    "ready: $worktree"
} finally { $lock.Dispose() }
