---
name: "windows-debloat"
description: "List installed apps, startup items and services on Windows, sort each one, and remove the safe ones in small batches. Use to slim down a PC, cut startup load or clean up a new PC."
metadata:
  job: life
  scope: structural
  category: pc
  reach: aios
  distribution: portable
license: MIT
---

# Windows Debloat

Know what is installed before you remove anything. Remove few things at a time, so you can tell what caused a problem.

Read the PC profile first: [`pc-profile`](../pc-profile/SKILL.md). Risk labels: [`risk-gates`](../pc-profile/references/risk-gates.md).

## Steps

1. **Inventory (read only).** Save the files in `pc/baselines/` with the machine name and date:
   - `winget export -o <file> --include-versions --accept-source-agreements`
   - `winget list --disable-interactivity`
   - `Get-AppxPackage | Select-Object Name, PackageFullName, NonRemovable`
   - `Get-CimInstance Win32_StartupCommand`
   - `Get-Service | Where-Object StartType -eq 'Automatic'`
   Never propose a removal from memory or from an old list.
2. **Sort every entry.** Use the buckets below. Show the count of each bucket before any advice.
3. **Find the startup cost.** Take the top 5 startup items by measured impact. Read boot time from Event 100 in the Diagnostics-Performance log. Do not guess.
4. **Propose, as a table.** At most 8 removals in one pass. Columns: item, bucket, risk label, why, undo.
5. **Apply.** Wait for the user's explicit yes to the table. Make a restore point first, for every batch. Apply the batch. Restart once.
6. **Check.** Measure boot time and startup count again. Save a new `winget export`. Add a line to the PC profile Log.

## Buckets

| Bucket | Meaning | Default |
| --- | --- | --- |
| Core | Used every week, or load-bearing | Keep and update |
| Utility | Used sometimes, and useful | Keep |
| Vendor extra | A maker's helper app with a background service | Propose removal (yellow) |
| Stale | Not opened in 90 days, nothing depends on it | Propose removal (yellow) |
| Unknown | Publisher or purpose not clear | Investigate. Never remove. |
| Protected | Windows or winget needs it | Never remove |

Protected names: `Microsoft.DesktopAppInstaller` (this is winget), `Microsoft.WindowsStore`, `Microsoft.VCLibs.*`, `Microsoft.UI.Xaml.*`, `Microsoft.NET.*`, `Microsoft.SecHealthUI`, `Microsoft.WindowsTerminal`, and any graphics, audio or chipset driver package.

## Risk

- Remove an app with winget or Settings: yellow.
- Remove a provisioned app package (it affects new user accounts): red.
- Anything that installs or removes a driver or a kernel service: red.

## Monthly update routine

`winget upgrade --include-unknown` lists updates. Run `winget upgrade --all` only after the user reads the list. Pin an app that must not change: `winget pin add --id <Id>`.

## Copy a setup to a second PC

Review the saved export first and strip entries that belong to one machine. Show the list and wait for a yes. Then run `winget import --ignore-versions` on the other PC. `winget uninstall --id <Id>` reverses one app.

## Never

- Use a third-party debloat script or one-click tweaker.
- Remove an app that the user has not seen in the list with its label.
- State an install date or last-used date that is not in the inventory.
- Remove an app only because it is Unknown.

## Hand off

- Slow PC with no clear app cause: `fix-my-computer`.
- A crash after a removal: `pc-incident-forensics`.
- GPU or chipset driver work: `fix-my-computer`.

## Done when

- The inventory files are in `pc/baselines/`.
- Every removal appeared in the table first, with a label and an undo.
- Boot time and startup count are measured before and after.
