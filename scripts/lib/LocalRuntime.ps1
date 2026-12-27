# Shared by Stage-LocalRuntime.ps1, Watch-LocalRuntime.ps1 and Set-LocalChange.ps1. Dot-source it.
# local-runtime/changes/<id>.json holds one approved change that is not on main yet:
#   id, branch, sha, task, threadId, notes[], approvedAt, status (approved | landing | not_landed | conflict), error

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
