# Shared by Stage-LocalRuntime.ps1, Watch-LocalRuntime.ps1 and Set-LocalChange.ps1. Dot-source it.
# local-runtime/changes/<id>.json holds one approved change that is not on main yet:
#   id, branch, sha, task, threadId, notes[], approvedAt, status (approved | landing | not_landed | conflict), error

# The watchdog stops a build after this time. A full app build needs more than 25 minutes on a busy computer.
$StageLimitMinutes = 45

function Get-LocalRuntimeRoot([string]$StateDir) {
    if (-not $StateDir) { $StateDir = Join-Path $(if ($env:T3CODE_HOME) { $env:T3CODE_HOME } else { Join-Path $HOME '.t3' }) 'userdata' }
    Join-Path $StateDir 'local-runtime'
}

# Windows gives a scheduled task priority 7: low disk priority, and every child process inherits it. On a busy disk
# that reads files about 100 times slower. Knip then ran past its limit and good changes did not land (2026-12-27).
# Repairs tasks that older versions installed, and keeps the rest of the task as it is.
function Repair-TaskPriority([string]$TaskName) {
    $task = Get-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue
    if (-not $task -or $task.Settings.Priority -le 6) { return }
    $task.Settings.Priority = 4
    Set-ScheduledTask -InputObject $task | Out-Null
}

# A link goes alone: the reused folder behind it stays.
function Remove-LocalApp([string]$Path) {
    $item = Get-Item -LiteralPath $Path -Force -ErrorAction SilentlyContinue
    if ($item.LinkType) { [IO.Directory]::Delete($Path) }
    elseif ($item) { Remove-Item -LiteralPath $Path -Recurse -Force -ErrorAction SilentlyContinue }
}

# The only folders an app build runs from. Windows Firewall asks once for each program path.
$LocalAppSlots = 'app-a', 'app-b', 'app-c'

# Moves an app build into a free reused folder and makes apps/<sha> a link to it. Windows sees the reused folder,
# so it does not ask again. The app still reads its sha from the path it started with.
function Publish-LocalApp([string]$Apps, [string]$Source, [string]$Sha, [string]$CurrentSha, [string[]]$InUse) {
    $Apps = [IO.Path]::GetFullPath($Apps)
    $links = @(Get-ChildItem -LiteralPath $Apps -Directory | Where-Object LinkType)
    $slots = foreach ($name in $LocalAppSlots) {
        $dir = Join-Path $Apps $name
        # A program started through a link reports the link's path.
        $paths = @($dir) + @($links | Where-Object { $_.Target -eq $dir } | ForEach-Object FullName)
        [pscustomobject]@{
            dir     = $dir
            current = $paths -contains (Join-Path $Apps $CurrentSha)
            busy    = [bool]($InUse | Where-Object { $used = $_; $paths | Where-Object { $used.StartsWith("$_\", 'OrdinalIgnoreCase') } })
        }
    }
    # The current build goes last, so it stays usable if the move fails.
    $slot = $slots | Where-Object { -not $_.busy } | Sort-Object current -Stable | Select-Object -First 1
    $app = Join-Path $Apps $Sha
    Remove-LocalApp $app
    # Each reused folder is in use: a new folder costs one firewall question, a failed build costs more.
    if (-not $slot) { Move-Item -LiteralPath $Source -Destination $app; return $app }
    Remove-Item -LiteralPath $slot.dir -Recurse -Force -ErrorAction SilentlyContinue
    # A move into a folder that is left over would nest the app inside it.
    if (Test-Path -LiteralPath $slot.dir) { throw "a program still holds $($slot.dir)" }
    Move-Item -LiteralPath $Source -Destination $slot.dir
    New-Item -ItemType Junction -Path $app -Target $slot.dir | Out-Null
    return $app
}

# Write then rename, so the app never reads half a file.
function Write-LocalJson([string]$Path, $Value) {
    New-Item -ItemType Directory -Force -Path (Split-Path $Path) | Out-Null
    $tmp = "$Path.$PID.tmp"
    ConvertTo-Json -InputObject $Value -Depth 6 | Set-Content -LiteralPath $tmp -Encoding utf8
    Move-Item -LiteralPath $tmp -Destination $Path -Force
}

function Get-LocalChanges([string]$Root) {
    $dir = Join-Path $Root 'changes'
    if (-not (Test-Path -LiteralPath $dir)) { return }
    Get-ChildItem -LiteralPath $dir -Filter '*.json' -File | ForEach-Object {
        # Dates stay text: ConvertFrom-Json would turn approvedAt into a local DateTime.
        try { Get-Content -LiteralPath $_.FullName -Raw | ConvertFrom-Json -DateKind String } catch { Write-Warning "unreadable change file: $($_.Name)" }
    } | Where-Object { $_.id -and $_.sha } | Sort-Object approvedAt, id
}

function Save-LocalChange([string]$Root, $Change) { Write-LocalJson (Join-Path $Root "changes/$($Change.id).json") $Change }

# Changes one field set on the newest copy of the file. A removed change stays removed.
function Update-LocalChange([string]$Root, [string]$Id, [hashtable]$Set) {
    $file = Join-Path $Root "changes/$Id.json"
    if (-not (Test-Path -LiteralPath $file)) { return }
    $change = Get-Content -LiteralPath $file -Raw | ConvertFrom-Json -DateKind String
    foreach ($key in $Set.Keys) { $change | Add-Member -NotePropertyName $key -NotePropertyValue $Set[$key] -Force }
    Save-LocalChange $Root $change
}

# What the app shows while there is no new build to apply: building, blocked, failed or idle, and why.
function Write-LocalStatus([string]$Root, [string]$State, [string]$Message = '') {
    Write-LocalJson (Join-Path $Root 'status.json') @{ state = $State; message = $Message; at = [DateTime]::UtcNow.ToString('o') }
}

# Names the current 20 minute part of the 8 AM hour, Pacific time. Empty outside that hour.
function Get-ReleaseSlot([DateTime]$Utc) {
    $now = [TimeZoneInfo]::ConvertTimeBySystemTimeZoneId($Utc, 'UTC', 'Pacific Standard Time')
    if ($now.Hour -eq 8) { '{0:yyyy-MM-dd} 8:{1:D2}' -f $now, ([Math]::Floor($now.Minute / 20) * 20 -as [int]) }
}

# Forgets each change whose approved commit is on main, however it landed.
function Remove-LandedChanges([string]$Root, [string]$Repo) {
    foreach ($change in Get-LocalChanges $Root | Where-Object status -NE 'landing') {
        git -C $Repo merge-base --is-ancestor $change.sha origin/main 2>$null
        if ($LASTEXITCODE -eq 0) { Remove-Item -LiteralPath (Join-Path $Root "changes/$($change.id).json") -Force; "on main: $($change.id)" }
    }
}

# Release-Note lines of a commit range, newest first. "none" is not a note.
# The whole message is read: git counts a trailer only in the last paragraph, and many commits put a blank line after it.
function Get-ReleaseNotes([string]$Repo, [string]$Range) {
    $log = (git -C $Repo log $Range --no-merges '--format=%H%x1f%B%x1e') -join "`n"
    foreach ($entry in ($log -split [char]0x1e)) {
        $sha, $body = $entry.Trim() -split [char]0x1f, 2
        foreach ($match in [regex]::Matches("$body", '(?im)^Release-Note:[ \t]*(.+?)[ \t]*$')) {
            $text = $match.Groups[1].Value
            if ($text -notmatch '^none\b') { [pscustomobject]@{ sha = $sha; note = $text } }
        }
    }
}

# Merges one change into $Head in the git store, without a checkout. Returns the new commit, 'landed' when $Main
# holds the change, or 'conflict' plus one conflicting file per line.
function Join-LocalChange([string]$Repo, [string]$Head, [string]$Main, $Change) {
    git -C $Repo merge-base --is-ancestor $Change.sha $Main 2>$null
    if ($LASTEXITCODE -eq 0) { return 'landed' }
    $out = @(git -C $Repo merge-tree --write-tree --name-only --no-messages $Head $Change.sha 2>&1)
    if ($LASTEXITCODE -eq 1) { return (@('conflict') + @($out | Select-Object -Skip 1 -Unique)) -join "`n" }
    if ($LASTEXITCODE) { throw "merge of $($Change.id) failed: $out" }
    $names = 'GIT_AUTHOR_NAME', 'GIT_AUTHOR_EMAIL', 'GIT_COMMITTER_NAME', 'GIT_COMMITTER_EMAIL', 'GIT_AUTHOR_DATE', 'GIT_COMMITTER_DATE'
    $values = 'Leonidas local build', 'local-build@invalid', 'Leonidas local build', 'local-build@invalid', $Change.approvedAt, $Change.approvedAt
    foreach ($i in 0..5) { Set-Item "Env:$($names[$i])" $values[$i] }
    try { $commit = git -C $Repo commit-tree $out[0] -p $Head -p $Change.sha -m "Local build: $($Change.id)" }
    finally { $names | ForEach-Object { Remove-Item "Env:$_" } }
    if ($LASTEXITCODE) { throw "commit of $($Change.id) failed" }
    return "$commit".Trim()
}
