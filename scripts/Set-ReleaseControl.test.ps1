$ErrorActionPreference = 'Stop'
# Fake gh: records each call and answers the three reads Status makes.
$global:calls = @()
function gh {
    $global:calls += ($args -join ' '); $global:LASTEXITCODE = 0
    if ($args[0] -eq 'variable' -and $args[1] -eq 'get') { return 'true' }
    if ($args[0] -eq 'release') { return '[{"tagName":"v0.9.9","publishedAt":"2026-12-18T00:00:00Z"}]' }
    if ($args[0] -eq 'api') { return '4' }
}
$script = "$PSScriptRoot/Set-ReleaseControl.ps1"
& $script -Action Pause | Out-Null
if (-not ($global:calls -match 'variable set RELEASE_PAUSED --body true')) { throw "Pause must set RELEASE_PAUSED true: $global:calls" }
& $script -Action Resume | Out-Null
if (-not ($global:calls -match 'variable set RELEASE_PAUSED --body false')) { throw 'Resume must set RELEASE_PAUSED false.' }
& $script -Action ShipNow | Out-Null
if (-not ($global:calls -match 'workflow run release-batch.yml')) { throw 'ShipNow must ask release-batch.yml, which decides.' }
if ($global:calls -match 'team-release') { throw 'ShipNow must not start the team release itself.' }
$status = (& $script -Action Status) -join "`n"
if ($status -notmatch 'paused: True' -or $status -notmatch 'v0.9.9' -or $status -notmatch 'waiting: 4') { throw "Status output wrong: $status" }
Write-Host 'Release control pause, resume, ship now and status checks passed.'
