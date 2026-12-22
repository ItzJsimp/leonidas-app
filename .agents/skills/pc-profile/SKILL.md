---
name: "pc-profile"
description: "Scan the user's PC once, then keep one PC knowledge page that all PC skills read. Use first for any PC, gaming or Windows task, when a PC is new, or when parts or settings changed."
metadata:
  job: life
  scope: structural
  category: pc
  reach: aios
  distribution: portable
license: MIT
---

# PC Profile

Every PC skill needs facts about this PC. This skill finds them once and writes them to one page. Other skills read the page and never ask again.

## Steps

1. **Find the page.** Look for `pc/pc-profile.md` in the workspace. If memory or the project names another path, use that. If no page exists, go to step 2.
2. **First run: scan.** Run [`scripts/scan-pc.ps1`](scripts/scan-pc.ps1). It only reads. It gives machine name, type, OS build, CPU, RAM, GPU, disks, display modes and network type. It skips serial numbers and keys.
3. **Ask for what a scan cannot know.** Ask in one message:
   - Main use: gaming, work, both.
   - Top 3 games or apps.
   - Keyboard, mouse, monitor, headset, if the scan could not name them.
   - Known problems and what the user wants most (speed, quiet, stability).
   - Other PCs the user wants in the same page.
4. **Write the page.** Use the layout in [`references/profile-template.md`](references/profile-template.md). One section per machine. Create the folders `pc/baselines/`, `pc/incidents/`, `pc/games/` and `pc/benchmarks/` only when a skill needs them.
5. **Later runs: check freshness.** Rescan when the page is over 90 days old, or when the user says a part changed. Show a short diff. Update the page.
6. **Name the machine.** When the page holds 2 or more machines, ask which one before any change.
7. **Log.** Another PC skill adds one line to the Log table after it changes something. The line holds date, skill, change and result.

## Rules

- Store stable facts only: parts, OS edition, peripherals, goals. Never store a value that changes (driver version, free space, temperature, FPS, firmware, speed). Store the command that reads it.
- Keep the page free of serial numbers, product keys, passwords, MAC addresses and public IP addresses.
- Do not send the page to a web service or a web search. Search with the model name only.
- Risk labels and change rules for all PC skills are in [`references/risk-gates.md`](references/risk-gates.md). Link to that file. Do not copy it.

## Hand off

- Slow or full PC: `fix-my-computer`.
- Crash, freeze or blue screen: `pc-incident-forensics`.
- Installed apps, startup items, updates: `windows-debloat`.
- One game: `game-optimization`.
- Keyboard, mouse, monitor, audio: `peripherals-display-tuner`.
- Game streaming or two PCs: `remote-streaming-sync`.

## Done when

- `pc/pc-profile.md` exists with one section for each machine and a scan date.
- The page holds no serial number, key or live value.
- The user saw the summary and confirmed it.
