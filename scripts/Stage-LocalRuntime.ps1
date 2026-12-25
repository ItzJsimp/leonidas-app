<#
.SYNOPSIS
  Build a commit of main into a staged slot the installed Windows app can run (opt-in).
.DESCRIPTION
  Does nothing unless <stateDir>/local-runtime/enabled exists.
  Gate: refuses when the commits since the installed version touch the desktop shell, native
  services or dependencies. Those need a full release.
  Build: vp run build in apps/server (web build, server bundle, client copy), the same as a release.
  Smoke: the staged bin.mjs runs under the installed app's Electron on a throwaway home.
  Slot: local-runtime/slots/<sha>, then the `current` junction flips, then ready.json is written.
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
$root = Join-Path $StateDir 'local-runtime'
if (-not (Test-Path -LiteralPath (Join-Path $root 'enabled'))) { exit 0 }

$repo = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
# A scheduled task starts in System32: every bare git call below needs the repo as cwd.
Set-Location -LiteralPath $repo
$log = Join-Path $root 'stage.log'
function Log($m) {
    $line = "$([DateTime]::UtcNow.ToString('o')) $m"
    Write-Output $line
    if (-not $DryRun) { Add-Content -LiteralPath $log -Value $line }
}
# Paths that need a full release: the app shell, native code, and dependencies (Electron too).
$fullReleasePaths = @('apps/desktop/', 'services/', 'native/', 'pnpm-lock.yaml')

function Get-Gate([string]$Version, [string]$Head) {
    $tag = "v$Version"
    git rev-parse -q --verify "refs/tags/$tag" 2>&1 | Out-Null
    if ($LASTEXITCODE) { return "no tag $tag for the installed version" }
    $files = @(git diff --name-only "$tag..$Head")
    if ($LASTEXITCODE) { return "git diff $tag..$Head failed" }
    $hit = @($files | Where-Object { $f = $_; $fullReleasePaths | Where-Object { $f.StartsWith($_) } })
    if ($hit) { return "$($hit.Count) changed file(s) need a full release, first: $($hit[0])" }
    return $null
}

if (-not $AppVersion) {
    $AppVersion = (Get-Item -LiteralPath (Join-Path $InstallDir 'Leonidas Code.exe')).VersionInfo.ProductVersion
    $AppVersion = ($AppVersion -split '\.' | Select-Object -First 3) -join '.'
}
if (-not $Sha) { $Sha = (git rev-parse origin/main).Trim() }
$Sha = (git rev-parse $Sha).Trim()

$reason = Get-Gate $AppVersion $Sha
if ($reason) { Log "needs a full release: $reason"; exit 0 }

$resources = Join-Path $InstallDir 'resources'
$exe = Join-Path $InstallDir 'Leonidas Code.exe'
$slot = Join-Path $root "slots/$Sha"
if ($DryRun) {
    Log "plan: build $Sha (app $AppVersion) in $root/build, smoke under $exe, slot $slot, flip current, write ready.json"
    exit 0
}
if (Test-Path -LiteralPath (Join-Path $slot 'slot.json')) { Log "slot $Sha already staged"; exit 0 }

# One build checkout, so one stage at a time. A lock older than 15 minutes is from a stage the watchdog killed.
$lock = Join-Path $root 'stage.lock'
if ((Test-Path -LiteralPath $lock) -and ((Get-Date) - (Get-Item -LiteralPath $lock).LastWriteTime).TotalMinutes -lt 15) {
    # shortcut: a landing during a stage is skipped, the next landing stages the newer main.
    Log "skip $Sha`: another stage is running"; exit 0
}
Set-Content -LiteralPath $lock -Value $Sha
# Watchdog: a hung build must not hold the lock. It ends this stage and its children after 15 minutes.
$dog = Start-Process pwsh -WindowStyle Hidden -PassThru -ArgumentList '-NoProfile', '-Command', "Start-Sleep 900; taskkill /PID $PID /T /F"
$clock = [Diagnostics.Stopwatch]::StartNew()
$vp = Join-Path $repo 'node_modules/.bin/vp.cmd'
if (-not (Test-Path $vp)) { $vp = 'vp' }
try {
    # One reusable checkout, so a stage after the first only installs the difference.
    $build = Join-Path $root 'build'
    if (-not (Test-Path -LiteralPath $build)) { git -C $repo worktree add --detach $build $Sha 2>&1 | Out-Null }
    else { git -C $build checkout -q --detach $Sha }
    if ($LASTEXITCODE) { throw 'checkout failed' }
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
        # Same channel and defines as a release: the repo build config reads these from the environment.
        Push-Location 'apps/server'
        try { & $vp run build 2>&1 | Out-Null; if ($LASTEXITCODE) { throw 'build failed' } } finally { Pop-Location }
        if (-not (Test-Path 'apps/server/dist/client/index.html')) { throw 'build left no dist/client/index.html' }
        # The server build leaves the development icons in dist/client. A release replaces them, so do the same.
        & node scripts/apply-web-brand-assets.ts production apps/server/dist/client 2>&1 | Out-Null
        if ($LASTEXITCODE) { throw 'brand icons failed' }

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

        $tmp = "$slot.tmp"
        Remove-Item -LiteralPath $tmp -Recurse -Force -ErrorAction SilentlyContinue
        New-Item -ItemType Directory -Force -Path "$tmp/apps/server" | Out-Null
        Copy-Item -Recurse 'apps/server/dist' "$tmp/apps/server/dist"
    } finally { Pop-Location }
    # serverHash lets the app tell a web-only change from a server change: equal hashes mean it can reload without a restart.
    $serverHash = (Get-ChildItem -LiteralPath "$tmp/apps/server/dist" -File -Recurse -ErrorAction SilentlyContinue |
        Where-Object { $_.FullName -notmatch '[\\/]client[\\/]' } | Sort-Object FullName | ForEach-Object { (Get-FileHash -LiteralPath $_.FullName).Hash } | Out-String)
    $serverHash = [BitConverter]::ToString([Security.Cryptography.SHA256]::Create().ComputeHash([Text.Encoding]::UTF8.GetBytes($serverHash))).Replace('-', '')
    @{ sha = $Sha; builtAt = [DateTime]::UtcNow.ToString('o'); appVersion = $AppVersion; healthy = $true; serverHash = $serverHash } |
        ConvertTo-Json | Set-Content -LiteralPath "$tmp/slot.json" -Encoding utf8
    New-Item -ItemType Directory -Force -Path (Split-Path $slot) | Out-Null
    Move-Item -LiteralPath $tmp -Destination $slot

    # Flip: Windows cannot rename over a directory, so delete then move. The gap is milliseconds, and
    # the app reads current only at backend start.
    $next = Join-Path $root "current.$PID"
    New-Item -ItemType Junction -Path $next -Target $slot | Out-Null
    $current = Join-Path $root 'current'
    if (Test-Path -LiteralPath $current) { [IO.Directory]::Delete($current) }
    [IO.Directory]::Move($next, $current)
    @{ sha = $Sha; at = [DateTime]::UtcNow.ToString('o') } | ConvertTo-Json | Set-Content -LiteralPath (Join-Path $root 'ready.json') -Encoding utf8

    # The app writes running.json at start: never delete the slot its server runs from.
    $runningSha = try { (Get-Content -LiteralPath (Join-Path $root 'running.json') -Raw | ConvertFrom-Json).sha } catch { '' }
    $keep = @(Get-ChildItem -LiteralPath (Join-Path $root 'slots') -Directory | Where-Object Name -NotLike '*.tmp' |
        Sort-Object LastWriteTime -Descending | Select-Object -Skip $KeepSlots | Where-Object Name -ne $Sha | Where-Object Name -ne $runningSha)
    $keep | ForEach-Object { Remove-Item -LiteralPath $_.FullName -Recurse -Force }
    Log "staged $Sha in $([int]$clock.Elapsed.TotalSeconds)s, removed $($keep.Count) old slot(s)"
} catch {
    Log "stage failed for ${Sha}: $_"
    exit 1
} finally {
    Stop-Process -Id $dog.Id -Force -ErrorAction SilentlyContinue
    Remove-Item -LiteralPath $lock -Force -ErrorAction SilentlyContinue
}
