# Scenario test for landing approved changes, in a throwaway repo with a fake merge queue.
$ErrorActionPreference = 'Stop'
$root = Join-Path ([System.IO.Path]::GetTempPath()) "local-change-$([Guid]::NewGuid().ToString('N'))"
$repo = Join-Path $root 'repo'
$state = Join-Path $root 'state'
function Assert([bool]$c, [string]$m) { if (-not $c) { throw "FAIL: $m" } else { "ok: $m" } }
try {
    New-Item -ItemType Directory -Force (Join-Path $repo 'scripts/lib'), (Join-Path $state 'local-runtime') | Out-Null
    New-Item (Join-Path $state 'local-runtime/enabled') -ItemType File | Out-Null
    Copy-Item "$PSScriptRoot/Set-LocalChange.ps1" (Join-Path $repo 'scripts')
    Copy-Item "$PSScriptRoot/lib/LocalRuntime.ps1" (Join-Path $repo 'scripts/lib')
    Set-Content (Join-Path $repo 'scripts/Invoke-MergeQueue.ps1') '[CmdletBinding()] param([string]$Branch, [string]$Task, [switch]$Wait) $env:FAKE_QUEUE_OUT'
    git -C $repo init -q -b main
    git -C $repo config user.name t; git -C $repo config user.email t@t
    git -C $repo commit -q --allow-empty -m base
    git -C $repo update-ref refs/remotes/origin/main HEAD
    git -C $repo checkout -q -b task/one
    git -C $repo commit -q --allow-empty -m 'one'
    . "$PSScriptRoot/lib/LocalRuntime.ps1"
    $local = Get-LocalRuntimeRoot $state
    $done = Join-Path $repo '.git/leonidas-queue/done'
    New-Item -ItemType Directory -Force $done | Out-Null
    $set = Join-Path $repo 'scripts/Set-LocalChange.ps1'
    function Land([string]$out) { $env:FAKE_QUEUE_OUT = $out; & $set -Action Land -Id one -StateDir $state -NoBuild | Out-Null; Get-LocalChanges $local }
    function Set-QueueResult([string]$status, [string[]]$detail) { @{ branch = 'task/one'; status = $status; detail = $detail } | ConvertTo-Json | Set-Content (Join-Path $done '1.json') }

    & $set -Action Approve -Branch task/one -StateDir $state -NoBuild | Out-Null
    foreach ($i in 1..4) { $c = Land 'timeout: task/one is still in the queue' }
    Assert ($c.status -eq 'approved' -and $c.error -eq '') 'a wait in the queue never counts as a failure'

    Set-QueueResult 'push-failed' 'origin/main moved 3 times'
    Assert ((Land 'result: push-failed').status -eq 'approved') 'a failed push is tried again'
    Assert ((Land 'result: push-failed').status -eq 'approved') 'and a second time'
    Assert ((Land 'result: push-failed').status -eq 'not_landed') 'the third failure goes back to the chat'

    & $set -Action Update -Id one -StateDir $state -NoBuild | Out-Null
    Set-QueueResult 'red' 'gate red', 'lint|ratchet'
    $c = Land 'result: red'
    Assert ($c.status -eq 'not_landed' -and $c.error -match 'lint') 'a failed check goes back to the chat at once, with the reason'

    Remove-LandedChanges $local $repo | Out-Null
    Assert (@(Get-LocalChanges $local).Count -eq 1) 'a change that is not on main stays'
    git -C $repo update-ref refs/remotes/origin/main task/one
    Remove-LandedChanges $local $repo | Out-Null
    Assert (@(Get-LocalChanges $local).Count -eq 0) 'a change that reached main another way is forgotten'

    $utc = { param($t) Get-ReleaseSlot ([DateTime]::Parse($t).ToUniversalTime()) }
    Assert ((& $utc '2026-12-27T08:00:30-08:00') -eq '2026-12-27 8:00') 'the release is asked for at 8:00 AM Pacific'
    Assert ((& $utc '2026-12-27T08:45:00-08:00') -eq '2026-12-27 8:40') 'and again in each 20 minutes of that hour'
    Assert ((& $utc '2027-07-01T08:00:00-07:00') -eq '2027-07-01 8:00') 'summer time counts'
    Assert (-not (& $utc '2026-12-27T07:59:00-08:00') -and -not (& $utc '2026-12-27T09:00:00-08:00')) 'no other hour asks'
    'PASS'
} finally {
    $env:FAKE_QUEUE_OUT = $null
    Remove-Item -LiteralPath $root -Recurse -Force -ErrorAction SilentlyContinue
}
