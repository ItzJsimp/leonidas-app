---
name: "game-optimization"
description: "Tune one PC game with evidence: find its engine and config files, measure a baseline, change one setting at a time, keep proven gains. Use when one game has low FPS, stutters or needs better settings."
metadata:
  job: life
  scope: structural
  category: pc
  reach: aios
  distribution: portable
license: MIT
---

# Game Optimization

One game, one page, evidence only. A setting stays only when a measurement shows a gain.

Read the PC profile first: [`pc-profile`](../pc-profile/SKILL.md). Risk labels: [`risk-gates`](../pc-profile/references/risk-gates.md). PC-wide changes (GPU driver, power plan, HAGS, Memory Integrity) are not part of this skill. Use `fix-my-computer` for them.

## Steps

1. **Open the game page.** Use `pc/games/<game>.md`. If it does not exist, create it first with the launcher, the machine and the goal (more FPS, fewer stutters, better look). Never tune a game without a page to record on.
2. **Know the engine.** Name the engine and its usual limit before you touch a setting:
   - Unity: often CPU and garbage-collection bound. Entity count and vegetation settings matter more than GPU settings.
   - Unreal Engine: shader compile stutter, ray tracing and virtual geometry costs. Config files are `GameUserSettings.ini` and `Engine.ini` in `%LOCALAPPDATA%\<Game>\Saved\Config\Windows\`.
   - Source and similar: launch options and console variables.
   - Unknown engine: read the config folder and the launcher options first.
3. **Research the evidence.** Search for tests of this game on similar parts. A tweak enters the page only when it has a dated test with an on-screen FPS overlay, or your own measurement. Check the guide date against the game's patch history.
4. **Measure a baseline.** Use the same scenario each time (same map, same time, 60 seconds). Record with CapFrameX or PresentMon. Save the file in `pc/benchmarks/` as `<game>_<machine>_<date>_<baseline|change-N>.csv`. Compute average FPS, 1% low and 0.2% low from the frame times. Read GPU use with `nvidia-smi` during the run: 95% to 100% means GPU bound. Lower use with a busy CPU thread means CPU bound.
5. **Change one thing, then re-measure.** Before the first edit to a config file, copy it to `pc/games/<game>.bak` so you can undo. Same scenario, same length. Keep a change only for a gain of about 2% or more on average FPS, or a clear gain in the lows. Otherwise undo it.
6. **Write back.** Update the game page: settings table (setting, value, why, source), launch options, benchmark log, change log.
7. **After a patch.** Re-read the config files (patches reset them) and test again before you trust the old results.

## Output

- Engine notes: 10 bullets at most.
- Settings table: every row has a source or a measurement.
- Benchmark log: date, scenario, average FPS, 1% low, 0.2% low, limit, notes.
- Summary in chat: 10 lines at most, baseline against final, top 3 changes.

## Never

- Keep a tweak because "people say it helps".
- Change 2 things between 2 measurements.
- Trust a guide older than the last big patch.
- Put a PC-wide change in a game page.
- Rank average FPS above the 1% and 0.2% lows.

## Hand off

- Whole-PC speed: `fix-my-computer`.
- Crashes in the game: `pc-incident-forensics`.
- Mouse, keyboard or display feel: `peripherals-display-tuner`.
- Lag only while streaming: `remote-streaming-sync`.

## Done when

- The game page has a baseline and a final measurement with 1% lows.
- Every kept setting has a source or a measured gain.
- The profile Log holds one line for the game.
