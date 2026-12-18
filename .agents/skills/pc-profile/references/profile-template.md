# PC profile page layout

Write the page as `pc/pc-profile.md`. Fill every field from the scan or the user. Write `unknown` when neither knows.

```markdown
# PC profile

Scanned: <YYYY-MM-DD>. This page holds stable facts only. Live values are read with a command.

## <Machine name> (desktop or laptop)

- Use: <gaming | work | both>. Main apps or games: <list>.
- OS: <edition> build <number>.
- CPU: <model>, <cores> cores.
- RAM: <total> GB, <module count> modules.
- GPU: <model>, <VRAM> GB.
- Storage: <model, size, SSD or HDD>, one line each.
- Display: <model or size>, native <resolution>, maximum <refresh> Hz.
- Network: <Ethernet or Wi-Fi>.
- Peripherals: <keyboard, mouse, headset, microphone, controller>.
- Goal: <what the user wants most>.

## Standing issues

- <issue>, <date first seen>, <status>

## Log

| Date | Skill | Change | Result |
| --- | --- | --- | --- |
```

Live values and the command that reads each one:

| Value | Command |
| --- | --- |
| GPU driver version | `nvidia-smi --query-gpu=driver_version --format=csv` or `Get-CimInstance Win32_VideoController` |
| Free disk space | `Get-PSDrive -PSProvider FileSystem` |
| Boot time | `Get-WinEvent -FilterHashtable @{LogName='Microsoft-Windows-Diagnostics-Performance/Operational';Id=100} -MaxEvents 1` |
| Monitor refresh rate | `Get-CimInstance Win32_VideoController` (CurrentRefreshRate) |
