#Requires -Version 7.0
<#
.SYNOPSIS
  One session-start routine for every engine (Claude settings.json, Codex hooks.json).
.DESCRIPTION
  The engine holds the first prompt until this script exits, so only the fast steps run inline:
  guarded source sync and the adapter drift check. The AIOS task view (only when nested in an AIOS),
  the next-action install and the branch status run in the background. Background warnings go to
  <git dir>/leonidas-session-start.log and show in the next session's report. -Json wraps the report for Codex.
#>
param([switch]$Json, [switch]$Background)

$ErrorActionPreference = 'Continue'
$aios = Join-Path $PSScriptRoot '../../..'
$gitDir = git -C $PSScriptRoot rev-parse --absolute-git-dir 2>$null
$log = Join-Path ($gitDir ? $gitDir : [IO.Path]::GetTempPath()) 'leonidas-session-start.log'
# Each step is isolated: one failing helper must not hide the rest of the report.
function Step([string]$Name, [scriptblock]$Body) {
    try { & $Body } catch { "[WARN] ${Name}: $($_.Exception.Message)" }
}
# Start-Process joins its arguments without quotes, so a path with a space needs its own.
function Start-Hidden([string]$Script, [string[]]$Arguments = @()) {
    $window = $IsWindows ? @{ WindowStyle = 'Hidden' } : @{}
    Start-Process pwsh @window -ArgumentList (@('-NoProfile', '-File', "`"$(Join-Path $PSScriptRoot $Script)`"") + $Arguments)
}

if ($Background) {
    # The open log is the lock: sessions that start together share one run.
    try { $stream = [IO.File]::Open($log, 'OpenOrCreate', 'Write', 'Read') } catch [IO.IOException] { exit 0 }
    try {
        $result = & {
            if (Test-Path -LiteralPath (Join-Path $aios 'tasks')) {
                Step 'task view' { & (Join-Path $PSScriptRoot 'Sync-ProjectTaskViews.ps1') -RepoPath $aios -Project leonidas-code }
            }
            Step 'next action' { & (Join-Path $PSScriptRoot 'Install-NextAction.ps1') }
        } *>&1 | Out-String
        $bytes = [Text.Encoding]::UTF8.GetBytes($result)
        $stream.SetLength(0)
        $stream.Write($bytes, 0, $bytes.Length)
    } finally { $stream.Dispose() }
    exit 0
}

$report = & {
    Step 'source sync' { & (Join-Path $PSScriptRoot 'Sync-LeonidasSource.ps1') | Select-Object -Last 3 }
    Step 'adapters' { & (Join-Path $PSScriptRoot 'Build-AgentAdapters.ps1') -Check }
    Step 'last background run' {
        if (Test-Path -LiteralPath $log) {
            # Read shares the file with a background run that still holds it open for writing.
            $reader = [IO.StreamReader]::new([IO.File]::Open($log, 'Open', 'Read', 'ReadWrite'))
            try { $reader.ReadToEnd() -split '\r?\n' -match '^\[WARN\]' } finally { $reader.Dispose() }
        }
    }
    Step 'background steps' { Start-Hidden 'Session-Start.ps1' '-Background' }
    Step 'branch status' { Start-Hidden 'Write-BranchStatus.ps1' }
} *>&1 | Out-String

if ($Json) {
    @{ hookSpecificOutput = @{ hookEventName = 'SessionStart'; additionalContext = $report.Trim() } } | ConvertTo-Json -Compress
} else {
    $report.Trim()
}
exit 0
