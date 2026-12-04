import { describe, expect, it } from "vite-plus/test";
import * as Option from "effect/Option";

import { createFrameBatch, type FrameScheduler } from "./frameBatch.ts";
import { isShellStateFrameBoundary, type EnvironmentShellState } from "./shell.ts";

const FRAMES = 60;
const STREAMING_THREADS = 8;
const UPDATES_PER_THREAD_PER_FRAME = 2;

function liveState(sequence: number): EnvironmentShellState {
  return {
    snapshot: Option.some({
      schemaVersion: 1,
      snapshotSequence: sequence,
      projects: [],
      threads: [],
      archivedThreads: [],
    }),
    status: "live",
    error: Option.none(),
  };
}

// One second of 60 frames. Every frame, each streaming thread sends shell updates.
// Returns how many times the UI would commit a new shell state.
function commitsPerSecond(batched: boolean): number {
  let pendingFlush: (() => void) | undefined;
  const schedule: FrameScheduler = (flush) => {
    pendingFlush = flush;
    return () => {
      pendingFlush = undefined;
    };
  };
  let commits = 0;
  const batch = createFrameBatch<EnvironmentShellState>({
    emit: () => {
      commits += 1;
    },
    isBoundary: isShellStateFrameBoundary,
    schedule,
  });
  let sequence = 0;
  for (let frame = 0; frame < FRAMES; frame += 1) {
    for (let update = 0; update < STREAMING_THREADS * UPDATES_PER_THREAD_PER_FRAME; update += 1) {
      sequence += 1;
      if (batched) batch.push(liveState(sequence));
      else commits += 1;
    }
    const flush = pendingFlush;
    pendingFlush = undefined;
    flush?.();
  }
  return commits;
}

describe("shell state batching under load", () => {
  it("commits once per frame, not once per streamed update", () => {
    const before = commitsPerSecond(false);
    const after = commitsPerSecond(true);
    // The first state shows at once, then one commit per frame.
    expect(before).toBe(FRAMES * STREAMING_THREADS * UPDATES_PER_THREAD_PER_FRAME);
    expect(after).toBeLessThanOrEqual(FRAMES + 1);
    expect(after).toBeLessThan(before / 10);
  });

  it("shows connection changes at once", () => {
    expect(
      isShellStateFrameBoundary(liveState(1), { ...liveState(2), status: "synchronizing" }),
    ).toBe(true);
    expect(isShellStateFrameBoundary(liveState(1), liveState(2))).toBe(false);
  });
});
