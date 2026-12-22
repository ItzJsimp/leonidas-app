# Renderer jank audit: 2026-12-21

Scope: five hot surfaces in the Leonidas web app. Streaming is not covered: it needs the card "Add a fake streaming provider for perf benches". No product code changed. Raw rows: [renderer.jsonl](./renderer.jsonl).

## Method

- Data: a slim copy of `~/.t3/userdata/statev2.sqlite` (2,165 chats), kept outside the repo. A fixture picks a 60-item chat (`p40`) and the largest chat (2,874 turn items). No snapshot or chat content is committed.
- Bench: [audit-bench.mjs](./audit-bench.mjs) starts this checkout's server on the copy and drives the built web app (`apps/web/dist` from 2026-12-21 01:11) in headed Chrome. It reuses the chat-speed method ([report](../2026-12-18-chat-speed/report.md)). It records frame gaps, long tasks (PerformanceObserver), Chrome layout and style counters, a React commit hook for render counts, `Storage.setItem` calls and event timing.
- Profiles: `--profile` writes a CPU profile. [profmap.mjs](./profmap.mjs) and [namesrc.mjs](./namesrc.mjs) map it to source lines through the source maps. One profiled run per surface.
- Frame mode: the window is throttled to 1 frame per second when Chrome treats it as hidden on this shared machine, which made 3 earlier scroll runs invalid (discarded). The bench now uses `--disable-gpu-vsync --disable-frame-rate-limit`. Frames are then uncapped, so frame p50 has no meaning and is not reported. Use frame p95, frames over 33 ms, long tasks and counts.
- Noise: the machine was shared. Rank causes by deterministic counts (renders, layouts, long-task counts), not by wall time.
- Surfaces: 3 runs each. Idle is 25 s. Tab switches come from the 60-item chat, with a 2.5 s settle.

## Baseline (median, min to max in brackets)

| Surface     | Runs | Frame p95 ms     | Frames over 33 ms | Longest task ms | Tasks over 50 ms | React renders       | Layouts       | Style recalcs | Script ms     |
| ----------- | ---- | ---------------- | ----------------- | --------------- | ---------------- | ------------------- | ------------- | ------------- | ------------- |
| scroll      | 3    | 20.5 (20.3-21)   | 1 (0-2)           | 0 (0-0)         | 0 (0-0)          | 20814 (12462-22511) | 69 (63-79)    | 134 (109-151) | 412 (282-434) |
| sidebar     | 3    | 0.3 (0.2-0.3)    | 0 (0-0)           | 0 (0-0)         | 0 (0-0)          | 0 (0-373)           | 0 (0-0)       | 0 (0-0)       | 36 (35-60)    |
| tab-tasks   | 3    | 18.4 (18.1-18.5) | 1 (1-2)           | 67 (64-191)     | 4 (2-7)          | 1956 (1956-4556)    | 7 (7-9)       | 136 (112-271) | 60 (58-224)   |
| tab-command | 3    | 18.3 (18.3-18.5) | 1 (1-1)           | 0 (0-72)        | 0 (0-2)          | 912 (906-1086)      | 3 (3-6)       | 172 (97-176)  | 42 (41-94)    |
| tab-skills  | 3    | 18.4 (18.2-18.4) | 0 (0-1)           | 0 (0-0)         | 0 (0-0)          | 601 (601-787)       | 4 (4-4)       | 171 (92-200)  | 30 (26-63)    |
| typing      | 3    | 0.4 (0.4-0.4)    | 1 (0-1)           | 0 (0-0)         | 0 (0-0)          | 9446 (9340-10948)   | 174 (174-175) | 102 (87-140)  | 530 (510-584) |
| idle        | 3    | 0.4 (0.4-0.4)    | 1 (0-2)           | 0 (0-0)         | 0 (0-0)          | 470 (14-2758)       | 0 (0-0)       | 0 (0-0)       | 480 (454-571) |

Notes: tabs show frame p95 near 18 ms because the page repaints at normal speed while a navigation is in flight. Typing: 80 keys, about 2.2 forced layouts per key. Event timing during typing: 150 to 814 events over 16 ms per run, p95 about 200 ms, max 224 ms. A first vsync-capped scroll probe (1 run) gave frame p50 55 ms and p95 65 ms, with 2 long tasks over 50 ms. Treat that as one uncontrolled sample.

## Top 5 causes (ranked by deterministic count)

1. **Jump-scroll re-renders about 520 components per jump.** 40 jumps gave 12,462 to 22,511 renders and 128 to 185 commits. The top named components are `SkillInlineText` (2,242 renders each for its two functions, `apps/web/src/components/chat/SkillInlineText.tsx:14` and `:33`), plus tooltip wrappers and `ChatComposer` children. The CPU profile shows `measureContainersInLayoutEffect` in `@legendapp/list` (`react.mjs:4937`) at 248 ms of 1,614 ms sampled (15%). Estimate: memoizing the skill text and its rows can cut renders by half. Gain is about 100 ms of script per 40 jumps.
2. **Every keystroke re-renders about 118 components.** Typing 80 characters gave 9,340 to 10,948 renders. Tooltip wrappers lead (`apps/web/src/components/ui/tooltip.tsx:64`, `:85` and `:120`, 492 to 782 renders each), so the whole composer toolbar re-renders on each key. Event duration p95 is about 200 ms. Estimate: isolate the draft text state from the toolbar to remove about 80% of the renders, and a visible input latency gain.
3. **Typing forces about 2.2 layouts per key.** 174 layouts for 80 keys (layout time 58 to 92 ms). `measureComposerMultilinePrompt` (`apps/web/src/components/chat/useComposerMultilinePrompt.ts:4`) is the top app-owned self time in the profile (44 ms), with `querySelector`, `getComputedStyle` and `clientWidth` reads. Estimate: measure only when the text length crosses a line break. Gain is about 40 ms per 80 keys.
4. **The Tasks tab mounts with 2 to 7 long tasks.** Longest 64 to 191 ms, 1,956 to 4,556 renders in one switch. Profile: `mergeTasks` (`apps/web/src/components/taskBoard/taskBoard.logic.ts:135`), `historyText` (`:377`), `buildDashboard` (`:414`), the Effect schema decode of the board payload, and `measureContainersInLayoutEffect` again (61 ms). The first mount (191 ms) is the cost. Estimate: cache the merge and move decode off the mount path, for about 100 ms on the first switch.
5. **Idle open chat renders in bursts and runs an animation loop.** Idle runs gave 14, 470 and 2,758 renders over 25 s (0 layouts). `DraftHeroDots` (`apps/web/src/components/chat/DraftHeroDots.tsx:7`, `:46`, `:57`) accounts for `requestAnimationFrame` 192 ms, `drawImage` 53 ms and `now` 44 ms in 25 s, about 1.2% of the main thread. The frame limit was off in this run, so the true cost at 30 fps is lower. Estimate: stop the loop when the dots are off screen. Gain is about 1% idle CPU. The render bursts need a trace to find their source (a single `Archive` component shows 80 renders in the worst run).

## Card-note leads

- **W3, prompt prediction refresh on focus:** not measured. The bench sends no focus event, and the idle profile shows no network call over 3 ms. `usePromptPrediction.ts:93` only listens to `visibilitychange`.
- **W7, content-visibility on timeline rows:** low value. No timeline row uses it (only pull request rows do), but the list mounts only 19 to 28 rows at 20,000 px height, so the browser has few rows to skip.
- **W8, no debounce in `composerDraftStore.ts`:** refuted. 80 keystrokes caused 4 `localStorage.setItem` calls (about 1.6 KB). `composerDraftStore.ts:140` writes through a debounced store.
- **W9, 124 rAF and 266 layout reads:** weak. Idle shows 0 layouts. Typing forces 174 layouts (cause 3). The only animation loop seen is `DraftHeroDots` (cause 5).

## Ruled out

- **Sidebar with 2,165 chats:** 58 rows mounted, 3,143 DOM nodes, 0 layouts, 0 long tasks, frame p95 0.3 ms. Only run 1 had render work (373 renders, 22 commits). The wheel scroll may not have moved the list: the bench did not confirm it.

## Not measured

- Streaming turn (needs the fake provider card).
- Chrome trace files (`--trace`) and style recalc element counts. Only recalc counts and CPU profiles are saved.
- Profiles are 1 run per surface. React names in the dist are minified, so only some map to source: `ba`, `Zd`, `Ol` and `Dl` did not map to the right component and are left out of the ranking.
- Real vsync frame time on an unshared machine.
