$ErrorActionPreference = 'Stop'
# Fake gh: one failed CI run; its jobs come from $global:healerTestJobs. Functions shadow the real gh.
$global:healerTestJobs = @()
function gh {
    $global:LASTEXITCODE = 0
    if ($args[0] -eq 'auth') { if ($global:healerTestLoggedOut) { $global:LASTEXITCODE = 1 }; return }
    if ($args[1] -eq 'list') {
        if ($args -contains 'CI') { return '[{"databaseId":7,"headSha":"abcdef1234567890","status":"completed","conclusion":"failure"}]' }
        return '[]'
    }
    return (@{ jobs = $global:healerTestJobs } | ConvertTo-Json -Depth 5)
}
$healer = "$PSScriptRoot/Invoke-CiHealer.ps1"
function New-State { $dir = Join-Path $env:TEMP "ci-healer-test-$([Guid]::NewGuid())"; New-Item -ItemType Directory $dir | Out-Null; $dir }
function Read-Entry($dir) { (Get-Content (Join-Path $dir 'ledger.json') -Raw | ConvertFrom-Json -AsHashtable)['CI@abcdef1234567890'] }

# Outage: the only failed job never got past runner setup.
$global:healerTestJobs = @(@{ conclusion = 'failure'; steps = @(@{ name = 'Set up job'; conclusion = 'failure' }) })
$dir = New-State
$out = & $healer -StateDir $dir -DryRun
if ($out) { throw "Outage must not start an agent: $out" }
if ((Read-Entry $dir).state -ne 'outage') { throw 'Outage must be recorded once.' }

# Code failure: a test step failed, so a fix run starts, up to 3 tries.
$global:healerTestJobs = @(@{ conclusion = 'failure'; steps = @(@{ name = 'Set up job'; conclusion = 'success' }, @{ name = 'Test'; conclusion = 'failure' }) })
$dir = New-State
foreach ($try in 1..3) {
    $out = & $healer -StateDir $dir -DryRun
    if ("$out" -notmatch "try $try") { throw "Try $try must start a fix run: $out" }
}
$out = & $healer -StateDir $dir -DryRun
if ($out) { throw "A 4th try must not start: $out" }
if ((Read-Entry $dir).state -ne 'gave-up') { throw 'After 3 tries the healer must give up.' }

# Daily cap: a cap of 1 blocks the second run today.
$dir = New-State
& $healer -StateDir $dir -DryRun -MaxRunsPerDay 1 | Out-Null
$out = & $healer -StateDir $dir -DryRun -MaxRunsPerDay 1
if ($out) { throw "The daily cap must stop a second run: $out" }
# The cap toasts once a day, and a healed try does not count against it.
& $healer -StateDir $dir -DryRun -MaxRunsPerDay 1 | Out-Null
& $healer -StateDir $dir -DryRun -MaxRunsPerDay 1 | Out-Null
if (@(Select-String -Path (Join-Path $dir 'healer.log') -Pattern 'used its 1 fix runs today').Count -ne 1) { throw 'The cap must toast once a day.' }
$dir = New-State
@{ 'CI@oldsha' = @{ workflow = 'CI'; sha = 'oldsha'; runId = 6; tries = 1; state = 'fixed'; lastTry = (Get-Date -Format 'yyyy-MM-dd HH:mm:ss') } } | ConvertTo-Json | Set-Content (Join-Path $dir 'ledger.json')
$out = & $healer -StateDir $dir -DryRun -MaxRunsPerDay 1
if ("$out" -notmatch 'try 1|try 2') { throw "A healed try must not use up the cap: $out" }
# Logged out: no run, one toast a day, and the ledger records the day.
$global:healerTestLoggedOut = $true
$dir = New-State
$out = & $healer -StateDir $dir -DryRun
if ($out) { throw "A logged-out gh must not start a run: $out" }
& $healer -StateDir $dir -DryRun | Out-Null
if (@(Select-String -Path (Join-Path $dir 'healer.log') -Pattern 'toast: gh is logged out').Count -ne 1) { throw 'Logged out must toast once a day.' }
$global:healerTestLoggedOut = $false
# Expired Claude login: the try is not counted, one toast, and no new agent until the login file changes.
function Get-Module { }   # no real toast in a test
function claude { $global:healerTestAgents++; 'Failed to authenticate: this login reached its time limit'; 'SessionEnd hook [x] failed: Hook cancelled' }
$global:healerTestAgents = 0
$dir = New-State
$savedConfig = $env:CLAUDE_CONFIG_DIR
try {
    $env:CLAUDE_CONFIG_DIR = $dir
    Set-Content (Join-Path $dir '.credentials.json') '{}'
    (Get-Item (Join-Path $dir '.credentials.json')).LastWriteTime = (Get-Date).AddDays(-1)
    foreach ($tick in 1..3) { & $healer -StateDir $dir }
    if ($global:healerTestAgents -ne 1) { throw "An expired login must start 1 agent, not $global:healerTestAgents." }
    if ((Read-Entry $dir).tries -ne 0) { throw 'An expired login must not use up a try.' }
    if (@(Select-String -Path (Join-Path $dir 'healer.log') -Pattern 'toast: The Claude login is expired').Count -ne 1) { throw 'An expired login must toast once.' }
    (Get-Item (Join-Path $dir '.credentials.json')).LastWriteTime = (Get-Date).AddMinutes(1)
    & $healer -StateDir $dir
    if ($global:healerTestAgents -ne 2) { throw 'A renewed login must start an agent again.' }
} finally { $env:CLAUDE_CONFIG_DIR = $savedConfig }
Write-Host 'CI healer Claude login, gh login, outage, retry, give-up and daily cap checks passed.'
