import { describe, expect, it } from "vite-plus/test";

import { applyConfigure, brakeProblem } from "./configure.ts";
import { EMPTY_STATE } from "./dutyLoop.ts";
import { autoWindows, busyShare, engineConditions } from "./liveConditions.ts";

const duty = {
  agentId: "builder",
  stage: "todo",
  autonomy: "stop-at-review" as const,
  engine: "ollama/qwen",
  onDuty: false,
  dailyNewCardCap: 3,
};
const brakes = { quotaReserve: 0.2, dailyDollarCap: 5, awayHours: null };

describe("applyConfigure", () => {
  it("replaces the agent's Duty, clamps the cap to 1..8 and keeps brakes", () => {
    const first = applyConfigure(EMPTY_STATE, { duty, brakes, parallelCap: 20 });
    expect(first.userCap).toBe(8);
    const next = applyConfigure(first, {
      duty: { ...duty, onDuty: true },
      brakes,
      parallelCap: null,
    });
    expect(next.duties).toEqual([{ ...duty, onDuty: true }]);
    expect(next.userCap).toBeUndefined();
    expect(next.brakes).toEqual(brakes);
  });

  it("refuses bad brakes", () => {
    expect(brakeProblem(brakes)).toBeNull();
    expect(brakeProblem({ ...brakes, quotaReserve: 1.5 })).toContain("quota reserve");
    expect(brakeProblem({ ...brakes, dailyDollarCap: -1 })).toContain("dollar cap");
    expect(brakeProblem({ ...brakes, awayHours: { from: 1, to: 24 } })).toContain("Away hours");
  });
});

const plan = (id: string, used: number, resetsAt?: string) =>
  ({
    instanceId: id,
    driver: "claude",
    enabled: true,
    installed: true,
    models: [{ slug: "m", isDefault: true }],
    usageLimits: {
      windows: [{ label: "5h", usedPercent: used, ...(resetsAt ? { resetsAt } : {}) }],
    },
  }) as never;
const local = {
  instanceId: "ollama",
  driver: "ollama",
  enabled: true,
  installed: true,
  models: [{ slug: "q" }],
} as never;
const keyed = {
  instanceId: "or",
  driver: "openrouter",
  enabled: true,
  installed: true,
  models: [{ slug: "x" }],
} as never;
const now = Date.parse("2026-12-21T12:00:00Z");

describe("live brake data", () => {
  it("reads quota left from the engine's own account, and unknown engines as empty", () => {
    const providers = [plan("claude", 80, "2026-12-21T15:00:00Z"), local, keyed];
    const read = (engine: string | null) =>
      engineConditions({ providers, engine, nowMs: now, dollarsToday: 2, cpuBusy: false });
    expect(read("claude/m").quotaLeft).toBeCloseTo(0.2);
    expect(read("claude/m").paidEngine).toBe(false);
    expect(read("ollama/q")).toMatchObject({ quotaLeft: 1, paidEngine: false });
    expect(read("or/x")).toMatchObject({ quotaLeft: 1, paidEngine: true, dollarsToday: 2 });
    expect(read(null).quotaLeft).toBe(0);
  });

  it("lets auto choose plans and local models, never a keyed engine", () => {
    const windows = autoWindows([plan("claude", 50, "2026-12-21T15:00:00Z"), local, keyed], now);
    expect(windows.map((w) => w.engine)).toEqual(["claude/m", "ollama/q"]);
    expect(windows[0]).toMatchObject({ subscription: true, unused: 0.5 });
  });

  it("measures the busy share between two CPU readings", () => {
    expect(busyShare([{ idle: 0, total: 0 }], [{ idle: 10, total: 100 }])).toBeCloseTo(0.9);
    expect(busyShare([], [])).toBe(0);
  });
});
