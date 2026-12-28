/**
 * The Game Mode scripts the server ships. `gameMode.ts` writes them to the per-user Game Mode
 * folder, so no user needs an AIOS. Keep them ASCII and Windows PowerShell 5.1 compatible:
 * 5.1 reads a file without a BOM as ANSI, and it is the only PowerShell on a new PC.
 * No backticks and no dollar-brace pairs: these are String.raw templates.
 */

/** The watcher: finds a running game, holds background work back, tunes the game, restores all. */
export const WATCHER_SCRIPT = String.raw`<#
.SYNOPSIS
  Keeps Leonidas, agents and dev builds out of a running game's way, then restores them.
.DESCRIPTION
  Shipped by the Leonidas server. Started by Set-GameMode.ps1. One instance (mutex).
  Levels (state\level.txt):
    soft    agents (node, git, shells, claude, codex) run at BelowNormal on every logical CPU with
            normal I/O. A core limit made them 18 to 25 percent slower and gave no clear FPS gain
            (PresentMon, 2026-12-27). Background noise runs at Idle with EcoQoS outside the game reserve.
            Package installs that run over 15 s are suspended until the game ends: their mass file writes stutter
            the game at any CPU or I/O priority (PresentMon A/B: 1% low 39 FPS vs 147 paused).
    strict  noise as above, agents and git suspended, AIOS-* and Leonidas-* tasks disabled.
  Game reserve: the fastest physical cores, preferred cores first. The size comes from the
  game's measured CPU use (cores used + 1, at least 2, at most fast cores - 1), checked every 15 s.
  Game tuning: AboveNormal priority, high QoS, and High performance when Balanced is active.
  Anti-cheat may deny the game settings: they are skipped. Every setting is restored on exit.
  User level only: no admin, no service, no registry writes.
.PARAMETER SelfTest Check the core split on fixed layouts and throttle and restore dummy processes.
#>
[CmdletBinding()]
param([switch]$SelfTest, [int]$PollSeconds = 2)

$ErrorActionPreference = 'SilentlyContinue'

$Games = @('cod','r5apex_dx12','r5apex','RustClient','ArkAscended','ShooterGame','cs2','VALORANT-Win64-Shipping','FortniteClient-Win64-Shipping','DeltaForceClient-Win64-Shipping','Schedule I','eldenring','GTA5','RainbowSix','RainbowSix_Vulkan','ROB RUN')
# A program under these folders is a game. Roblox is left out on purpose: its player starts in the tray at login.
$GameFolderRx = '\\steamapps\\common\\|\\Epic Games\\(?!Launcher\\)[^\\]+\\.*\\Binaries\\|\\XboxGames\\|\\GOG Galaxy\\Games\\|\\EA Games\\|\\Ubisoft Game Launcher\\games\\'
# Tools that live in game folders but are not a game (Wallpaper Engine is a Steam app that runs all day).
$NotGameRx = '^(wallpaper|ui32|vrserver|vrmonitor|vrcompositor|vrdashboard|vrstartup|steamvr|unitycrashhandler|crashreport|crashpad|ue4prereq|vc_redist|dxsetup|easyanticheat|beservice|battleye|installer|setup|unins|redist|cefsub|webhelper|launcher|start_protected_game)'
# Background noise: full throttle. ActivityWatch is left out: at very low I/O its server stalled.
$Noise = @('syncthing','AdobeGCClient','wallpaper64','ollama','ollama app','t3-resource-monitor','codebase-memory-mcp')
# Agent work. The Leonidas app itself is never a target: at very low I/O its server froze.
$Work = @('node','python','pythonw','pwsh','powershell','cmd','bash','git','rtk','pnpm','codex','codex-code-mode-host','esbuild','tsx','tsc','tsgo','vp','vite','rg','find','claude')
# A package install: pnpm, npm, yarn, bun or vp with install, i, ci or add.
$InstallRx = '(?i)(?<![\w-])(pnpm|npm|yarn|bun|vp)(\.cjs|\.js|-cli\.js|\.cmd|\.exe)?"?\s+(install|i|ci|add)(\s|"|$)'
$InstallGraceSeconds = 15
$TaskPatterns = @('AIOS-*','Leonidas-*')
$TaskKeep = @('AIOS-GameMode','Leonidas-GameGuard-LocalModels')
$ForceOnHours = 4
$Balanced = '381b4222-f694-41f0-9685-ff5bb260df2e'
$HighPerformance = '8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c'
$StateDir  = Join-Path $PSScriptRoot 'state'
$StateFile = Join-Path $StateDir 'applied.json'
$TasksFile = Join-Path $StateDir 'tasks.json'
$GameFile  = Join-Path $StateDir 'game.json'
$PowerFile = Join-Path $StateDir 'power.txt'
$ModeFile  = Join-Path $StateDir 'mode.txt'
$LevelFile = Join-Path $StateDir 'level.txt'
$StatusFile = Join-Path $StateDir 'status.json'

Add-Type -Namespace LGM -Name Native -MemberDefinition @'
[DllImport("ntdll.dll")] public static extern int NtSetInformationProcess(IntPtr h, int cls, ref int v, int len);
[DllImport("ntdll.dll")] public static extern int NtSuspendProcess(IntPtr h);
[DllImport("ntdll.dll")] public static extern int NtResumeProcess(IntPtr h);
[DllImport("ntdll.dll")] static extern int NtQueryInformationProcess(IntPtr h, int cls, IntPtr buf, int len, out int ret);
[DllImport("kernel32.dll")] public static extern bool SetProcessInformation(IntPtr h, int cls, ref int v, int len);
[StructLayout(LayoutKind.Sequential)] public struct PTS { public uint Version; public uint ControlMask; public uint StateMask; }
[DllImport("kernel32.dll", EntryPoint="SetProcessInformation")] public static extern bool SetPTS(IntPtr h, int cls, ref PTS v, int len);
[DllImport("kernel32.dll")] static extern IntPtr OpenProcess(int access, bool inherit, int pid);
[DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr h);
[DllImport("kernel32.dll")] static extern bool GetSystemCpuSetInformation(IntPtr info, int len, out int ret, IntPtr proc, int flags);
[DllImport("shell32.dll")] public static extern int SHQueryUserNotificationState(out int state);
[DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
[DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);

// Command line without WMI: a WMI query hung the old watcher for minutes.
public static string CommandLine(int pid) {
  IntPtr h = OpenProcess(0x1000, false, pid);
  if (h == IntPtr.Zero) return null;
  try {
    int len;
    NtQueryInformationProcess(h, 60, IntPtr.Zero, 0, out len);
    if (len <= 0) return null;
    IntPtr buf = Marshal.AllocHGlobal(len);
    try {
      if (NtQueryInformationProcess(h, 60, buf, len, out len) != 0) return null;
      int n = (ushort)Marshal.ReadInt16(buf);
      return Marshal.PtrToStringUni(Marshal.ReadIntPtr(buf, IntPtr.Size), n / 2);
    } finally { Marshal.FreeHGlobal(buf); }
  } finally { CloseHandle(h); }
}

// One row per logical CPU in group 0: index, core, efficiency class, scheduling class.
public static int[][] CpuSets() {
  int len;
  GetSystemCpuSetInformation(IntPtr.Zero, 0, out len, IntPtr.Zero, 0);
  var rows = new System.Collections.Generic.List<int[]>();
  if (len <= 0) return rows.ToArray();
  IntPtr buf = Marshal.AllocHGlobal(len);
  try {
    if (!GetSystemCpuSetInformation(buf, len, out len, IntPtr.Zero, 0)) return rows.ToArray();
    for (int o = 0; o < len; ) {
      int size = Marshal.ReadInt32(buf, o);
      if (size <= 0) break;
      if (Marshal.ReadInt16(buf, o + 12) == 0)
        rows.Add(new int[] { Marshal.ReadByte(buf, o + 14), Marshal.ReadByte(buf, o + 15), Marshal.ReadByte(buf, o + 18), Marshal.ReadByte(buf, o + 20) });
      o += size;
    }
  } finally { Marshal.FreeHGlobal(buf); }
  return rows.ToArray();
}
'@

# ---- CPU layout and the core split ----

# Pure: $Cpus rows are @(index, core, efficiency, scheduling). $Use is the game's CPU use in cores, or $null.
# shortcut: only processor group 0 (64 logical CPUs) is used, split groups when a 64+ thread CPU needs it.
function Get-CoreSplit($Cpus, $Use) {
  $all = [int64]0; foreach ($c in $Cpus) { $all = $all -bor ([int64]1 -shl $c[0]) }
  $topEff = ($Cpus | ForEach-Object { $_[2] } | Measure-Object -Maximum).Maximum
  $fast = @($Cpus | Where-Object { $_[2] -eq $topEff })
  $cores = @($fast | Group-Object { $_[1] } | Sort-Object @{ e = { ($_.Group | ForEach-Object { $_[3] } | Measure-Object -Maximum).Maximum }; Descending = $true }, @{ e = { [int]$_.Name } })
  if ($cores.Count -le 2) { return [pscustomobject]@{ All = $all; Game = [int64]0; Agent = $all; GameThreads = 0; AgentThreads = $Cpus.Count } }
  $want = if ($null -eq $Use) { [math]::Floor($cores.Count / 2) } else { [math]::Ceiling($Use) + 1 }
  $r = [math]::Max(2, [math]::Min($cores.Count - 1, $want))
  $game = [int64]0; $n = 0
  foreach ($g in $cores[0..($r - 1)]) { foreach ($c in $g.Group) { $game = $game -bor ([int64]1 -shl $c[0]); $n++ } }
  [pscustomobject]@{ All = $all; Game = $game; Agent = $all -band (-bnot $game); GameThreads = $n; AgentThreads = $Cpus.Count - $n }
}

function Get-Gpu {
  # Read only. Virtual, remote and basic adapters are not the GPU a game uses.
  $best = $null; $bestMem = -1
  foreach ($k in Get-ChildItem 'HKLM:\SYSTEM\CurrentControlSet\Control\Class\{4d36e968-e325-11ce-bfc1-08002be10318}') {
    $v = Get-ItemProperty -LiteralPath $k.PSPath
    if (-not $v.DriverDesc -or $v.DriverDesc -match 'Virtual|Basic|Remote|Parsec|Mirror|Indirect|IddCx|Meta') { continue }
    $mem = [int64]0
    if ($v.'HardwareInformation.qwMemorySize') { $mem = [int64]$v.'HardwareInformation.qwMemorySize' }
    elseif ($v.'HardwareInformation.MemorySize' -is [byte[]]) { $mem = [int64][BitConverter]::ToUInt32($v.'HardwareInformation.MemorySize', 0) }
    elseif ($v.'HardwareInformation.MemorySize') { $mem = [int64]$v.'HardwareInformation.MemorySize' }
    if ($mem -gt $bestMem) { $best = $v.DriverDesc; $bestMem = $mem }
  }
  $best
}

# ---- Game detection ----

# shortcut: PID reuse between two polls is ignored, the next game start clears it.
$script:SeenPid = @{}; $script:Cand = @{}; $script:GamePids = @{}
function Get-DetectedGame {
  $live = @{}; foreach ($p in [System.Diagnostics.Process]::GetProcesses()) { $live[$p.Id] = $p }
  foreach ($k in @($script:SeenPid.Keys)) { if (-not $live.ContainsKey($k)) { $script:SeenPid.Remove($k); $script:Cand.Remove($k); $script:GamePids.Remove($k) } }
  foreach ($id in $live.Keys) {
    if ($script:SeenPid.ContainsKey($id)) { continue }
    $p = $live[$id]; $script:SeenPid[$id] = 1
    if ($Games -contains $p.ProcessName) { $script:GamePids[$id] = @{ Id = $id; Name = $p.ProcessName; Why = 'name' }; continue }
    if ($p.ProcessName -match $NotGameRx) { continue }
    $path = try { $p.MainModule.FileName } catch { $null }
    if ($path -and $path -match $GameFolderRx) { $script:Cand[$id] = $p.ProcessName }
  }
  foreach ($id in @($script:Cand.Keys)) {
    $live[$id].Refresh()
    if ($live[$id].MainWindowHandle -ne [IntPtr]::Zero) { $script:GamePids[$id] = @{ Id = $id; Name = $script:Cand[$id]; Why = 'game folder' }; $script:Cand.Remove($id) }
  }
  # A known name wins over a game-folder hit (a launcher or anti-cheat stub can sit in the folder).
  if ($script:GamePids.Count -gt 0) { return [pscustomobject]($script:GamePids.Values | Sort-Object { $_.Why -ne 'name' } | Select-Object -First 1) }
  $s = 0
  if ([LGM.Native]::SHQueryUserNotificationState([ref]$s) -eq 0 -and $s -eq 3) {
    $fg = [uint32]0; [void][LGM.Native]::GetWindowThreadProcessId([LGM.Native]::GetForegroundWindow(), [ref]$fg)
    $n = if ($fg -and $live.ContainsKey([int]$fg)) { $live[[int]$fg].ProcessName } else { 'full screen app' }
    return [pscustomobject]@{ Id = [int]$fg; Name = $n; Why = 'fullscreen' }
  }
  $null
}

# ---- Throttle and restore ----

function Set-Io($h, [int]$io, [int]$mem, [bool]$eco) {
  [void][LGM.Native]::NtSetInformationProcess($h, 33, [ref]$io, 4)   # I/O priority: 0 very low, 1 low, 2 normal
  [void][LGM.Native]::SetProcessInformation($h, 0, [ref]$mem, 4)     # memory priority: 1 very low .. 5 normal
  Set-Qos $h ([int]$eco)
}

# QoS: 1 = EcoQoS, 0 = high QoS, -1 = system managed.
function Set-Qos($h, [int]$state) {
  $t = New-Object LGM.Native+PTS; $t.Version = 1
  if ($state -ge 0) { $t.ControlMask = 1; $t.StateMask = [uint32]$state }
  [void][LGM.Native]::SetPTS($h, 4, [ref]$t, 12)
}

function Set-Throttle($p, [string]$profile, [int64]$mask) {
  $h = $p.Handle
  if ($profile -eq 'soft') { $p.PriorityClass = 'BelowNormal'; Set-Io $h 2 5 $false; return }
  if ($mask) { $p.ProcessorAffinity = [IntPtr]$mask }
  $p.PriorityClass = 'Idle'; Set-Io $h 0 1 $true
  if ($profile -eq 'strict') { [void][LGM.Native]::NtSuspendProcess($h) }
}

function Undo-Throttle($p, $orig) {
  if ($orig.Suspended) { [void][LGM.Native]::NtResumeProcess($p.Handle) }
  $p.PriorityClass = $orig.Priority
  $p.ProcessorAffinity = [IntPtr][int64]$orig.Affinity
  Set-Io $p.Handle 2 5 $false
  Set-Qos $p.Handle -1
}

function Get-Applied { if (Test-Path -LiteralPath $StateFile) { $h = @{}; foreach ($e in @(Get-Content -LiteralPath $StateFile -Raw | ConvertFrom-Json)) { $h["$($e.Id)|$($e.Start)"] = $e }; $h } else { @{} } }
function Save-Applied($h) { New-Item $StateDir -ItemType Directory -Force | Out-Null; ConvertTo-Json @($h.Values) -Depth 3 | Set-Content -LiteralPath $StateFile -Encoding UTF8 }

$script:Skip = @{}
$script:Ours = @{}   # masks this watcher set: a child that inherited one restores to Normal on all CPUs
function Invoke-Apply($applied, [string]$level, $split) {
  $n = 0
  $ids = @{}; foreach ($i in (Get-Process).Id) { $ids[$i] = 1 }
  foreach ($k in @($applied.Keys)) { if (-not $ids.ContainsKey([int]$applied[$k].Id)) { $applied.Remove($k); $n++ } }
  $new = @(Get-Process -Name ($Noise + $Work) | Where-Object { $k = "$($_.Id)|$($_.StartTime.Ticks)"; -not ($applied.ContainsKey($k) -or $script:Skip.ContainsKey($k)) })
  if ($new.Count -eq 0) { if ($n -gt 0) { Save-Applied $applied }; return $n }
  foreach ($p in $new) {
    $key = "$($p.Id)|$($p.StartTime.Ticks)"
    $cmd = "$([LGM.Native]::CommandLine($p.Id))"
    if ($p.Id -eq $PID -or $cmd -match 'GameMode') { $script:Skip[$key] = 1; continue }
    # A small install (a reused worktree) ends in seconds: leave it alone. Not recorded, so the next poll checks it again.
    $isInstall = $cmd -match $InstallRx
    if ($isInstall -and ((Get-Date) - $p.StartTime).TotalSeconds -lt $InstallGraceSeconds) { continue }
    $profile = if ($Noise -contains $p.ProcessName) { 'noise' } elseif ($level -eq 'strict' -or $isInstall) { 'strict' } else { 'soft' }
    $aff = [int64]$p.ProcessorAffinity; $pri = "$($p.PriorityClass)"
    if ($script:Ours.ContainsKey($aff)) { $aff = $split.All; $pri = 'Normal' }
    # A child of a soft agent inherits BelowNormal: it must not keep that after the game.
    if ($profile -eq 'soft' -and $pri -eq 'BelowNormal') { $pri = 'Normal' }
    $orig = [pscustomobject]@{ Id = $p.Id; Start = $p.StartTime.Ticks; Name = $p.ProcessName; Priority = $pri; Affinity = $aff; Suspended = ($profile -eq 'strict'); Soft = ($profile -eq 'soft') }
    $applied[$key] = $orig; Save-Applied $applied   # save before suspend, so a crash can still resume it
    Set-Throttle $p $profile $split.Agent
    $n++
  }
  $n
}

function Set-AgentMask($applied, [int64]$mask) {
  foreach ($e in @($applied.Values)) { if ($e.Soft) { continue }; $p = Get-Process -Id $e.Id; if ($p -and $p.StartTime.Ticks -eq [int64]$e.Start) { $p.ProcessorAffinity = [IntPtr]$mask } }
}

function Invoke-Restore($applied) {
  foreach ($e in @($applied.Values)) {
    $p = Get-Process -Id $e.Id
    if ($p -and $p.StartTime.Ticks -eq [int64]$e.Start) { Undo-Throttle $p $e }
  }
  Remove-Item -LiteralPath $StateFile -Force
  Enable-Tasks
  Restore-Game
}

# One item per task. Windows PowerShell 5.1 passes a JSON array down the pipe as one object.
function Read-TaskList {
  if (-not (Test-Path -LiteralPath $TasksFile)) { return @() }
  @(Get-Content -LiteralPath $TasksFile -Raw | ConvertFrom-Json | ForEach-Object { $_ })
}

function Disable-Tasks {
  $done = @(Read-TaskList)
  foreach ($t in Get-ScheduledTask -TaskName $TaskPatterns) {
    if ($t.State -eq 'Disabled' -or $TaskKeep -contains $t.TaskName) { continue }
    if (Disable-ScheduledTask -TaskPath $t.TaskPath -TaskName $t.TaskName) {
      $done += [pscustomobject]@{ Path = $t.TaskPath; Name = $t.TaskName }
      ConvertTo-Json @($done) | Set-Content -LiteralPath $TasksFile -Encoding UTF8
    }
  }
}

# A task still disabled stays in the list for the next pass: a deleted list leaves it off for good.
function Enable-Tasks {
  if (-not (Test-Path -LiteralPath $TasksFile)) { return }
  $left = @(foreach ($t in Read-TaskList) {
    [void](Enable-ScheduledTask -TaskPath $t.Path -TaskName $t.Name)
    if ((Get-ScheduledTask -TaskPath $t.Path -TaskName $t.Name).State -eq 'Disabled') { $t }
  })
  if ($left.Count) { ConvertTo-Json @($left) | Set-Content -LiteralPath $TasksFile -Encoding UTF8 } else { Remove-Item -LiteralPath $TasksFile -Force }
}

# ---- Game tuning ----

function Get-PowerScheme { if ("$(powercfg /getactivescheme)" -match '([0-9a-f]{8}-[0-9a-f-]{27})') { $Matches[1] } }

function Set-Game($game) {
  New-Item $StateDir -ItemType Directory -Force | Out-Null
  if ((Get-PowerScheme) -eq $Balanced -and -not (Test-Path -LiteralPath $PowerFile)) {
    Set-Content -LiteralPath $PowerFile $Balanced   # saved first, so a crash still restores it
    powercfg /setactive $HighPerformance | Out-Null
    if ((Get-PowerScheme) -ne $HighPerformance) { Remove-Item -LiteralPath $PowerFile -Force }   # hidden plan on some laptops
  }
  $p = Get-Process -Id $game.Id
  if (-not $p) { return }
  $tuned = [pscustomobject]@{ Id = $p.Id; Start = $p.StartTime.Ticks; Priority = $null; Qos = $false }
  # Easy Anti-Cheat and others deny these (Access denied): each one is skipped then.
  try { if ("$($p.PriorityClass)" -eq 'Normal') { $p.PriorityClass = 'AboveNormal'; $tuned.Priority = 'Normal' } } catch { }
  try { $h = $p.Handle; if ($h) { Set-Qos $h 0; $tuned.Qos = $true } } catch { }
  ConvertTo-Json $tuned | Set-Content -LiteralPath $GameFile -Encoding UTF8
}

function Restore-Game {
  if (Test-Path -LiteralPath $GameFile) {
    $t = Get-Content -LiteralPath $GameFile -Raw | ConvertFrom-Json
    $p = Get-Process -Id $t.Id
    if ($p -and $p.StartTime.Ticks -eq [int64]$t.Start) {
      try { if ($t.Priority) { $p.PriorityClass = $t.Priority } } catch { }
      try { if ($t.Qos) { Set-Qos $p.Handle -1 } } catch { }
    }
    Remove-Item -LiteralPath $GameFile -Force
  }
  if (Test-Path -LiteralPath $PowerFile) {
    $want = (Get-Content -LiteralPath $PowerFile -Raw).Trim()
    if ((Get-PowerScheme) -eq $HighPerformance) { powercfg /setactive $want | Out-Null }   # the user may have changed it meanwhile
    Remove-Item -LiteralPath $PowerFile -Force
  }
}

# CPU use of the game in cores since the last reading, or $null when it cannot be read.
$script:CpuAt = $null
function Measure-GameCpu($id) {
  $p = Get-Process -Id $id
  $cpu = try { $p.TotalProcessorTime.TotalSeconds } catch { $null }
  if ($null -eq $cpu -or $cpu -eq 0) { $script:CpuAt = $null; return $null }
  $now = [datetime]::UtcNow; $prev = $script:CpuAt; $script:CpuAt = @{ Id = $id; At = $now; Cpu = $cpu }
  if (-not $prev -or $prev.Id -ne $id) { return $null }
  ($cpu - $prev.Cpu) / ($now - $prev.At).TotalSeconds
}

function Test-Suspended($p) { $p.Refresh(); @($p.Threads | Where-Object { $_.WaitReason -ne 'Suspended' }).Count -eq 0 }

if ($SelfTest) {
  $ok = $true
  function Check($name, $cond) { "$name $(if ($cond) { 'PASS' } else { 'FAIL' })"; $script:ok = $script:ok -and $cond }
  $hybrid = @(foreach ($i in 0..15) { , @($i, ($i - $i % 2), 1, 0) }) + @(foreach ($i in 16..23) { , @($i, $i, 0, 0) })
  $s = Get-CoreSplit $hybrid 2.5
  Check 'split hybrid 8P+8E' ($s.Game -eq 0xFF -and $s.Agent -eq 0xFFFF00 -and $s.GameThreads -eq 8 -and $s.AgentThreads -eq 16)
  $s = Get-CoreSplit $hybrid $null
  Check 'split hybrid, no reading' ($s.Game -eq 0xFF)
  $pref = @(foreach ($i in 0..15) { , @($i, ($i - $i % 2), 1, $(if ($i -ge 4 -and $i -le 7) { 9 } else { 8 })) })
  $s = Get-CoreSplit $pref 0.5
  Check 'split prefers favored cores' ($s.Game -eq 0xF0)
  $amd = @(foreach ($i in 0..15) { , @($i, ($i - $i % 2), 0, 0) })
  $s = Get-CoreSplit $amd 0.9
  Check 'split 8 cores SMT' ($s.Game -eq 0xF -and $s.Agent -eq 0xFFF0)
  $quad = @(foreach ($i in 0..3) { , @($i, $i, 0, 0) })
  $s = Get-CoreSplit $quad 5
  Check 'split 4 cores keeps 1 for agents' ($s.Game -eq 0x7 -and $s.Agent -eq 0x8)
  $s = Get-CoreSplit @(@(0, 0, 0, 0), @(1, 1, 0, 0)) 1
  Check 'split 2 cores changes nothing' ($s.Game -eq 0 -and $s.Agent -eq 0x3)
  $real = Get-CoreSplit ([LGM.Native]::CpuSets()) $null
  Check "split this PC (game $($real.GameThreads), agents $($real.AgentThreads), gpu $(Get-Gpu))" ($real.AgentThreads -gt 0 -and ($real.Game -band $real.Agent) -eq 0)
  Check 'command line read' ("$([LGM.Native]::CommandLine($PID))" -match 'SelfTest')
  $mask = if ($real.Game) { $real.Agent } else { $real.All }
  foreach ($profile in 'soft', 'noise', 'strict') {
    $d = Start-Process ping -ArgumentList '-n 60 127.0.0.1' -WindowStyle Hidden -PassThru
    Start-Sleep -Milliseconds 300
    $o = [pscustomobject]@{ Id = $d.Id; Start = $d.StartTime.Ticks; Priority = "$($d.PriorityClass)"; Affinity = [int64]$d.ProcessorAffinity; Suspended = ($profile -eq 'strict') }
    Set-Throttle $d $profile $mask; $d.Refresh()
    $want = if ($profile -eq 'soft') { 'BelowNormal' } else { 'Idle' }
    $wantMask = if ($profile -eq 'soft') { $o.Affinity } else { $mask }
    $r = ("$($d.PriorityClass)" -eq $want) -and ([int64]$d.ProcessorAffinity -eq $wantMask) -and ((Test-Suspended $d) -eq ($profile -eq 'strict'))
    Undo-Throttle $d $o; $d.Refresh()
    $r = $r -and ("$($d.PriorityClass)" -eq $o.Priority) -and ([int64]$d.ProcessorAffinity -eq $o.Affinity) -and -not (Test-Suspended $d)
    Stop-Process -Id $d.Id -Force
    Check "throttle $profile" $r
  }
  # Task restore with fake task cmdlets: no real task changes.
  $realTasksFile = $TasksFile; $TasksFile = Join-Path $env:TEMP "lgm-selftest-tasks-$PID.json"
  function Get-ScheduledTask($TaskPath, $TaskName) { if ($TaskName -eq 'Stuck') { [pscustomobject]@{ State = 'Disabled' } } }
  function Enable-ScheduledTask { }
  ConvertTo-Json @([pscustomobject]@{ Path = '\'; Name = 'Gone' }, [pscustomobject]@{ Path = '\'; Name = 'Stuck' }) | Set-Content -LiteralPath $TasksFile -Encoding UTF8
  Check 'task list reads one item per task' (@(Read-TaskList).Count -eq 2)
  Enable-Tasks
  Check 'restore keeps a task still disabled' ((@(Read-TaskList | ForEach-Object { $_.Name }) -join ',') -eq 'Stuck')
  ConvertTo-Json @([pscustomobject]@{ Path = '\'; Name = 'Gone' }) | Set-Content -LiteralPath $TasksFile -Encoding UTF8
  Enable-Tasks
  Check 'restore deletes the list when all are back' (-not (Test-Path -LiteralPath $TasksFile))
  Remove-Item -LiteralPath $TasksFile, function:Get-ScheduledTask, function:Enable-ScheduledTask -Force; $TasksFile = $realTasksFile
  foreach ($c in '"C:/x/pnpm/bin/pnpm.cjs" install --frozen-lockfile', '"D:/x/vite-plus/bin/vp" i --frozen-lockfile', 'npm ci', '"C:/x/npm-cli.js" install', 'bun add zod') { Check "install match: $c" ($c -match $InstallRx) }
  foreach ($c in 'git add .', 'pnpm run build', 'vp test run a.ts', 'node src/bin.ts', 'vp i18n', 'pnpm-lock install') { Check "install no match: $c" (-not ($c -match $InstallRx)) }
  if ($ok) { 'SELFTEST PASS' } else { 'SELFTEST FAIL' }
  exit ([int](-not $ok))
}

# ---- Watcher loop ----

$mutex = New-Object System.Threading.Mutex($false, 'Global\LeonidasGameMode')
if (-not $mutex.WaitOne(0)) { 'already running'; exit 0 }
$stamp = (Get-Item -LiteralPath $PSCommandPath).LastWriteTimeUtc
$cpus = [LGM.Native]::CpuSets()
$gpu = Get-Gpu
$applied = Get-Applied
# Leftover state from a crash may be at the wrong level: restore it all, then the loop applies again.
if ($applied.Count -gt 0 -or (Test-Path -LiteralPath $TasksFile) -or (Test-Path -LiteralPath $GameFile) -or (Test-Path -LiteralPath $PowerFile)) { Invoke-Restore $applied; $applied = @{} }
$active = $null; $split = $null; $gameId = $null; $nextMeasure = [datetime]::MinValue
$lastStatus = ''; $lastWrite = [datetime]::MinValue; $lastMode = 'auto'; $lastLevel = 'soft'
while ($true) {
  # The server wrote a new script: restore everything and exit. Set-GameMode starts the new one.
  if ((Get-Item -LiteralPath $PSCommandPath).LastWriteTimeUtc -ne $stamp) { Invoke-Restore $applied; Remove-Item -LiteralPath $StatusFile -Force; exit 0 }
  # A read during a control write is empty: keep the last value for one poll.
  $mode = if (Test-Path -LiteralPath $ModeFile) { "$(Get-Content -LiteralPath $ModeFile -Raw)".Trim() } else { 'auto' }
  if (-not $mode) { $mode = $lastMode }; $lastMode = $mode
  if ($mode -eq 'on' -and ((Get-Date) - (Get-Item -LiteralPath $ModeFile).LastWriteTime).TotalHours -ge $ForceOnHours) {
    Remove-Item -LiteralPath $ModeFile -Force; $mode = 'auto'
  }
  $game = Get-DetectedGame
  $inGame = switch ($mode) { 'on' { $true } 'off' { $false } default { [bool]$game } }
  $lv = if (Test-Path -LiteralPath $LevelFile) { "$(Get-Content -LiteralPath $LevelFile -Raw)".Trim() } else { 'soft' }
  $level = if ($lv -eq 'strict') { 'strict' } elseif ($lv) { 'soft' } else { $lastLevel }; $lastLevel = $level
  if ($inGame) {
    if ($active -and $active -ne $level) { Invoke-Restore $applied; $applied = @{}; $active = $null; $gameId = $null }
    if ((Get-Date) -ge $nextMeasure -or -not $split) {
      $use = if ($game -and $game.Id) { Measure-GameCpu $game.Id } else { $null }
      $next = Get-CoreSplit $cpus $use
      if ($split -and $next.Agent -ne $split.Agent) { Set-AgentMask $applied $next.Agent }
      $split = $next; if ($split.Game) { $script:Ours[$split.Agent] = 1 }
      $nextMeasure = (Get-Date).AddSeconds($(if ($use) { 15 } else { 3 }))
    }
    [void](Invoke-Apply $applied $level $split)
    if (-not $active) { if ($level -eq 'strict') { Disable-Tasks }; $active = $level }
    if ($game -and $game.Id -and $game.Id -ne $gameId) { Restore-Game; Set-Game $game; $gameId = $game.Id }
  } elseif ($active -or $applied.Count -gt 0 -or (Test-Path -LiteralPath $TasksFile) -or (Test-Path -LiteralPath $GameFile)) {
    Invoke-Restore $applied; $applied = @{}; $active = $null; $split = $null; $gameId = $null; $script:CpuAt = $null
  }
  # Heartbeat every 15 s, and at once when something changes.
  $st = [ordered]@{ mode = $mode; active = $inGame; game = $game.Name; why = $game.Why
    forcedUntil = $(if ($mode -eq 'on') { (Get-Item -LiteralPath $ModeFile).LastWriteTime.AddHours($ForceOnHours).ToString('o') } else { $null })
    gameThreads = $(if ($inGame -and $split -and $level -eq 'strict') { $split.GameThreads } else { $null })
    agentThreads = $(if ($inGame -and $split -and $level -eq 'strict') { $split.AgentThreads } else { $null })
    gpu = $gpu }
  $key = $st | ConvertTo-Json -Compress
  if ($key -ne $lastStatus -or ((Get-Date) - $lastWrite).TotalSeconds -ge 15) {
    $st.at = (Get-Date).ToString('o'); ($st | ConvertTo-Json -Compress) | Set-Content -LiteralPath $StatusFile -Encoding UTF8
    $lastStatus = $key; $lastWrite = Get-Date
  }
  Start-Sleep -Seconds $PollSeconds
}
`;

/** The control: the target of the Leonidas buttons. Prints one JSON line last. */
export const CONTROL_SCRIPT = String.raw`<#
.SYNOPSIS
  Control for Game Mode, shipped by the Leonidas server.
.DESCRIPTION
  On, Off, Auto  force Game Mode on, off, or back to game detection (the default).
  Soft, Strict   level for game time: agents slower, or agents paused.
  Start          start the watcher when it does not run.
  VddOff, VddOn  turn the virtual display off or on (admin tasks AIOS-VDD-Off and AIOS-VDD-On).
  Status         print one line of JSON. Status never starts anything.
#>
param([Parameter(Mandatory)][ValidateSet('On', 'Off', 'Auto', 'Soft', 'Strict', 'Start', 'VddOff', 'VddOn', 'Status')][string]$Action)

$ErrorActionPreference = 'Stop'
$state = Join-Path $PSScriptRoot 'state'
$modeFile = Join-Path $state 'mode.txt'
$levelFile = Join-Path $state 'level.txt'
New-Item -ItemType Directory -Force -Path $state | Out-Null

function Get-Mode { if (Test-Path -LiteralPath $modeFile) { (Get-Content -LiteralPath $modeFile -Raw).Trim() } else { 'auto' } }
function Test-Watcher { $m = $null; if ([System.Threading.Mutex]::TryOpenExisting('Global\LeonidasGameMode', [ref]$m)) { $m.Dispose(); $true } else { $false } }
# 'none': this PC has no virtual display set up for Game Mode, so the app hides the button.
function Get-Vdd {
  if (-not (Get-ScheduledTask -TaskName 'AIOS-VDD-Off' -ErrorAction SilentlyContinue)) { return 'none' }
  $d = Get-PnpDevice -InstanceId 'ROOT\DISPLAY\0000' -ErrorAction SilentlyContinue
  if (-not $d) { 'none' } elseif ($d.Status -eq 'OK') { 'on' } else { 'off' }
}
function Wait-Vdd($want) { for ($i = 0; $i -lt 20 -and (Get-Vdd) -ne $want; $i++) { Start-Sleep -Milliseconds 500 } }
function Start-Watcher {
  if (Test-Watcher) { return }
  # Win32_Process.Create: the watcher is not a child of the server, so a server restart keeps it.
  $cmd = '"' + (Get-Process -Id $PID).Path + '" -NoProfile -NonInteractive -ExecutionPolicy Bypass -WindowStyle Hidden -File "' + (Join-Path $PSScriptRoot 'Invoke-GameMode.ps1') + '"'
  $si = New-CimInstance -ClassName Win32_ProcessStartup -ClientOnly -Property @{ ShowWindow = [uint16]0 }
  [void](Invoke-CimMethod -ClassName Win32_Process -MethodName Create -Arguments @{ CommandLine = $cmd; ProcessStartupInformation = $si })
  for ($i = 0; $i -lt 20 -and -not (Test-Watcher); $i++) { Start-Sleep -Milliseconds 250 }
}

switch ($Action) {
  'On'     { Set-Content -LiteralPath $modeFile 'on' }
  'Off'    { Set-Content -LiteralPath $modeFile 'off' }
  'Auto'   { Remove-Item -LiteralPath $modeFile -Force -ErrorAction SilentlyContinue }
  'Soft'   { Remove-Item -LiteralPath $levelFile -Force -ErrorAction SilentlyContinue }
  'Strict' { Set-Content -LiteralPath $levelFile 'strict' }
  'VddOff' { Start-ScheduledTask AIOS-VDD-Off; Wait-Vdd 'off' }
  'VddOn'  { Start-ScheduledTask AIOS-VDD-On; Wait-Vdd 'on' }
}
if ($Action -in 'On', 'Off', 'Auto', 'Soft', 'Strict', 'Start') { Start-Watcher }

$applied = Join-Path $state 'applied.json'
# The watcher rewrites these files often: a read during a write gets nothing, not an error.
$count = try { @(Get-Content -LiteralPath $applied -Raw -ErrorAction Stop | ConvertFrom-Json).Count } catch { 0 }
# What the watcher sees now. A heartbeat older than 45 s means it is stuck or stopped.
$seen = $null
$statusFile = Join-Path $state 'status.json'
try { $j = Get-Content -LiteralPath $statusFile -Raw -ErrorAction Stop | ConvertFrom-Json; if (((Get-Date) - [datetime]$j.at).TotalSeconds -lt 45) { $seen = $j } } catch { }
[pscustomobject]@{
  mode = Get-Mode; level = $(if (Test-Path -LiteralPath $levelFile) { 'strict' } else { 'soft' }); watcher = Test-Watcher
  throttled = $count; virtualDisplay = Get-Vdd
  active = [bool]($seen -and $seen.active); game = $seen.game; why = $seen.why; forcedUntil = $seen.forcedUntil
  gameThreads = $seen.gameThreads; agentThreads = $seen.agentThreads; gpu = $seen.gpu
} | ConvertTo-Json -Compress
`;
