---
name: "pc-incident-forensics"
description: "Find the cause of a Windows crash, blue screen, freeze or unexpected restart from event logs and minidumps, and rank the causes with confidence. Use when a PC crashes, restarts alone or hangs."
metadata:
  job: life
  scope: structural
  category: pc
  reach: aios
  distribution: portable
license: MIT
---

# PC Incident Forensics

Read the evidence before you form an opinion. Give a confidence level with every cause.

Read the PC profile first: [`pc-profile`](../pc-profile/SKILL.md). Risk labels: [`risk-gates`](../pc-profile/references/risk-gates.md).

## Steps

1. **Fix the timeline.** Ask for the time and what was running. If the user does not know the time, find Event 41 in the System log and read its properties, not only that it exists. Check Standing issues in the profile: a new crash may share a cause with an old one.
2. **Pull the evidence (read only).** Read these around the incident time:
   - Critical and error events in the System log.
   - Application faults: Events 1000, 1001 and 1002.
   - WHEA-Logger events.
   - Minidumps in the `Minidump` folder inside the Windows folder.
   - `Get-StorageReliabilityCounter` for each disk.
   - Free space on the system drive, read live.
3. **Read the signals in this order.**

   | Evidence | Meaning | Confidence |
   | --- | --- | --- |
   | WHEA-Logger error | A real hardware fault. It names the part. | Very high |
   | Minidump naming a driver | That driver, or what it talks to | High |
   | Rising read errors or wear on a disk | A failing disk | High |
   | Event 1000 naming a module | A fault inside one app | Medium |
   | Event 41 with bugcheck 0 | Power loss, heat, or a hang with no dump | Medium, cause unknown |
   | Nothing in any log | Usually power, heat or a hard hang | Low. Set up live monitoring. |

4. **Rank at most 3 causes.** Each has the evidence line, a level (likely, possible, unlikely) and the cheapest test that would confirm or remove it. Say "certain" only for a WHEA error or a repeated dump with the same driver.
5. **Give one next test.** Pick the cheapest test that tells the top 2 causes apart.
6. **Write the report** to `pc/incidents/<YYYY-MM-DD>-<slug>.md`. Use [`references/incident-template.md`](references/incident-template.md). Status stays Open until the symptom does not return over a set period.

## Traps

- Event 41 only says Windows did not shut down cleanly. It is not a cause.
- A graphics driver in a dump is often the victim, not the cause.
- Do not start with a memory test. It takes hours. Run it when WHEA or the bugcheck points at memory.
- A nearly full system drive causes strange faults. Rule it in or out early.
- Change one thing at a time.

## Never

- Name a cause without quoting its evidence.
- Mark an incident resolved because a change was made. Mark it resolved when the symptom stops.
- Advise a reinstall, a BIOS flash or a part purchase as a first step.
- Batch changes while testing.
- Fake certainty. "Unknown, and here is how we catch it next time" is a valid answer.

## Hand off

- A routine health check: `fix-my-computer`.
- Low FPS or stutter with no crash: `game-optimization`.
- A crash only during a stream: `remote-streaming-sync`.

## Done when

- The report file exists, with real values from the logs.
- The reply names at most 3 causes, each with a confidence level, and one next test.
- The profile Standing issues list shows the incident as Open or Resolved.
