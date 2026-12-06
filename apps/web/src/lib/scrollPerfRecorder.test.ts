import { describe, expect, it } from "vite-plus/test";

import { summarizeFrames, summarizeSlowFrames } from "./scrollPerfRecorder";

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

  it("splits slow frame time into script, layout and render and ranks the worst", () => {
    const script = {
      durationMs: 80,
      invoker: "DOMWebSocket.onmessage",
      functionName: "ae",
      file: "a.js",
    };
    const summary = summarizeSlowFrames([
      { durationMs: 100, styleLayoutMs: 10, renderMs: 20, scripts: [script] },
      { durationMs: 300, styleLayoutMs: 5, renderMs: 50, scripts: [] },
    ]);
    expect(summary).toMatchObject({
      count: 2,
      totalMs: 400,
      scriptMs: 80,
      styleLayoutMs: 15,
      renderMs: 70,
    });
    expect(summary.worst[0]?.durationMs).toBe(300);
  });
});
