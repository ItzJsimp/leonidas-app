import type { DutiesStatusResult } from "@t3tools/contracts";
import { describe, expect, it } from "vite-plus/test";

import { configureInput, draftFromStatus, draftProblem, dryRunLines } from "./dutyEditor.logic";

const status: DutiesStatusResult = {
  enabled: true,
  reason: null,
  paused: false,
  blocked: 0,
  runs: [],
  idle: [],
  duties: [],
  brakes: { quotaReserve: null, dailyDollarCap: null, awayHours: null },
  parallelCap: null,
};

describe("duty draft", () => {
  it("starts off duty with no brakes", () => {
    const draft = draftFromStatus("builder", status);
    expect(draft).toMatchObject({ onDuty: false, stage: "todo", autonomy: "stop-at-review" });
    expect(draftProblem(draft)).toBeNull();
  });

  it("turns percent and hours into the saved request, and round-trips", () => {
    const draft = {
      ...draftFromStatus("builder", status),
      onDuty: true,
      quotaReservePercent: "25",
      dollarCap: "5",
      awayFrom: "22",
      awayTo: "6",
      parallelCap: "4",
    };
    const input = configureInput("builder", draft);
    expect(input.brakes).toEqual({
      quotaReserve: 0.25,
      dailyDollarCap: 5,
      awayHours: { from: 22, to: 6 },
    });
    expect(input.parallelCap).toBe(4);
    const back = draftFromStatus("builder", { ...status, duties: [input.duty], ...input });
    expect(back).toEqual(draft);
  });

  it("names the first problem", () => {
    const base = draftFromStatus("builder", status);
    expect(draftProblem({ ...base, quotaReservePercent: "120" })).toContain("0 to 100");
    expect(draftProblem({ ...base, awayFrom: "9" })).toContain("both");
    expect(draftProblem({ ...base, parallelCap: "9" })).toContain("1 to 8");
  });
});

describe("dryRunLines", () => {
  it("says so when there is nothing to replay and when no card fits", () => {
    expect(
      dryRunLines({ sampled: 0, wouldTake: 0, passRate: null, estimatedCost: 0 })[0],
    ).toContain("nothing to replay");
    expect(
      dryRunLines({ sampled: 20, wouldTake: 0, passRate: null, estimatedCost: 0 }),
    ).toHaveLength(1);
    expect(dryRunLines({ sampled: 20, wouldTake: 10, passRate: 0.8, estimatedCost: 1.5 })).toEqual([
      "It would have taken 10 of the last 20 finished cards.",
      "80% of those passed every Done when item.",
      "Estimated cost: $1.50.",
    ]);
  });
});
