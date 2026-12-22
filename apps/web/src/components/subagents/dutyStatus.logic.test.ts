import type { DutiesStatusResult } from "@t3tools/contracts";
import { describe, expect, it } from "vite-plus/test";

import { dutyStatusLine } from "./dutyStatus.logic";

const duty = {
  agentId: "builder",
  stage: "todo",
  autonomy: "stop-at-review",
  engine: "a/b",
  onDuty: true,
  dailyNewCardCap: 1,
} as const;
const base: DutiesStatusResult = {
  enabled: true,
  reason: null,
  paused: false,
  blocked: 0,
  runs: [],
  idle: [],
  duties: [duty],
  brakes: { quotaReserve: null, dailyDollarCap: null, awayHours: null },
  parallelCap: null,
};
const idle = (reason: string): DutiesStatusResult => ({
  ...base,
  idle: [{ agentId: "builder", reason }],
});

describe("dutyStatusLine", () => {
  it("shows nothing for an agent off duty or with no Duty", () => {
    expect(dutyStatusLine(base, "other")).toBeNull();
    expect(dutyStatusLine({ ...base, duties: [{ ...duty, onDuty: false }] }, "builder")).toBeNull();
  });

  it("says why the agent is idle, one line per reason", () => {
    expect(dutyStatusLine({ ...idle("no-cards"), paused: true }, "builder")).toMatch(/^Paused/);
    expect(dutyStatusLine(idle("quota-reserve"), "builder")).toMatch(/quota reserve/);
    expect(dutyStatusLine(idle("dollar-cap"), "builder")).toMatch(/dollar cap/);
    expect(dutyStatusLine(idle("away-hours"), "builder")).toMatch(/run hours/);
    expect(dutyStatusLine(idle("no-cards"), "builder")).toMatch(/no cards/);
  });

  it("says running first, and waits when the runner has not checked yet", () => {
    const run = { taskId: "t1", threadId: "x", agentId: "builder", startedAt: "", steps: [] };
    expect(dutyStatusLine({ ...base, runs: [run] }, "builder")).toBe("Running t1");
    expect(dutyStatusLine(base, "builder")).toMatch(/^Starting/);
  });
});
