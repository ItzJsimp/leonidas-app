import { describe, expect, it } from "vite-plus/test";

import { firstOpenGate, groupSubSteps, planLine, type PlanGate } from "./livePlan.ts";

const gates = (done: number, total = 5): PlanGate[] =>
  Array.from({ length: total }, (_, index) => ({
    item: index + 1,
    text: index === 1 ? "wire the button" : `step ${index + 1}`,
    done: index < done,
  }));

describe("groupSubSteps", () => {
  it("puts a prefixed line under its gate and strips the prefix", () => {
    const groups = groupSubSteps(["Gate 3: write the test"], 5, 2);
    expect(groups.get(3)).toEqual(["write the test"]);
    expect(groups.has(2)).toBe(false);
  });
  it("puts an unprefixed line under the first open gate", () => {
    expect(groupSubSteps(["read the file"], 5, 2).get(2)).toEqual(["read the file"]);
  });
  it("puts a gate past the count under the first open gate", () => {
    const groups = groupSubSteps(["Gate 9: later", "Gate 0: never"], 5, 2);
    expect(groups.get(2)).toEqual(["later", "never"]);
  });
  it("keeps a mixed list in order", () => {
    const groups = groupSubSteps(["Gate 1: a", "b", "gate 2 - c", "Gate 1: d"], 5, 2);
    expect(groups.get(1)).toEqual(["a", "d"]);
    expect(groups.get(2)).toEqual(["b", "c"]);
  });
  it("drops a prefix with no text", () => {
    expect(groupSubSteps(["Gate 2:", "  "], 5, 2).size).toBe(0);
  });
});

describe("planLine", () => {
  it("names the first open gate and the total", () => {
    expect(planLine(gates(1))).toBe("Gate 2 of 5: wire the button");
    expect(firstOpenGate(gates(1))?.item).toBe(2);
  });
  it("is null with no gates", () => {
    expect(planLine([])).toBeNull();
  });
  it("is null when every gate is ticked", () => {
    expect(planLine(gates(5))).toBeNull();
  });
});
