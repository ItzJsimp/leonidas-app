<#
.SYNOPSIS
  Read or steer the release batch: status, pause, resume or ship now.
.DESCRIPTION
  release-batch.yml starts a team release at about 8 AM and 8 PM Arizona time (see docs/operations).
  -Pause and -Resume set the repo variable RELEASE_PAUSED. -ShipNow starts the team release at once.
  -Status prints the pause flag, the newest release and the commits waiting for the next batch.
#>
[CmdletBinding()]
param(
    [ValidateSet('Status', 'Pause', 'Resume', 'ShipNow')][string]$Action = 'Status',
    [string]$Repo = 'ItzJsimp/leonidas-app'
)
$ErrorActionPreference = 'Stop'
switch ($Action) {
    'Pause' { & gh variable set RELEASE_PAUSED --body true -R $Repo; Write-Output 'paused: no release starts until Resume.' }
    'Resume' { & gh variable set RELEASE_PAUSED --body false -R $Repo; Write-Output 'resumed: the next release goes out at 8 AM or 8 PM Arizona time.' }
    'ShipNow' { & gh workflow run team-release.yml -R $Repo; Write-Output 'started: team release (skips the schedule and any pause).' }
    'Status' {
        $paused = (& gh variable get RELEASE_PAUSED -R $Repo 2>$null)
        $last = (& gh release list -R $Repo --exclude-drafts --limit 1 --json tagName,publishedAt | ConvertFrom-Json)[0]
        $waiting = (& gh api "repos/$Repo/compare/$($last.tagName)...main" --jq '.ahead_by')
        Write-Output "paused: $([bool]($paused -eq 'true'))"
        Write-Output "last release: $($last.tagName) at $($last.publishedAt)"
        Write-Output "commits waiting: $waiting"
    }
}
