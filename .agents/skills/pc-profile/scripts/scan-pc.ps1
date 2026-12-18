<#
.SYNOPSIS
  Read-only scan of this PC for the PC profile page. Prints Markdown. Changes nothing.
  Skips serial numbers, product keys, MAC addresses and IP addresses on purpose.
#>
$ErrorActionPreference = 'SilentlyContinue'
$os   = Get-CimInstance Win32_OperatingSystem
$cs   = Get-CimInstance Win32_ComputerSystem
$cpu  = Get-CimInstance Win32_Processor | Select-Object -First 1
$ram  = Get-CimInstance Win32_PhysicalMemory
$gpu  = Get-CimInstance Win32_VideoController
$disk = Get-PhysicalDisk
$bat  = Get-CimInstance Win32_Battery
$type = if ($bat) { 'laptop' } else { 'desktop' }
$net  = Get-NetAdapter -Physical | Where-Object Status -eq 'Up'

"## $($env:COMPUTERNAME) ($type)"
""
"- OS: $($os.Caption) build $($os.BuildNumber)"
"- CPU: $($cpu.Name.Trim()), $($cpu.NumberOfCores) cores"
"- RAM: $([math]::Round($cs.TotalPhysicalMemory/1GB)) GB, $(@($ram).Count) modules, $((@($ram.Speed) | Sort-Object -Unique) -join '/') MHz"
# AdapterRAM is a 32-bit field and stops at 4 GB, so ask the NVIDIA tool when it exists.
$nv = (& nvidia-smi --query-gpu=name,memory.total --format=csv,noheader 2>$null) -join ';'
foreach ($g in ($gpu | Where-Object { $_.Name -notmatch 'Virtual|Remote|Basic' })) {
    $vram = if ($nv -match [regex]::Escape($g.Name) + ', (\d+) MiB') { "$([math]::Round([int]$Matches[1]/1024)) GB VRAM" } else { 'VRAM: check dxdiag' }
    "- GPU: $($g.Name), $vram, mode $($g.CurrentHorizontalResolution)x$($g.CurrentVerticalResolution) at $($g.CurrentRefreshRate) Hz"
}
foreach ($d in $disk) { "- Storage: $($d.FriendlyName), $([math]::Round($d.Size/1GB)) GB, $($d.MediaType)" }
"- Network: $((@($net | ForEach-Object { if ($_.PhysicalMediaType -match '802.3') { 'Ethernet' } else { 'Wi-Fi' } }) | Sort-Object -Unique) -join ' and ')"
