# Chat tab speed: 2026-12-18

Scope: chat switch, sidebar clicks, scrolling and idle cost in the Leonidas Chat tab. Result: 7 fixes landed on `main`, 2 ideas reverted, 2 follow-up task cards filed.

## Method

- Data: a copy of the owner's real `statev2.sqlite` (1,984 chats). The copy stayed local and is not in the repo.
- Bench: [client-bench.mjs](./client-bench.mjs) boots this checkout's server on the copy and drives the built web app in Chrome. It runs headed by default: headless Chrome rasters in software, and its timings did not match the real app.
- A/B: [ab.sh](./ab.sh) alternates two web builds (`--dist`) against one server, 3 runs each. [summarize.py](./summarize.py) prints medians.
- Tracing tools: `--profile` with [profmap.mjs](./profmap.mjs), `--trace` with [tracemap.mjs](./tracemap.mjs), [switchtl.mjs](./switchtl.mjs) and [traceagg.py](./traceagg.py), `--selector-stats` with [selstats.py](./selstats.py), `--invalidation` with [invagg.py](./invagg.py), `--react-renders` with [seqmap.mjs](./seqmap.mjs) and [srcmap.mjs](./srcmap.mjs), `--alloc` with [allocmap.mjs](./allocmap.mjs), `--probe-net`, `--idle`.
- The machine was shared with other agent sessions. Same-build wall times varied up to 40%, so a change was kept only when every run beat the baseline, or when a deterministic count (bytes, requests, renders) moved.

## Before and after (final A/B, 3 runs each, medians)

| Metric                                                                     | Before           | After  |
| -------------------------------------------------------------------------- | ---------------- | ------ |
| Chat switch, median of 6 chat sizes                                        | 223 ms           | 121 ms |
| Longest task per switch, p90                                               | 252 ms           | 137 ms |
| Sidebar click to first painted frame, p50                                  | 196 ms           | 7 ms   |
| Sidebar click to first painted frame, p95                                  | 273 ms           | 19 ms  |
| Sidebar click to chat content shown, p50                                   | 174 ms           | 104 ms |
| Long-task time in the 2 s after a switch, p95                              | 317 ms           | 125 ms |
| Worst long task while jump-scrolling a long chat, p95                      | 164 ms           | 0 ms   |
| WebSocket data per 12 switches (network probe, fix 1 build vs fix 7 build) | 24.8 MB          | 1.1 MB |
| Freezes in an idle open chat, 25 s (fix 3 build vs fix 5 build)            | 2 (78 to 101 ms) | 0      |

## Root causes and fixes

| #   | Cause                                                                                                                                                            | Fix                                                                                                                  | Commit  |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- | ------- |
| 1   | Two Help button rules used `body:has(...)`. Chrome then marked the whole body dirty on every DOM change, so each forced layout restyled 2,000 to 4,000 elements. | An `<html>` attribute set by ThreadDetailsCard. A test now rejects `:has()` on html, body or `:root` in stylesheets. | b135835 |
| 4   | Each provider update (about 400 KB) was hashed with 64-bit BigInt math per character, and the client hashed only to test for undefined.                          | Same FNV-1a 64 with 16-bit limbs (8.7 to 0.6 ms per 318 KB, identical output); the client skips the hash.            | 45e3bb6 |
| 3   | The model picker refreshed its provider on every switch between providers. Each refresh pushed about 500 KB back.                                                | At most one check per provider per 30 s.                                                                             | 97761d7 |
| 5   | Every open chat polled the whole task board (6.7 MB) every 10 s to find its own card.                                                                            | `taskBoard.workspace` takes `threadId` and returns only that chat's cards. Older servers ignore it.                  | 97761d7 |
| 6   | A switch is about 100 ms of rendering in one task, so nothing changed on screen until it was done.                                                               | The picked row paints as active in the next frame, then the chat renders.                                            | 755b280 |
| -   | `toLocaleDateString` with options built a formatter per call for each older sidebar row.                                                                         | Cached formatters.                                                                                                   | 755b280 |
| 7   | The details panel forced a context breakdown re-read (up to 175 KB) on every mount.                                                                              | Re-read only when the chat's usage changed; 60 s freshness.                                                          | 6c95992 |

## Attempts ledger

Kept and reverted ideas, with numbers: [ledger.md](./ledger.md).

## Open work

- Task card `cut-the-second-full-chat-render-on-switch`: a switch still renders about 1,400 components, then about 1,800 in a second commit when LegendList mounts the rows.
- Task card `check-provider-status-debounce-for-stale-metadata`: the server records the last sent metadata hash before its debounce; a dropped update may leave stale skills on clients.
- Not done: Effect Schema decode of RPC payloads is the largest allocator (about 12 MB per 24 switches). The DraftHeroDots canvas draws at 30 fps by design and costs under 1 ms of script per second.

## Known gap

One of 11 final-build runs recorded no navigation for its 16 sidebar clicks, with no render work at all. 10 later runs, with screenshots and dialog checks armed, did not repeat it. A first-use overlay that caught the clicks is the likely cause. The bench now records open dialogs and a screenshot when a click does not navigate.
