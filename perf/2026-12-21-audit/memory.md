# Renderer heap retainers: stream replay audit (2026-12-21)

Card: name-the-top-3-renderer-heap-retainers. No product code changed. No snapshots committed.

> **Correction (2026-12-23): the 140.7 MB/h below does not happen in the app.** The bench fed raw items to the
> reducer. The server removes tool output from every item before a client gets it (`projectTurnItemForWire` in
> [WireProjection.ts](../../apps/server/src/orchestration-v2/WireProjection.ts), already there when this audit ran), and an expanded
> row loads its output on demand. With `--wire` the bench applies that step. Same machine, about 74,000 events,
> 2 runs each, second half of the run scaled to 40 events/s: heap growth about 149 MB/h raw, 1.2 MB/h as clients receive it. Retainer 1 and
> its fix idea are void. Stored tool output does not explain the 110 to 400 MB/h seen in a real renderer.

## Scope: what this run is and is not

This run did NOT measure a real renderer. It measures the client state layer only: the real reducer
`applyOrchestrationV2ProjectionEvent` ([orchestrationV2Projection.ts](../../packages/client-runtime/src/state/orchestrationV2Projection.ts))
fed with synthetic `turn-item.updated` events, keeping only the newest projection, as `threads.ts` does.
Reasons a full renderer run was not possible:

- The fixture DB (`chat-speed-fixture`) and `leak.mjs`, `heapdiff.py`, `rmem.py` do not exist in this checkout.
- `packages/provider-testing/fakeCli.ts` is a unit-test helper. No server-level fake provider exists, so a
  live server cannot stream without a paid model call.

## Method

- Harness: [reducer-stream-bench.mjs](./reducer-stream-bench.mjs). Node 26, `--expose-gc`, one thread.
- Load: 40 events/s for 32 min (74,340 events, 413 turns, 2,478 items). Each item streams 30 full-copy
  updates (each copy through JSON, as from the socket) and grows its output by 1 KB per update.
- Per minute: forced GC, then `heapUsed`, RSS, external. GC pauses come from `PerformanceObserver("gc")`.
  My own forced GCs are excluded from the pause stats.
- Snapshots at 0, 16 and 32 min. Diff: [heapdiff-lite.mjs](./heapdiff-lite.mjs) (self size by class, then
  a shortest retaining path). Snapshots stay outside the repo.
- Load on the machine: a second agent ran a jank audit at the same time. Memory counts are stable. The GC
  pause numbers may be slightly high.

## Results

| Metric                                        | Value                                                     |
| --------------------------------------------- | --------------------------------------------------------- |
| JS heap growth (linear fit, after forced GC)  | 140.7 MB/h                                                |
| Expected live data (sum of final item output) | 143.0 MB/h                                                |
| Process RSS growth (linear fit)               | 217 MB/h (noisy: 161 to 301 MB, includes allocator slack) |
| GC pause p95                                  | 0.61 ms                                                   |
| GC pause max                                  | 15.5 ms                                                   |
| GC count / total pause                        | 452 / 182 ms over 32 min                                  |
| Heap at start / end                           | 41.1 MB / 113.7 MB                                        |

Finding: heap growth equals the live data I fed in (140.7 vs 143.0 MB/h). The reducer adds no hidden
retention. Old projection versions and superseded stream copies are freed. A snapshot diff (0 to 32 min)
shows +76.9 MB in strings and +0.55 MB in plain objects. Nothing else grew.

## Retainers

1. Measured, 76.9 MB retained in 32 min (about 144 MB/h at this load):
   `turnItems[i].output` strings, one per tool item, kept forever.
   Path: GC roots, stack, closure `projection`, `turnItems`, element, `output`.
   Source: [orchestrationV2Projection.ts:364-396](../../packages/client-runtime/src/state/orchestrationV2Projection.ts)
   (every item is appended to `turnItems` and never evicted) and
   [threads.ts:509](../../packages/client-runtime/src/state/threads.ts) (the `EnvironmentThreadState` holds
   the full projection for as long as the thread is open).
   Fix idea: cap stored tool output per item (show a tail, fetch the full text on demand), and cap
   `turnItems` for settled runs to a window.
2. Not measured (needs a real renderer): React and DOM for long timelines. The timeline rows for retained
   items. Source to inspect: [useIncrementalTimelineEntries.ts](../../apps/web/src/hooks/useIncrementalTimelineEntries.ts).
3. Not measured (needs a real renderer): the thread-timeline memory in
   [ChatView.logic.ts:337](../../apps/web/src/components/ChatView.logic.ts) (`MAX_REMEMBERED_THREAD_TIMELINES = 16`)
   times the per-thread size from retainer 1. The prior bench found this cache is not the main cause.

## Could not measure

- A real renderer: Chromium heap, DOM nodes, React fibers, atom registry, IndexedDB cache. The prior
  110 to 400 MB/h figure may include these. This run explains about 140 MB/h of it.
- Idle growth with a real server and many threads open at once.
- Whether real tool output per turn matches my 180 KB/turn. The rate scales with that number.

## Next proof

Run the same load against a built web app in headed Chrome (`client-bench.mjs` boots the server). It needs
a stream source: either a fake provider in the server or a replay of recorded events over the WebSocket.
