# A knip run past its limit is stopped, tried once more and reported as red, never as a pass.
# Run: pwsh -NoProfile -File scripts/Test-DevTip.test.ps1
$ErrorActionPreference = 'Stop'
$ast = [Management.Automation.Language.Parser]::ParseFile("$PSScriptRoot/Test-DevTip.ps1", [ref]$null, [ref]$null)
$function = $ast.Find({ $args[0] -is [Management.Automation.Language.FunctionDefinitionAst] -and $args[0].Name -eq 'Invoke-KnipLimited' }, $true)
. ([scriptblock]::Create($function.Extent.Text))

$dir = New-Item -ItemType Directory (Join-Path $env:TEMP "devtip-test-$([Guid]::NewGuid())")
$vp = Join-Path $dir 'vp.cmd'
$KnipRunMinutes = 0.05
try {
    Set-Content -LiteralPath $vp -Value '@echo run>>"%~dp0runs.txt"', '@ping -n 30 127.0.0.1 >nul'
    $hung = Invoke-KnipLimited
    if ($hung.Code -ne 1) { throw "Two stopped runs must be red, got code $($hung.Code)." }
    if ("$($hung.Out)" -notmatch 'low disk priority') { throw "The report must name the likely cause, got: $($hung.Out)" }
    if (@(Get-Content (Join-Path $dir 'runs.txt')).Count -ne 2) { throw 'A stopped run must be tried once more.' }

    Set-Content -LiteralPath $vp -Value '@echo Unused files (1)', '@exit /b 1'
    $found = Invoke-KnipLimited
    if ($found.Code -ne 1 -or "$($found.Out)" -notmatch 'Unused files') { throw 'A real finding must keep its code and text.' }
    Set-Content -LiteralPath $vp -Value '@exit /b 0'
    if ((Invoke-KnipLimited).Code -ne 0) { throw 'A clean run must pass.' }
} finally { Remove-Item -LiteralPath $dir -Recurse -Force -ErrorAction SilentlyContinue }
'ok'
