<#
.SYNOPSIS
  Opens the installed Leonidas app with the UI from this checkout, so an edit shows after Ctrl+R.

.DESCRIPTION
  Builds apps/web in watch mode (vp build --watch) and starts the installed app with
  LEONIDAS_WEB_DIST pointing at the build. Your real data and settings stay. Only the UI comes from
  this checkout. Edit a file, wait a few seconds for the rebuild, then press Ctrl+R in the app.
  Quit the app first: a second launch only focuses the open window. -Stop ends the watcher.
  The installed app must be a release that has this override (the setting lands with this script).
#>
[CmdletBinding()]
param(
    [string]$Exe = (Join-Path $env:LOCALAPPDATA 'Programs\t3code\Leonidas Code.exe'),
    [switch]$Stop
)

$ErrorActionPreference = 'Stop'
$repoRoot = Split-Path -Parent $PSScriptRoot
$web = Join-Path $repoRoot 'apps/web'
$dist = Join-Path $web 'dist'
$pidFile = Join-Path $repoRoot '.t3/live-build.pid'

function Get-WatcherPid {
    if (-not (Test-Path -LiteralPath $pidFile)) { return $null }
    $value = (Get-Content -LiteralPath $pidFile -Raw).Trim()
    if ($value -notmatch '^\d+$') { return $null }
    if (Get-Process -Id $value -ErrorAction SilentlyContinue) { return [int]$value }
    return $null
}

if ($Stop) {
    $watcher = Get-WatcherPid
    if ($watcher) { & taskkill /T /F /PID $watcher *> $null; 'Live build stopped.' } else { 'No live build is running.' }
    Remove-Item -LiteralPath $pidFile -Force -ErrorAction SilentlyContinue
    return
}

if (-not (Test-Path -LiteralPath $Exe)) { throw "The installed app was not found at $Exe. Pass -Exe <path>." }
if (Get-Process -Name ([IO.Path]::GetFileNameWithoutExtension($Exe)) -ErrorAction SilentlyContinue) {
    throw 'Leonidas is open. Quit it first, then run this again.'
}

if (-not (Get-WatcherPid)) {
    New-Item -ItemType Directory -Force -Path (Split-Path $pidFile) | Out-Null
    $build = Start-Process -FilePath 'vp' -ArgumentList 'build', '--watch' -WorkingDirectory $web -WindowStyle Hidden -PassThru
    Set-Content -LiteralPath $pidFile -Value $build.Id
}

Write-Host 'Building the UI. The first build takes about a minute.'
$deadline = (Get-Date).AddMinutes(5)
while (-not (Test-Path -LiteralPath (Join-Path $dist 'index.html'))) {
    if ((Get-Date) -gt $deadline) { throw 'The first build did not finish in 5 minutes.' }
    Start-Sleep -Seconds 2
}

$env:LEONIDAS_WEB_DIST = $dist
Start-Process -FilePath $Exe
Write-Host "Leonidas is open with the UI from $dist. Edit, wait for the rebuild, press Ctrl+R."
Write-Host 'Run with -Stop when you are done.'
