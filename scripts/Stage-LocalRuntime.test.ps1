$ErrorActionPreference = 'Stop'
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
if ((Run) -notmatch 'plan: build abc123') { throw 'Web, server and migration changes must pass the gate.' }

foreach ($bad in 'apps/desktop/src/main.ts', 'services/scribe-engine/x.rs', 'native/resource-monitor/y.rs', 'pnpm-lock.yaml') {
    $global:stagerTestDiff = @('apps/web/src/a.ts', $bad)
    if ((Run) -notmatch "needs a full release: .*$([regex]::Escape($bad))") { throw "$bad must need a full release." }
}
$global:stagerTestDiff = @('apps/desktop-ui-notes.md')
if ((Run) -notmatch 'plan: build') { throw 'A path that only starts like apps/desktop must pass.' }

$global:stagerTestNoTag = $true
if ((Run) -notmatch 'needs a full release: no tag v1.2.3') { throw 'A missing tag must refuse.' }
Remove-Item $state -Recurse -Force
Write-Host 'Stage-LocalRuntime gate checks passed.'
