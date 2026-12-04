import { describe, expect, it } from "vite-plus/test";

import { summarizeFrames } from "./scrollPerfRecorder";

describe("summarizeFrames", () => {
  it("counts stutters and ranks the worst long tasks", () => {
    const gaps = [16, 17, 16, 40, 16, 120, 16, 16, 16, 16];
    const tasks = [
      { durationMs: 60, atMs: 10 },
      { durationMs: 200, atMs: 500 },
    ];
    const report = summarizeFrames(gaps, tasks, 1000);
    expect(report.frames).toBe(10);
    expect(report.maxMs).toBe(120);
    expect(report.framesOver33Ms).toBe(2);
    expect(report.framesOver100Ms).toBe(1);
    expect(report.longTaskTotalMs).toBe(260);
    expect(report.worstLongTasks[0]?.durationMs).toBe(200);
  });

  it("returns zeros for an empty recording", () => {
    expect(summarizeFrames([], [], 0).p95Ms).toBe(0);
  });
});
