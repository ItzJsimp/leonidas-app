$ErrorActionPreference = 'Stop'

# A nested AIOS under a path with a space, with stub helpers: the slow ones must not hold the hook.
$Root = Join-Path ([IO.Path]::GetTempPath()) ('leonidas session start test ' + [Guid]::NewGuid().ToString('N'))
$repo = Join-Path $Root 'projects/app'
$scripts = Join-Path $repo 'scripts'
$log = Join-Path $repo '.git/leonidas-session-start.log'
$runs = Join-Path $Root 'runs.txt'

function Assert-True { param([bool]$Condition, [string]$Label) if (-not $Condition) { throw "FAIL [$Label]" } }
function Wait-Until { param([scriptblock]$Condition, [string]$Label)
  $deadline = (Get-Date).AddSeconds(60)
  while (-not (& $Condition)) { if ((Get-Date) -gt $deadline) { throw "FAIL [timeout: $Label]" }; Start-Sleep -Milliseconds 200 }
}

try {
  New-Item -ItemType Directory -Path $scripts, (Join-Path $Root 'tasks') -Force | Out-Null
  $null = & git init -q --template= $repo
  Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'Session-Start.ps1') -Destination $scripts
  Set-Content (Join-Path $scripts 'Sync-LeonidasSource.ps1') '"synced"'
  Set-Content (Join-Path $scripts 'Build-AgentAdapters.ps1') 'param([switch]$Check) "adapters ok"'
  Set-Content (Join-Path $scripts 'Write-BranchStatus.ps1') "Set-Content -LiteralPath '$Root/branch.txt' 'ok'"
  Set-Content (Join-Path $scripts 'Sync-ProjectTaskViews.ps1') "param(`$RepoPath, `$Project) Add-Content -LiteralPath '$runs' 'run'; while (-not (Test-Path -LiteralPath '$Root/release')) { Start-Sleep -Milliseconds 100 }"
  Set-Content (Join-Path $scripts 'Install-NextAction.ps1') "throw 'install broke'"
  $hook = Join-Path $scripts 'Session-Start.ps1'

  # The slow step waits for the release file, so a hook that returns did not wait for it.
  $first = & pwsh -NoProfile -File $hook | Out-String
  Assert-True ($first -match 'synced' -and $first -match 'adapters ok') 'inline steps report'
  Assert-True ($first -notmatch '\[WARN\]') 'first run has no warning'
  Wait-Until { Test-Path -LiteralPath $runs } 'background run starts from a path with a space'
  Wait-Until { Test-Path -LiteralPath "$Root/branch.txt" } 'branch status starts from a path with a space'

  # A second background run while the first holds the log leaves at once.
  & pwsh -NoProfile -File $hook -Background
  Assert-True (@(Get-Content -LiteralPath $runs).Count -eq 1) 'one background run at a time'

  Set-Content -LiteralPath "$Root/release" ''
  Wait-Until { (Get-Item -LiteralPath $log).Length -gt 0 } 'background run writes its log'
  $json = & pwsh -NoProfile -File $hook -Json | ConvertFrom-Json
  Assert-True ($json.hookSpecificOutput.additionalContext -match '\[WARN\] next action: install broke') 'next session shows the warning'
  Wait-Until { @(Get-Content -LiteralPath $runs).Count -eq 2 } 'the next session starts a new run'
  Write-Host 'PASS Session-Start'
} finally {
  Start-Sleep -Seconds 2
  Remove-Item -LiteralPath $Root -Recurse -Force -ErrorAction SilentlyContinue
}
