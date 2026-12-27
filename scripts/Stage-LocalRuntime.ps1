<#
.SYNOPSIS
  Build main plus the approved changes into something the installed Windows app can run (opt-in).
.DESCRIPTION
  Does nothing unless <stateDir>/local-runtime/enabled exists. Never call it alone: Watch-LocalRuntime.ps1
  decides when to build, so two builds never race.
  Compose: main plus each file in local-runtime/changes, merged in approval order. A change that conflicts is left out and says so.
  Slot build: web and server only, in local-runtime/slots/<sha>. The app reloads or restarts into it.
  App build: when the desktop shell, native code or dependencies changed, a whole unpacked app in
  local-runtime/apps/<sha>. The installed app is never overwritten, so it stays the fallback.
  Smoke: the built server runs under the app's own Electron on a throwaway home before the app sees it.
  The app reads ready.json (what to apply), status.json (why there is nothing to apply) and the notes in slot.json or local-app.json.
#>
[CmdletBinding()]
param(
    [string]$Sha,
    [string]$StateDir = $(Join-Path $(if ($env:T3CODE_HOME) { $env:T3CODE_HOME } else { Join-Path $HOME '.t3' }) 'userdata'),
    [string]$InstallDir = $(Join-Path $env:LOCALAPPDATA 'Programs/t3code'),
    [string]$AppVersion,
    [int]$KeepSlots = 3,
    [switch]$DryRun
)
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
$env:LEONIDAS_LOCAL_BUILD = '1'
. (Join-Path $PSScriptRoot 'lib/LocalRuntime.ps1')
$root = Join-Path $StateDir 'local-runtime'
if (-not (Test-Path -LiteralPath (Join-Path $root 'enabled'))) { exit 0 }

$repo = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
# A scheduled task starts in System32: every bare git call below needs the repo as cwd.
Set-Location -LiteralPath $repo
$log = Join-Path $root 'stage.log'
# The first line that names an error, so the app can say why a build failed.
function Get-FirstError([string]$text) {
    $lines = $text -split '\r?\n' | ForEach-Object { ($_ -replace '\x1b\[[0-9;]*m', '').Trim() } | Where-Object { $_ }
    $line = $lines | Where-Object { $_ -match '\berror\b|failed|cannot find' -and $_ -notmatch 'BuildCommandFailedError|DeprecationWarning|Build failed in|version-label' } | Select-Object -First 1
    if (-not $line) { $line = $lines | Select-Object -Last 1 }
    "$line".Substring(0, [Math]::Min(300, "$line".Length))
}
# Runs one build step and keeps its whole output in <step>.log. A busy computer can fail a step that passes a
# moment later, so it gets a second try, and the log keeps both.
function Invoke-Logged([string]$Name, [scriptblock]$Step) {
    $file = Join-Path $root "$($Name -replace ' ', '-').log"
    Set-Content -LiteralPath $file -Value ''
    foreach ($try in 1, 2) {
        $text = & $Step 2>&1 | Out-String
        $code = $LASTEXITCODE
        Add-Content -LiteralPath $file -Value "== try $try, exit $code`n$text"
        if (-not $code) { return }
        Log "$Name try $try failed: $(Get-FirstError $text)"
    }
    throw "$Name failed: $(Get-FirstError $text) Full log: $file"
}
function Log($m) {
    $line = "$([DateTime]::UtcNow.ToString('o')) $m"
    Write-Output $line
    if (-not $DryRun) { Add-Content -LiteralPath $log -Value $line }
}
# Paths that a slot cannot carry: the app shell, native code, and dependencies (Electron too).
# Tests, docs and the cloud relay never reach the installed app, so they need nothing.
$shellPaths = '^(apps/desktop/|native/|services/scribe-engine/|pnpm-lock\.yaml$)'
$ignoredPaths = '\.(test|testkit)\.|\.md$|/tests?/|TestHarness\.ts$'

function Get-ShellReason([string]$ShellRef, [string]$Head, $Changes) {
    git rev-parse -q --verify "$ShellRef^{commit}" 2>&1 | Out-Null
    if ($LASTEXITCODE) { return "no commit $ShellRef for the running app" }
    $files = @(git diff --name-only "$ShellRef..$Head")
    if ($LASTEXITCODE) { return "git diff $ShellRef..$Head failed" }
    foreach ($change in $Changes) { $files += @(git diff --name-only "$Head...$($change.sha)") }
    $hit = @($files | Select-Object -Unique | Where-Object { $_ -match $shellPaths -and $_ -notmatch $ignoredPaths })
    if ($hit) { return "$($hit.Count) changed file(s) in the desktop app, first: $($hit[0])" }
    return $null
}

if (-not $AppVersion) {
    $AppVersion = (Get-Item -LiteralPath (Join-Path $InstallDir 'Leonidas Code.exe')).VersionInfo.ProductVersion
    $AppVersion = ($AppVersion -split '\.' | Select-Object -First 3) -join '.'
}
if (-not $Sha) { $Sha = (git rev-parse origin/main).Trim() }
$Sha = (git rev-parse $Sha).Trim()
$changes = @(Get-LocalChanges $root)

# The shell this build runs in: the newest local app of this version, or the installed app.
$shellDir = $InstallDir; $shellRef = "v$AppVersion"; $shellSha = $null
$appFile = Join-Path $root 'app.json'
if (Test-Path -LiteralPath $appFile) {
    $localApp = Get-Content -LiteralPath $appFile -Raw | ConvertFrom-Json
    $dir = Join-Path $root "apps/$($localApp.sha)"
    if ($localApp.appVersion -eq $AppVersion -and $localApp.healthy -ne $false -and (Test-Path -LiteralPath (Join-Path $dir 'Leonidas Code.exe'))) {
        $shellDir = $dir; $shellRef = $localApp.sha; $shellSha = $localApp.sha
    }
}
$shellReason = Get-ShellReason $shellRef $Sha $changes
if ($DryRun) {
    Log "plan: $(if ($shellReason) { "app build ($shellReason)" } else { 'slot build' }) of $Sha plus $($changes.Count) approved change(s), app $AppVersion"
    exit 0
}

function Publish-Slot {
    # Flip: Windows cannot rename over a directory, so delete then move. The gap is milliseconds, and
    # the app reads current only at backend start.
    $next = Join-Path $root "current.$PID"
    New-Item -ItemType Junction -Path $next -Target $slot | Out-Null
    $current = Join-Path $root 'current'
    if (Test-Path -LiteralPath $current) { [IO.Directory]::Delete($current) }
    [IO.Directory]::Move($next, $current)
    Write-LocalJson (Join-Path $root 'ready.json') @{ sha = $Sha; at = [DateTime]::UtcNow.ToString('o'); kind = 'slot' }
    Write-LocalStatus $root 'ready'
}

# An agent starts this from Git Bash, whose link.exe hides the Microsoft linker that Rust needs.
$env:PATH = ($env:PATH -split ';' | Where-Object { $_ -notmatch '\\Git\\(usr|mingw64)\\bin' }) -join ';'

# One build checkout, so one stage at a time. A lock older than 26 minutes is from a stage the watchdog killed.
$lock = Join-Path $root 'stage.lock'
if ((Test-Path -LiteralPath $lock) -and ((Get-Date) - (Get-Item -LiteralPath $lock).LastWriteTime).TotalMinutes -lt 26) {
    # shortcut: a landing during a stage is skipped, the next landing stages the newer main.
    Log "skip $Sha`: another stage is running"; exit 0
}
Set-Content -LiteralPath $lock -Value $Sha
Write-LocalStatus $root 'building'
# Watchdog: a hung build must not hold the lock. It ends this stage and its children.
$dog = Start-Process pwsh -WindowStyle Hidden -PassThru -ArgumentList '-NoProfile', '-Command', "Start-Sleep 1500; taskkill /PID $PID /T /F"
$clock = [Diagnostics.Stopwatch]::StartNew()
$phases = [ordered]@{}
function Step([string]$name) { $phases[$name] = [int]$clock.Elapsed.TotalSeconds }
$vp = Join-Path $repo 'node_modules/.bin/vp.cmd'
if (-not (Test-Path $vp)) { $vp = 'vp' }
# Only this stage uses the build checkout, so a packaging lock there is from a build the watchdog killed.
# 2026-12-27: one such lock failed each build after it.
Remove-Item -LiteralPath (Join-Path $root 'build/.desktop-build.lock') -Recurse -Force -ErrorAction SilentlyContinue
# The scheduled task starts this at low CPU and disk priority. On a busy disk, two app builds then ran into the
# watchdog. At normal priority the same build took 3 minutes. The programs it starts inherit both.
if ($IsWindows) {
    $self = Get-Process -Id $PID
    $self.PriorityClass = 'Normal'
    $native = Add-Type -PassThru -Namespace Leonidas -Name DiskPriority -MemberDefinition '[DllImport("ntdll.dll")] public static extern int NtSetInformationProcess(IntPtr process, int kind, ref int value, int size);'
    $normal = 2
    [void]$native::NtSetInformationProcess($self.Handle, 33, [ref]$normal, 4)
}
try {
    # One reusable checkout, so a stage after the first only installs the difference.
    $build = Join-Path $root 'build'
    if (-not (Test-Path -LiteralPath $build)) { git -C $repo worktree add --detach $build $Sha 2>&1 | Out-Null }
    else { git -C $build checkout -q --detach $Sha }
    if ($LASTEXITCODE) { throw 'checkout failed' }

    # Fixed names and dates: the same main and the same changes always give the same commit.
    $included = @()
    $merge = @('-c', 'user.name=Leonidas local build', '-c', 'user.email=local-build@invalid', '-c', 'core.hooksPath=NUL', 'merge', '-q', '--no-edit', '--no-ff')
    foreach ($change in $changes) {
        git merge-base --is-ancestor $change.sha $Sha 2>$null
        if ($LASTEXITCODE -eq 0) { Remove-Item -LiteralPath (Join-Path $root "changes/$($change.id).json") -Force -ErrorAction SilentlyContinue; continue }
        $env:GIT_AUTHOR_DATE = $env:GIT_COMMITTER_DATE = $change.approvedAt
        git -C $build @merge -m "Local build: $($change.id)" $change.sha 2>&1 | Out-Null
        $merged = $LASTEXITCODE -eq 0
        Remove-Item Env:GIT_AUTHOR_DATE, Env:GIT_COMMITTER_DATE -ErrorAction SilentlyContinue
        if ($merged) {
            $included += $change
            if ($change.status -eq 'conflict') { Update-LocalChange $root $change.id @{ status = 'approved'; error = '' } }
            continue
        }
        $files = @(git -C $build diff --name-only --diff-filter=U)
        git -C $build merge --abort 2>&1 | Out-Null
        Log "left out $($change.id): conflict in $($files -join ', ')"
        Update-LocalChange $root $change.id @{ status = 'conflict'; error = "Conflicts with newer changes in: $(($files | Select-Object -First 5) -join ', ')" }
    }
    $mainSha = $Sha
    $Sha = (git -C $build rev-parse HEAD).Trim()
    $slot = Join-Path $root "slots/$Sha"
    # Compare the merged result: a local app already holds approved changes that main lacks.
    $shellReason = Get-ShellReason $shellRef $Sha @()
    # What this build holds: approved changes first, then what landed since the installed release.
    $contents = @($included | ForEach-Object { $c = $_; $c.notes | ForEach-Object { [ordered]@{ id = "$($c.id):$($c.sha)"; note = $_; changeId = $c.id } } }) +
        @(Get-ReleaseNotes $repo "v$AppVersion..$mainSha" | Select-Object -First 60 | ForEach-Object { [ordered]@{ id = $_.sha; note = $_.note } })
    Step 'merge'
    # Removing a change can lead back to a build that still exists: use it again.
    $old = if (Test-Path -LiteralPath (Join-Path $slot 'slot.json')) { Get-Content -LiteralPath (Join-Path $slot 'slot.json') -Raw | ConvertFrom-Json }
    if (-not $shellReason -and $old -and $old.healthy -ne $false -and $old.shellSha -eq $shellSha -and $old.appVersion -eq $AppVersion) {
        Publish-Slot
        Log "reused $Sha"
        return
    }
    # The build reads Google, relay and Clerk values from the main checkout's .env, as a release does.
    $mainCheckout = Split-Path -Parent (git -C $repo rev-parse --path-format=absolute --git-common-dir)
    $envFile = Join-Path $mainCheckout '.env'
    if (Test-Path -LiteralPath $envFile) { Copy-Item -LiteralPath $envFile -Destination (Join-Path $build '.env') -Force }
    Push-Location $build
    try {
        # Install only when the lockfile changed since the last finished install: a no-change install still took 8 to 11 minutes.
        # The marker is removed first, so an install the watchdog killed is redone.
        $lockHash = (Get-FileHash -LiteralPath 'pnpm-lock.yaml').Hash
        $marker = Join-Path $build '.install-ok'
        $installed = (Test-Path -LiteralPath $marker) -and ((Get-Content -LiteralPath $marker -Raw).Trim() -eq $lockHash) -and (Test-Path -LiteralPath 'node_modules')
        if (-not $installed) {
            Remove-Item -LiteralPath $marker -Force -ErrorAction SilentlyContinue
            & $vp i --frozen-lockfile 2>&1 | Out-Null
            if ($LASTEXITCODE) { throw 'install failed' }
            Set-Content -LiteralPath $marker -Value $lockHash
        }
        Step 'install'
        # Same channel and defines as a release: the repo build config reads these from the environment.
        Push-Location 'apps/server'
        try { Invoke-Logged 'build' { & $vp run build } } finally { Pop-Location }
        if (-not (Test-Path 'apps/server/dist/client/index.html')) { throw 'build left no dist/client/index.html' }
        # The server build leaves the development icons in dist/client. A release replaces them, so do the same.
        & node scripts/apply-web-brand-assets.ts production apps/server/dist/client 2>&1 | Out-Null
        if ($LASTEXITCODE) { throw 'brand icons failed' }
        Step 'build'

        if ($shellReason) {
            Log "app build: $shellReason"
            Push-Location 'apps/desktop'
            try { Invoke-Logged 'desktop build' { & $vp run build } } finally { Pop-Location }
            # Rust programs change rarely and take minutes: take them from the app this build replaces.
            foreach ($crate in @(
                    @{ Source = 'native/resource-monitor'; Flag = 'T3CODE_DESKTOP_REUSE_RESOURCE_MONITOR'; File = 'resource-monitor/t3-resource-monitor.exe' },
                    @{ Source = 'services/scribe-engine'; Flag = 'T3CODE_DESKTOP_REUSE_SCRIBE_ENGINE'; File = 'scribe-engine/scribe-engine.exe' })) {
                Set-Item "Env:$($crate.Flag)" 'false'
                $old = Join-Path $shellDir "resources/$($crate.File)"
                git diff --quiet $shellRef HEAD -- $crate.Source 2>$null
                if ($LASTEXITCODE -or -not (Test-Path -LiteralPath $old)) { continue }
                $target = Join-Path $build "$($crate.Source)/target/x86_64-pc-windows-msvc/release/$(Split-Path $crate.File -Leaf)"
                New-Item -ItemType Directory -Force -Path (Split-Path $target) | Out-Null
                Copy-Item -LiteralPath $old -Destination $target -Force
                Set-Item "Env:$($crate.Flag)" 'true'
            }
            $out = Join-Path $root "apps/$Sha.build"
            Remove-Item -LiteralPath $out -Recurse -Force -ErrorAction SilentlyContinue
            Invoke-Logged 'app package' { & node scripts/build-desktop-artifact.ts --verbose --platform win --target dir --arch x64 --build-version $AppVersion --skip-build --output-dir $out }
            $unpacked = Get-ChildItem -LiteralPath $out -Directory | Where-Object { Test-Path -LiteralPath (Join-Path $_.FullName 'Leonidas Code.exe') } | Select-Object -First 1
            if (-not $unpacked) { throw 'app package left no unpacked app' }
            # Only an installer build writes these two. Without them the local app would never see a team release.
            foreach ($name in 'app-update.yml', 'elevate.exe') {
                Copy-Item -LiteralPath (Join-Path $InstallDir "resources/$name") -Destination (Join-Path $unpacked.FullName "resources/$name") -Force
            }
            $shellDir = $unpacked.FullName
            Step 'package'
        }
        $resources = Join-Path $shellDir 'resources'
        $exe = Join-Path $shellDir 'Leonidas Code.exe'

        # Smoke: the installed Electron as Node, deps from the installed server.asar.
        $hook = Join-Path $root 'asar-hook.mjs'
        $parent = ([Uri](Join-Path $resources 'server.asar/apps/server/dist/bin.mjs')).AbsoluteUri
        @"
import { register } from "node:module";
register("data:text/javascript," + encodeURIComponent(``
export async function resolve(s, c, next) {
  try { return await next(s, c); } catch (e) {
    if (e?.code !== "ERR_MODULE_NOT_FOUND" || /^[./]|^[a-z]+:/i.test(s)) throw e;
    return next(s, { ...c, parentURL: "$parent" });
  }
}``));
"@ | Set-Content -LiteralPath $hook -Encoding utf8
        $env:NODE_PATH = Join-Path $resources 'server.asar/node_modules'
        $env:NODE_OPTIONS = "--import=$(([Uri]$hook).AbsoluteUri)"
        try {
            node scripts/smoke.mjs --runtime $exe --entry (Resolve-Path 'apps/server/dist/bin.mjs').Path 2>&1 | ForEach-Object { Log "smoke: $_" }
            if ($LASTEXITCODE) { throw 'smoke failed' }
        } finally { Remove-Item Env:NODE_PATH, Env:NODE_OPTIONS -ErrorAction SilentlyContinue }

        Step 'smoke'
        if ($shellReason) {
            $app = Join-Path $root "apps/$Sha"
            Remove-Item -LiteralPath $app -Recurse -Force -ErrorAction SilentlyContinue
            Move-Item -LiteralPath $shellDir -Destination $app
            Remove-Item -LiteralPath $out -Recurse -Force -ErrorAction SilentlyContinue
            Write-LocalJson (Join-Path $app 'local-app.json') @{ sha = $Sha; changes = $contents }
            Write-LocalJson $appFile @{ sha = $Sha; appVersion = $AppVersion; healthy = $true; installedExe = (Join-Path $InstallDir 'Leonidas Code.exe') }
            Write-LocalJson (Join-Path $root 'ready.json') @{ sha = $Sha; at = [DateTime]::UtcNow.ToString('o'); kind = 'app' }
            Write-LocalStatus $root 'ready'
            $runningApp = try { (Get-Content -LiteralPath (Join-Path $root 'running.json') -Raw | ConvertFrom-Json).appSha } catch { '' }
            Get-ChildItem -LiteralPath (Join-Path $root 'apps') -Directory | Where-Object Name -NotIn $Sha, $runningApp |
                ForEach-Object { Remove-Item -LiteralPath $_.FullName -Recurse -Force -ErrorAction SilentlyContinue }
            Log "staged app $Sha in $([int]$clock.Elapsed.TotalSeconds)s ($(($phases.GetEnumerator() | ForEach-Object { "$($_.Key) $($_.Value)s" }) -join ', '))"
            return
        }

        $tmp = "$slot.tmp"
        Remove-Item -LiteralPath $tmp -Recurse -Force -ErrorAction SilentlyContinue
        New-Item -ItemType Directory -Force -Path "$tmp/apps/server" | Out-Null
        Copy-Item -Recurse 'apps/server/dist' "$tmp/apps/server/dist"
    } finally { Pop-Location }
    # serverHash lets the app tell a web-only change from a server change: equal hashes mean it can reload without a restart.
    $serverHash = (Get-ChildItem -LiteralPath "$tmp/apps/server/dist" -File -Recurse -ErrorAction SilentlyContinue |
        Where-Object { $_.FullName -notmatch '[\\/]client[\\/]' } | Sort-Object FullName | ForEach-Object { (Get-FileHash -LiteralPath $_.FullName).Hash } | Out-String)
    $serverHash = [BitConverter]::ToString([Security.Cryptography.SHA256]::Create().ComputeHash([Text.Encoding]::UTF8.GetBytes($serverHash))).Replace('-', '')
    @{ sha = $Sha; builtAt = [DateTime]::UtcNow.ToString('o'); appVersion = $AppVersion; healthy = $true; serverHash = $serverHash; shellSha = $shellSha; changes = $contents } |
        ConvertTo-Json -Depth 6 | Set-Content -LiteralPath "$tmp/slot.json" -Encoding utf8
    New-Item -ItemType Directory -Force -Path (Split-Path $slot) | Out-Null
    Remove-Item -LiteralPath $slot -Recurse -Force -ErrorAction SilentlyContinue
    Move-Item -LiteralPath $tmp -Destination $slot

    Publish-Slot

    # The app writes running.json at start: never delete the slot its server runs from.
    $runningSha = try { (Get-Content -LiteralPath (Join-Path $root 'running.json') -Raw | ConvertFrom-Json).sha } catch { '' }
    $keep = @(Get-ChildItem -LiteralPath (Join-Path $root 'slots') -Directory | Where-Object Name -NotLike '*.tmp' |
        Sort-Object LastWriteTime -Descending | Select-Object -Skip $KeepSlots | Where-Object Name -ne $Sha | Where-Object Name -ne $runningSha)
    $keep | ForEach-Object { Remove-Item -LiteralPath $_.FullName -Recurse -Force }
    Log "staged $Sha in $([int]$clock.Elapsed.TotalSeconds)s ($(($phases.GetEnumerator() | ForEach-Object { "$($_.Key) $($_.Value)s" }) -join ', ')), removed $($keep.Count) old slot(s)"
} catch {
    Log "stage failed for ${Sha}: $_"
    Write-LocalStatus $root 'failed' "$_"
    exit 1
} finally {
    Stop-Process -Id $dog.Id -Force -ErrorAction SilentlyContinue
    Remove-Item -LiteralPath $lock -Force -ErrorAction SilentlyContinue
}
