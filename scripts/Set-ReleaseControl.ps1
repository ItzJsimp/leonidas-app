<#
.SYNOPSIS
  Read or steer the release batch: status, pause, resume or ship now.
.DESCRIPTION
  release-batch.yml starts one team release a day at about 8 AM Pacific time (see docs/adr/0001).
  -Pause and -Resume set the repo variable RELEASE_PAUSED. -ShipNow asks for an early release: it starts only when
  main holds a commit with "Release-Urgent: <reason>" that passed CI, or when today's release is late.
  -Status prints the pause flag, the newest release, the commits waiting and the approved changes not on main yet.
#>
[CmdletBinding()]
param(
    [ValidateSet('Status', 'Pause', 'Resume', 'ShipNow')][string]$Action = 'Status',
    [string]$Repo = 'ItzJsimp/leonidas-app'
)
$ErrorActionPreference = 'Stop'
switch ($Action) {
    'Pause' { & gh variable set RELEASE_PAUSED --body true -R $Repo; Write-Output 'paused: no release starts until Resume.' }
    'Resume' { & gh variable set RELEASE_PAUSED --body false -R $Repo; Write-Output 'resumed: the next release goes out at 8 AM Pacific time.' }
    'ShipNow' { & gh workflow run release-batch.yml -R $Repo; Write-Output 'asked: a release starts early only for a Release-Urgent commit that passed CI.' }
    'Status' {
        $paused = (& gh variable get RELEASE_PAUSED -R $Repo 2>$null)
        $last = (& gh release list -R $Repo --exclude-drafts --limit 1 --json tagName,publishedAt | ConvertFrom-Json)[0]
        $waiting = (& gh api "repos/$Repo/compare/$($last.tagName)...main" --jq '.ahead_by')
        Write-Output "paused: $([bool]($paused -eq 'true'))"
        Write-Output "last release: $($last.tagName) at $($last.publishedAt)"
        Write-Output "commits waiting: $waiting"
        . (Join-Path $PSScriptRoot 'lib/LocalRuntime.ps1')
        $open = @(Get-LocalChanges (Get-LocalRuntimeRoot) | ForEach-Object { "$($_.id) ($($_.status))" })
        if ($open) { Write-Output "approved, not on main yet: $($open -join ', ')" }
    }
}
