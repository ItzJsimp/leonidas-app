$ErrorActionPreference = 'Stop'
# Names ignore case, so "$install = <path>" writes to the [switch]$Install parameter and stops the script.
foreach ($name in 'Watch-LocalRuntime', 'Stage-LocalRuntime', 'Set-LocalChange') {
    $ast = [Management.Automation.Language.Parser]::ParseFile("$PSScriptRoot/$name.ps1", [ref]$null, [ref]$null)
    $switches = $ast.ParamBlock.Parameters | Where-Object { $_.StaticType -eq [switch] } | ForEach-Object { $_.Name.VariablePath.UserPath }
    $clash = $ast.FindAll({ $args[0] -is [Management.Automation.Language.AssignmentStatementAst] }, $true) | Where-Object { "$($_.Left)".TrimStart('$') -in $switches }
    if ($clash) { throw "$name.ps1 assigns to its own switch: $($clash[0].Left)" }
}
# Fake git: the tag exists unless $global:stagerTestNoTag, and the diff comes from $global:stagerTestDiff.
$global:stagerTestDiff = @()
$global:stagerTestNoTag = $false
function git {
    $global:LASTEXITCODE = 0
    if ($args[0] -eq 'rev-parse' -and $args -contains '--verify') {
        if ($global:stagerTestNoTag) { $global:LASTEXITCODE = 1; return }
        return 'tagsha'
    }
    if ($args[0] -eq 'rev-parse') { return 'abc123' }
    if ($args -contains 'rev-list') { return 1 }
    if ($args -contains 'log') { return @("abc$([char]0x1f)fix: a", "", "Release-Note: Fixed a thing", "", "Co-Authored-By: x$([char]0x1e)", "def$([char]0x1f)ci: b", "Release-Note: none$([char]0x1e)") }
    if ($args[0] -eq '-C') { return 'abc1234567' }
    if ($args[0] -eq 'diff') { return $global:stagerTestDiff }
}
$stager = "$PSScriptRoot/Stage-LocalRuntime.ps1"
$state = Join-Path $env:TEMP "stage-test-$([Guid]::NewGuid())"
New-Item -ItemType Directory (Join-Path $state 'local-runtime') | Out-Null
function Run { & $stager -StateDir $state -AppVersion 1.2.3 -Sha abc123 -DryRun | Out-String }

# Opt-in: no marker, no output.
if (Run) { throw 'Without the enabled marker the stager must do nothing.' }
New-Item (Join-Path $state 'local-runtime/enabled') -ItemType File | Out-Null

$global:stagerTestDiff = @('apps/web/src/a.ts', 'apps/server/src/b.ts', 'apps/server/src/persistence/Migrations/9_x.ts')
if ((Run) -notmatch 'plan: slot build of abc123') { throw 'Web, server and migration changes must pass the gate.' }

foreach ($bad in 'apps/desktop/src/main.ts', 'services/scribe-engine/x.rs', 'native/resource-monitor/y.rs', 'pnpm-lock.yaml') {
    $global:stagerTestDiff = @('apps/web/src/a.ts', $bad)
    if ((Run) -notmatch "plan: app build .*$([regex]::Escape($bad))") { throw "$bad must need an app build." }
}
$global:stagerTestDiff = @('apps/desktop-ui-notes.md', 'apps/desktop/src/a.test.ts', 'services/feedback-relay/src/x.ts', 'native/README.md')
if ((Run) -notmatch 'plan: slot build') { throw 'Tests, docs and the cloud relay must not need an app build.' }

$global:stagerTestNoTag = $true
if ((Run) -notmatch 'app build .*no commit v1.2.3') { throw 'A missing tag must need an app build.' }
$global:stagerTestNoTag = $false

# A task with the Windows default priority gets normal disk priority, and nothing else changes.
. "$PSScriptRoot/lib/LocalRuntime.ps1"
$probe = "Leonidas-priority-test-$PID"
Register-ScheduledTask -TaskName $probe -Action (New-ScheduledTaskAction -Execute 'cmd.exe' -Argument '/c exit') -Settings (New-ScheduledTaskSettingsSet -ExecutionTimeLimit (New-TimeSpan -Minutes 50)) | Out-Null
try {
    if ((Get-ScheduledTask $probe).Settings.Priority -ne 7) { throw 'Windows no longer gives a task priority 7, so this repair may not be needed.' }
    Repair-TaskPriority $probe
    $fixed = Get-ScheduledTask $probe
    if ($fixed.Settings.Priority -ne 4) { throw 'A task with low disk priority must be repaired.' }
    if ($fixed.Settings.ExecutionTimeLimit -ne 'PT50M' -or $fixed.Actions[0].Arguments -ne '/c exit') { throw 'The repair must keep the rest of the task.' }
    Repair-TaskPriority "$probe-missing"
} finally { Unregister-ScheduledTask -TaskName $probe -Confirm:$false }

# Approved changes: approve, update, order, remove.
$root = Join-Path $state 'local-runtime'
$global:stagerTestDiff = @()
$set = "$PSScriptRoot/Set-LocalChange.ps1"
& $set -Action Approve -Branch task/one -ThreadId t1 -StateDir $state -NoBuild | Out-Null
& $set -Action Approve -Branch task/two -StateDir $state -NoBuild | Out-Null
$all = @(Get-LocalChanges $root)
if (($all.id -join ',') -ne 'one,two') { throw "Changes must list in approval order, got $($all.id -join ',')." }
if ($all[0].threadId -ne 't1' -or $all[0].status -ne 'approved' -or "$($all[0].notes)" -ne 'Fixed a thing') { throw 'Approve must record the chat, the state and the notes.' }
Update-LocalChange $root 'one' @{ status = 'not_landed'; error = 'red' }
& $set -Action Update -Id one -StateDir $state -NoBuild | Out-Null
$one = @(Get-LocalChanges $root)[0]
if ($one.status -ne 'approved' -or $one.approvedAt -ne $all[0].approvedAt -or $one.threadId -ne 't1') { throw 'Update must clear the failure and keep the approval.' }
if ((Run) -notmatch 'plus 2 approved change') { throw 'The build must include each approved change.' }
& $set -Action Remove -Id one -StateDir $state -NoBuild | Out-Null
if ((@(Get-LocalChanges $root).id -join ',') -ne 'two') { throw 'Remove must delete only its change.' }
Update-LocalChange $root 'one' @{ status = 'approved' }
if (@(Get-LocalChanges $root).Count -ne 1) { throw 'A removed change must stay removed.' }

# Merges in the git store, against real git: clean, repeated, conflicting and already landed.
Remove-Item Function:\git
$repo = Join-Path $state 'repo'
git init -q -b main $repo
function Save-Commit([string]$Text, [string]$File = 'a.txt') {
    Set-Content -LiteralPath (Join-Path $repo $File) -Value $Text
    git -C $repo add -A
    git -C $repo -c user.name=t -c user.email=t@invalid -c core.hooksPath=NUL commit -qm $Text
    (git -C $repo rev-parse HEAD).Trim()
}
$base = Save-Commit 'base'
$clean = Save-Commit 'clean' 'b.txt'
git -C $repo checkout -q --detach $base
$other = Save-Commit 'other'
git -C $repo checkout -q --detach $base
$head = Save-Commit 'main'
$merge = { param($sha) Join-LocalChange $repo $head $head ([pscustomobject]@{ id = 'x'; sha = $sha; approvedAt = '2026-01-01T00:00:00.0000000Z' }) }
$merged = & $merge $clean
if ((git -C $repo show "${merged}:a.txt") -ne 'main' -or (git -C $repo show "${merged}:b.txt") -ne 'clean') { throw 'A merge must hold both sides.' }
if ((& $merge $clean) -ne $merged) { throw 'The same merge must give the same commit.' }
if ((git -C $repo rev-parse HEAD) -ne $head) { throw 'A merge must not move a checkout.' }
if ((& $merge $other) -ne "conflict`na.txt") { throw "A conflict must name its file, got $(& $merge $other)." }
if ((& $merge $base) -ne 'landed') { throw 'A change that main holds must count as landed.' }
# App builds: each sha is a link into a reused folder, and a folder that a program runs from is left alone.
$apps = Join-Path $state 'apps'
New-Item -ItemType Directory $apps | Out-Null
function Publish([string]$Sha, [string]$Current, [string[]]$InUse) {
    $source = Join-Path $state "source-$Sha"
    New-Item -ItemType Directory $source | Out-Null
    Set-Content -LiteralPath (Join-Path $source 'Leonidas Code.exe') -Value $Sha
    $app = Publish-LocalApp $apps $source $Sha $Current $InUse
    if ((Get-Content -LiteralPath (Join-Path $app 'Leonidas Code.exe')) -ne $Sha) { throw "apps/$Sha must hold its own build." }
    $target = (Get-Item -LiteralPath $app).Target
    if ($target) { Split-Path -Leaf $target }
}
$first = Publish 'one' '' @()
$second = Publish 'two' 'one' @(Join-Path $apps 'one/Leonidas Code.exe')
if ($first -ne 'app-a' -or $second -ne 'app-b') { throw "The first builds must use app-a then app-b, got $first, $second." }
# The running app was started through its link, so its process path names the link.
$third = Publish 'three' 'two' @("$apps\two\Leonidas Code.exe")
if ($third -ne 'app-a') { throw "A build must reuse the folder that nothing runs from, got $third." }
if ((Get-Content -LiteralPath (Join-Path $apps 'two/Leonidas Code.exe')) -ne 'two') { throw 'The running app must not change.' }
$held = @("$apps\app-a\x.exe", "$apps\APP-B\x.exe", "$apps\app-c\x.exe")
if (Publish 'four' 'three' $held) { throw 'With each folder in use, the build must get its own folder.' }
Remove-LocalApp (Join-Path $apps 'three')
if (-not (Test-Path -LiteralPath (Join-Path $apps 'app-a/Leonidas Code.exe'))) { throw 'Removing a link must keep the folder.' }
Remove-Item $state -Recurse -Force
Write-Host 'Stage-LocalRuntime gate checks passed.'
