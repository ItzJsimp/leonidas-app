// @effect-diagnostics globalDate:off - fixed dates make the tests repeatable.
// @effect-diagnostics nodeBuiltinImport:off - the test reads the heartbeat file back.
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import { describe, expect, it } from "vite-plus/test";

import { dryRun } from "./dryRun.ts";
import type { Duty, TickInput } from "./duty.ts";
import { isStale } from "./heartbeat.ts";
import { runnerTick } from "./runner.ts";

const duty: Duty = {
  agentId: "builder",
  stage: "todo",
  autonomy: "stop-at-review",
  engine: "sub",
  onDuty: true,
  dailyNewCardCap: 5,
};
const base = {
  slug: "a",
  stage: "todo",
  assignee: null,
  status: "open" as const,
  forceReview: false,
  attempts: 0,
};
const input = (cards: TickInput["cards"]): TickInput => ({
  duty,
  cards,
  runningNow: 0,
  brakes: { quotaReserve: null, dailyDollarCap: null, awayHours: null },
  conditions: {
    quotaLeft: 1,
    dollarsToday: 0,
    paidEngine: false,
    hour: 12,
    cpuBusy: false,
    rateLimited: false,
  },
  pausedAll: false,
});

describe("runnerTick", () => {
  const dir = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "duty-"));
  const heartbeatFile = NodePath.join(dir, "hb.txt");
  const now = () => new Date("2026-12-18T12:00:00Z");
  it("writes the heartbeat on an idle tick and starts nothing", () => {
    const started: string[][] = [];
    const out = runnerTick({
      readInput: () => input([]),
      start: (cards) => started.push([...cards]),
      now,
      heartbeatFile,
    });
    expect(out).toEqual({ kind: "idle", reason: "no-cards" });
    expect(started).toEqual([]);
    expect(isStale(NodeFS.readFileSync(heartbeatFile, "utf8"), now())).toBe(false);
  });
  it("starts the waiting card", () => {
    const started: string[][] = [];
    runnerTick({
      readInput: () => input([base]),
      start: (cards) => started.push([...cards]),
      now,
      heartbeatFile,
    });
    expect(started).toEqual([["a"]]);
  });
});

describe("dryRun (F4)", () => {
  it("replays the last 20 finished cards and reports pass rate and cost", () => {
    const finished = Array.from({ length: 25 }, (_, i) => ({
      ...base,
      slug: `c${i}`,
      stage: i % 5 === 0 ? "review" : "todo",
      passedGates: i % 2 === 0,
      cost: 1,
    }));
    const result = dryRun(duty, finished);
    expect(result.sampled).toBe(20);
    expect(result.wouldTake).toBe(16);
    expect(result.estimatedCost).toBe(16);
    expect(result.passRate).toBeGreaterThan(0);
    expect(dryRun(duty, []).passRate).toBeNull();
  });
});
