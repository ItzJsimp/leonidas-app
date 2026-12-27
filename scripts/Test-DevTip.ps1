<#
.SYNOPSIS
  The green gate for the dev branch: type-checks and tests what a candidate `dev` tip changed.
.DESCRIPTION
  Runs in the merge worktree (default C:/lcw/dev-merge) at its current commit.
  - `vp run typecheck` (the CI command) for apps/web and apps/server (only when files under that app or packages/ changed).
    Errors and warnings both count: the Effect checker exits 2 on a warning, and CI stops there.
    A check fails only on diagnostics that origin/main (-Base) does not already have.
  - vitest on the changed test files and on the sibling test of each changed source file. For apps/web this includes
    the sibling browser tests, except the files in apps/web/browserTestsKnownFailing.ts.
    A test fails the gate only when origin/main (-Base) does not already fail it (compared by test name).
  - node scripts/lint-ratchet.ts (the CI lint gate), when the script exists.
  - `vp run knip:check` (the CI knip gate), when a file under apps/, packages/ or the knip or package config changed.
  - The mobile dependency-graph test (apps/mobile/src/dependency-graph.test.ts), when a file under apps/mobile/src changed.
  - Whole-tree tests that a change elsewhere breaks: React Compiler coverage (apps/web/src), the agent context and instruction budgets (provider-core, server mcp and provider), and the migration list (server Migrations).
  - -Keys re-runs only the named checks (used while bisecting to a culprit branch).
  Returns one object: Status (green | red | unavailable), FailKeys, Notes.
  `unavailable` means the gate could not run (no dependencies, install failed); callers fail open.
  Check keys: `tsc|<package>`, `test|<package>|<test file relative to the package>`, `lint|ratchet` and `knip|check`.
#>
[CmdletBinding()]
param(
    [string]$Worktree = 'C:/lcw/dev-merge',
    [Parameter(Mandatory)][string]$Base,
    [string[]]$Keys,
    [int]$MaxTestFiles = 80
)

$ErrorActionPreference = 'Stop'
$common = (git -C $Worktree rev-parse --path-format=absolute --git-common-dir).Trim()
$notes = [System.Collections.Generic.List[string]]::new()
function Result([string]$status, [string[]]$fail = @()) {
    [pscustomobject]@{ Status = $status; FailKeys = @($fail); Notes = @($notes) }
}
function Get-Package([string]$file) { if ($file -match '^(apps/[^/]+|packages/[^/]+)/') { $Matches[1] } }

# Dependencies: one install per lockfile content. A failed install makes the gate unavailable.
$lockHash = (Get-FileHash -LiteralPath (Join-Path $Worktree 'pnpm-lock.yaml') -Algorithm SHA1).Hash
$stamp = Join-Path $Worktree 'node_modules/.dev-gate-lock'
$vp = Join-Path $Worktree 'node_modules/.bin/vp.cmd'

# A test file that hangs (a browser launch from a shell) must not freeze the whole queue: stop the run's own
# process tree by the PID we started, then report no result. 2026-12-01: one hung run blocked every entry.
$TestRunMinutes = 40
function Invoke-VitestLimited([string]$report, [string[]]$files) {
    # Every web test run claims the e2e ports, so a run in another worktree would stop this one at startup.
    $ports = foreach ($i in 1, 2) { [System.Net.Sockets.TcpListener]::new([System.Net.IPAddress]::Loopback, 0) }
    $ports | ForEach-Object Start
    $env:LEONIDAS_E2E_BROWSER_PORT, $env:LEONIDAS_E2E_SERVER_PORT = $ports | ForEach-Object { $_.LocalEndpoint.Port }
    $ports | ForEach-Object Stop
    $log = [System.IO.Path]::GetTempFileName()
    try {
        $run = Start-Process -FilePath $vp -ArgumentList (@('test', 'run', '--reporter=json', "--outputFile=$report") + $files) `
            -NoNewWindow -PassThru -RedirectStandardOutput $log -RedirectStandardError "$log.err"
        if (-not $run.WaitForExit($TestRunMinutes * 60000)) {
            & taskkill /T /F /PID $run.Id *> $null
            Remove-Item -LiteralPath $report -Force -ErrorAction SilentlyContinue
            $script:testRunTimedOut = $true
        }
    } finally { Remove-Item -LiteralPath $log, "$log.err" -Force -ErrorAction SilentlyContinue }
}
# Knip can look stuck when the queue runs at low disk priority. 2026-12-26: one run held the queue for over an hour.
# A second try, then a red result that says so. It never counts as a pass.
$KnipRunMinutes = 8
function Invoke-KnipLimited {
    $log = [System.IO.Path]::GetTempFileName()
    try {
        foreach ($try in 1, 2) {
            $run = Start-Process -FilePath $vp -ArgumentList 'run', 'knip:check' -NoNewWindow -PassThru -RedirectStandardOutput $log -RedirectStandardError "$log.err"
            $null = $run.Handle # Without this, ExitCode stays empty after the process ends.
            if ($run.WaitForExit([int]($KnipRunMinutes * 60000))) {
                $out = @(Get-Content -LiteralPath $log, "$log.err" | ForEach-Object { "$_" -replace '\x1b\[[0-9;]*m', '' })
                return [pscustomobject]@{ Code = $run.ExitCode; Out = $out }
            }
            & taskkill /T /F /PID $run.Id *> $null
        }
        [pscustomobject]@{ Code = 1; Out = @("knip ran for over $KnipRunMinutes minutes twice and was stopped. The change is probably fine: check the queue for low disk priority (lib/LocalRuntime.ps1)") }
    } finally { Remove-Item -LiteralPath $log, "$log.err" -Force -ErrorAction SilentlyContinue }
}
if (-not (Test-Path -LiteralPath $vp) -or -not (Test-Path -LiteralPath $stamp) -or ((Get-Content -LiteralPath $stamp -Raw).Trim() -ne $lockHash)) {
    $notes.Add('installing dependencies in the merge worktree')
    Push-Location $Worktree
    try {
        $env:CI = 'true'
        & npx --yes pnpm@11.10.0 install --frozen-lockfile --prefer-offline *> (Join-Path $common 'leonidas-gate-install.log')
        if ($LASTEXITCODE -ne 0) { $notes.Add("install failed (exit $LASTEXITCODE)"); return Result 'unavailable' }
    } finally { Pop-Location }
    Set-Content -LiteralPath $stamp -Value $lockHash
}

# Chromium for the web screen tests. It does nothing when the browser is already there.
function Install-TestBrowser {
    $cli = Join-Path $Worktree 'apps/web/node_modules/playwright/cli.js'
    if (-not (Test-Path -LiteralPath $cli)) { return }
    & node $cli install --only-shell chromium *> (Join-Path $common 'leonidas-gate-browser-install.log')
    if ($LASTEXITCODE -ne 0) { $notes.Add("Chromium install failed (exit $LASTEXITCODE)") }
}

function Get-TscErrors([string]$package) {
    Push-Location (Join-Path $Worktree $package)
    try {
        # The CI command. Plain tsc misses the Effect checker, whose warnings exit 2 (2026-11-11: a release run failed on one).
        $out = @(& $vp run typecheck 2>&1 | ForEach-Object { "$_" -replace '\x1b\[[0-9;]*m', '' })
        $code = $LASTEXITCODE
        $diag = @($out | Where-Object { $_ -match ': (error|warning) TS\d+:' } |
                ForEach-Object { ($_ -replace '\(\d+,\d+\)', '') } | Sort-Object -Unique)
        # A failed run with no diagnostic line must still fail the gate.
        if ($code -ne 0 -and $diag.Count -eq 0) { $diag = @("typecheck exited $code with no diagnostic line") }
        $diag
    } finally { Pop-Location }
}

# The branch name, or the commit when detached. Restoring a branch keeps a later land from finding "no commit ahead".
function Get-WorktreeHead {
    $branch = git -C $Worktree symbolic-ref -q --short HEAD
    if ($branch) { return $branch.Trim() }
    (git -C $Worktree rev-parse HEAD).Trim()
}

function Restore-WorktreeHead([string]$head) {
    git -C $Worktree show-ref -q --verify "refs/heads/$head"
    if ($LASTEXITCODE -eq 0) { git -C $Worktree checkout -q $head }
    else { git -C $Worktree checkout -q --detach $head }
}

# Errors origin/main already has, per package, cached by its commit.
function Get-BaselineErrors([string]$package) {
    $cache = Join-Path $common ("leonidas-gate-tc2-baseline-{0}-{1}.txt" -f $Base.Substring(0, 10), ($package -replace '/', '_'))
    if (Test-Path -LiteralPath $cache) { return @(Get-Content -LiteralPath $cache) }
    $head = Get-WorktreeHead
    git -C $Worktree checkout -q --detach $Base
    try { $errs = Get-TscErrors $package } finally { Restore-WorktreeHead $head }
    Set-Content -LiteralPath $cache -Value $errs
    return $errs
}

# The vitest report path of a test result, relative to its package.
function Get-TestRelPath([string]$name, [string]$package) {
    $rel = $name -replace '\\', '/'
    $idx = $rel.IndexOf("$package/")
    if ($idx -ge 0) { $rel.Substring($idx + $package.Length + 1) } else { $rel }
}

# Failed tests per test file, from a vitest JSON report. A file that fails before any test runs maps to @().
function Get-FailedTestNames($json, [string]$package) {
    $out = @{}
    foreach ($r in $json.testResults | Where-Object { $_.status -eq 'failed' }) {
        $out[(Get-TestRelPath $r.name $package)] = @($r.assertionResults | Where-Object { $_.status -eq 'failed' } | ForEach-Object { $_.fullName })
    }
    $out
}

# Failed tests origin/main already has, for the given test files. A file missing at -Base is not in the result.
function Get-BaselineFailedTests([string]$package, [string[]]$files) {
    $out = @{}
    $head = Get-WorktreeHead
    git -C $Worktree checkout -q --detach $Base
    try {
        $present = @($files | Where-Object { Test-Path -LiteralPath (Join-Path $Worktree "$package/$_") })
        if ($present.Count -eq 0) { return $out }
        $report = Join-Path $env:TEMP ("dev-gate-base-{0}.json" -f [guid]::NewGuid().ToString('N'))
        Push-Location (Join-Path $Worktree $package)
        try { Invoke-VitestLimited $report $present } finally { Pop-Location }
        if (-not (Test-Path -LiteralPath $report)) { return $out }
        $json = Get-Content -LiteralPath $report -Raw | ConvertFrom-Json
        Remove-Item -LiteralPath $report -Force
        foreach ($r in $json.testResults) {
            $out[(Get-TestRelPath $r.name $package)] = @($r.assertionResults | Where-Object { $_.status -eq 'failed' } | ForEach-Object { $_.fullName })
        }
        return $out
    } finally { Restore-WorktreeHead $head }
}

# Plan: which checks to run.
$plan = [System.Collections.Generic.List[string]]::new()
if ($Keys) {
    # While bisecting, a test file a later branch adds does not exist yet at an earlier commit.
    foreach ($k in $Keys) {
        $p = $k.Split('|')
        if ($p[0] -eq 'test' -and -not (Test-Path -LiteralPath (Join-Path $Worktree "$($p[1])/$($p[2])"))) { continue }
        $plan.Add($k)
    }
}
else {
    $changed = @(git -C $Worktree diff --name-only --diff-filter=AM $Base HEAD)
    # The packages the release type-checks. One list, read by team-release.yml too. 2026-12-03: client-runtime was missing here, so a type error landed and blocked every release.
    foreach ($pkg in (Get-Content -LiteralPath (Join-Path $Worktree 'scripts/release-gate-packages.json') -Raw | ConvertFrom-Json).typecheck) {
        if ($changed | Where-Object { $_ -like "$pkg/*" -or $_ -like 'packages/*' }) { $plan.Add("tsc|$pkg") }
    }
    $tests = [System.Collections.Generic.SortedSet[string]]::new()
    foreach ($f in $changed) {
        $pkg = Get-Package $f
        if (-not $pkg -or $f -notmatch '\.(ts|tsx)$') { continue }
        $cand = if ($f -match '\.test\.tsx?$') { $f } else { $f -replace '\.(ts|tsx)$', '.test.$1' }
        if (Test-Path -LiteralPath (Join-Path $Worktree $cand)) { [void]$tests.Add("test|$pkg|$($cand.Substring($pkg.Length + 1))") }
        # Web screen tests (`X.browser.test.tsx`, `X.<topic>.browser.test.tsx`). The release runs them, so the gate must too.
        if ($pkg -ne 'apps/web' -or $f -match '\.test\.tsx?$') { continue }
        $dir = Split-Path (Join-Path $Worktree $f) -Parent
        $stem = [IO.Path]::GetFileNameWithoutExtension($f)
        foreach ($t in Get-ChildItem -Path $dir -File -Filter "$stem.*" -ErrorAction SilentlyContinue | Where-Object { $_.Name -match '\.browser\.test\.tsx?$' }) {
            $rel = "$(Split-Path $f.Substring($pkg.Length + 1) -Parent)/$($t.Name)" -replace '\\', '/'
            [void]$tests.Add("test|$pkg|$rel")
        }
    }
    # The browser project skips the known-failing list. A run that names only skipped files has nothing to run.
    $skipList = Join-Path $Worktree 'apps/web/browserTestsKnownFailing.ts'
    if (Test-Path -LiteralPath $skipList) {
        foreach ($m in [regex]::Matches((Get-Content -LiteralPath $skipList -Raw), '"(src/[^"]+\.browser\.test\.tsx?)"')) {
            [void]$tests.Remove("test|apps/web|$($m.Groups[1].Value)")
        }
    }
    if ($tests.Count -gt $MaxTestFiles) { $notes.Add("test files capped at $MaxTestFiles of $($tests.Count)") }
    # CI parity: the layer rules of the mobile app run as a normal test file.
    $graphTest = "apps/mobile/src/dependency-graph.test.ts"
    if ((Test-Path -LiteralPath (Join-Path $Worktree $graphTest)) -and ($changed | Where-Object { $_ -like "apps/mobile/src/*" })) { [void]$tests.Add("test|apps/mobile|src/dependency-graph.test.ts") }
    # CI parity: whole-tree checks that a change elsewhere breaks. Each one turned main red on 2026-12-18.
    $treeTests = @(
        @{ when = '^apps/web/src/.*\.tsx?$'; test = 'test|apps/web|src/reactCompilerCoverage.test.ts' },
        @{ when = '^(packages/provider-core/|apps/server/src/(mcp|provider)/)'; test = 'test|apps/server|src/provider/AgentContextBudget.test.ts' },
        @{ when = '^(packages/provider-core/|apps/server/src/(mcp|provider)/)'; test = 'test|packages/provider-core|src/server/instructionBudget.test.ts' },
        @{ when = '^apps/server/src/persistence/Migrations/'; test = 'test|apps/server|src/persistence/reconcileV2PreviewMigration.test.ts' }
    )
    foreach ($t in $treeTests) {
        $parts = $t.test.Split('|')
        if ((Test-Path -LiteralPath (Join-Path $Worktree "$($parts[1])/$($parts[2])")) -and ($changed | Where-Object { $_ -match $t.when })) { [void]$tests.Add($t.test) }
    }
    $tests | Select-Object -First $MaxTestFiles | ForEach-Object { $plan.Add($_) }
    # The CI lint gate: any lint error missing from scripts/lint-baseline.json fails the landing.
    if (Test-Path -LiteralPath (Join-Path $Worktree 'scripts/lint-ratchet.ts')) { $plan.Add('lint|ratchet') }
    # CI parity: knip finds unused files, dependencies and exports. CI runs it on every push.
    if ($changed | Where-Object { $_ -match '^(apps|packages)/|^(knip\.jsonc?|package\.json|pnpm-lock\.yaml)$' }) { $plan.Add('knip|check') }
}

$fail = [System.Collections.Generic.List[string]]::new()
foreach ($key in ($plan | Where-Object { $_ -like 'tsc|*' })) {
    $pkg = $key.Split('|')[1]
    $baseline = @(Get-BaselineErrors $pkg)
    $new = @(Get-TscErrors $pkg | Where-Object { $_ -notin $baseline })
    if ($new.Count -gt 0) { $fail.Add($key); $notes.Add("$key : $($new.Count) new error(s), first: $($new[0])") }
}
foreach ($group in ($plan | Where-Object { $_ -like 'test|*' } | Group-Object { $_.Split('|')[1] })) {
    $pkg = $group.Name
    $files = @($group.Group | ForEach-Object { $_.Split('|')[2] })
    $report = Join-Path $env:TEMP ("dev-gate-{0}.json" -f [guid]::NewGuid().ToString('N'))
    if ($files -match '\.browser\.test\.tsx?$') { Install-TestBrowser }
    Push-Location (Join-Path $Worktree $pkg)
    $script:testRunTimedOut = $false
    try { Invoke-VitestLimited $report $files } finally { Pop-Location }
    if (-not (Test-Path -LiteralPath $report)) {
        # No report means the runner itself broke (bad config or a missing file): count every file as failed.
        foreach ($f in $files) { $fail.Add("test|$pkg|$f") }
        $notes.Add($(if ($script:testRunTimedOut) { "test run in $pkg hung for over $TestRunMinutes minutes and was stopped" } else { "test runner in $pkg produced no report" }))
        continue
    }
    $json = Get-Content -LiteralPath $report -Raw | ConvertFrom-Json
    Remove-Item -LiteralPath $report -Force
    # Like the type check, a test fails the gate only when origin/main does not already fail it.
    $headFailed = Get-FailedTestNames $json $pkg
    if ($headFailed.Count -eq 0) { continue }
    $baseFailed = Get-BaselineFailedTests $pkg @($headFailed.Keys)
    foreach ($rel in $headFailed.Keys) {
        $names = @($headFailed[$rel])
        $known = $baseFailed[$rel]
        # No names means the file broke before its tests ran. No baseline means the file is new or passes on origin/main.
        $new = @(if ($names.Count -eq 0 -or $null -eq $known) { $rel } else { $names | Where-Object { $_ -notin $known } })
        if ($new.Count -gt 0) { $fail.Add("test|$pkg|$rel"); $notes.Add("test|$pkg|$rel : $($new.Count) new failure(s), first: $($new[0])") }
        else { $notes.Add("test|$pkg|$rel : only failures origin/main already has") }
    }
}
if ($plan -contains 'lint|ratchet') {
    $savedPath = $env:PATH
    $env:PATH = "$(Join-Path $Worktree 'node_modules/.bin');$env:PATH"
    Push-Location $Worktree
    try { $out = @(& node scripts/lint-ratchet.ts 2>&1 | ForEach-Object { "$_" }); $code = $LASTEXITCODE }
    finally { Pop-Location; $env:PATH = $savedPath }
    if ($code -ne 0) {
        $fail.Add('lint|ratchet')
        $notes.Add("lint|ratchet : $(@($out | Where-Object { $_ -match '\S' -and $_ -notmatch 'DeprecationWarning|trace-deprecation' })[0..3] -join ' | ')")
    }
}
if ($plan -contains 'knip|check') {
    Push-Location $Worktree
    try { $knip = Invoke-KnipLimited; $out = $knip.Out; $code = $knip.Code }
    finally { Pop-Location }
    if ($code -ne 0) {
        $fail.Add('knip|check')
        $notes.Add("knip|check : $(@($out | Where-Object { $_ -match '\S' -and $_ -notmatch '^\$ knip|^vp run' })[0..3] -join ' | ')")
    }
}
if ($fail.Count -gt 0) { return Result 'red' $fail }
Result 'green'
