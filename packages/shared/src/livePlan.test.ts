import { describe, expect, it } from "vite-plus/test";

import { firstOpenGate, groupSubSteps, planLine, stepProgress, type PlanGate } from "./livePlan.ts";

const gates = (done: number, total = 5): PlanGate[] =>
  Array.from({ length: total }, (_, index) => ({
    item: index + 1,
    text: index === 1 ? "wire the button" : `step ${index + 1}`,
    done: index < done,
  }));

const steps = (...texts: string[]) => texts.map((text) => ({ text, status: "pending" }));
const texts = (group: ReadonlyArray<{ text: string }> | undefined) => group?.map((s) => s.text);

describe("groupSubSteps", () => {
  it("puts a prefixed step under its gate and strips the prefix", () => {
    const groups = groupSubSteps(steps("Gate 3: write the test"), 5, 2);
    expect(texts(groups.get(3))).toEqual(["write the test"]);
    expect(groups.has(2)).toBe(false);
  });
  it("puts an unprefixed step under the first open gate", () => {
    expect(texts(groupSubSteps(steps("read the file"), 5, 2).get(2))).toEqual(["read the file"]);
  });
  it("puts a gate past the count under the first open gate", () => {
    const groups = groupSubSteps(steps("Gate 9: later", "Gate 0: never"), 5, 2);
    expect(texts(groups.get(2))).toEqual(["later", "never"]);
  });
  it("keeps a mixed list in order and keeps each step's other fields", () => {
    const groups = groupSubSteps(
      [
        { text: "Gate 1: a", status: "completed" },
        { text: "b", status: "pending" },
        { text: "gate 2 - c", status: "pending" },
        { text: "Gate 1: d", status: "pending" },
      ],
      5,
      2,
    );
    expect(texts(groups.get(1))).toEqual(["a", "d"]);
    expect(groups.get(1)?.[0]?.status).toBe("completed");
    expect(texts(groups.get(2))).toEqual(["b", "c"]);
  });
  it("drops a prefix with no text", () => {
    expect(groupSubSteps(steps("Gate 2:", "  "), 5, 2).size).toBe(0);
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

describe("stepProgress", () => {
  const run = (...statuses: Array<"pending" | "inProgress" | "completed">) =>
    stepProgress(statuses.map((status) => ({ status })));

  it("is null with no steps", () => {
    expect(run()).toBeNull();
  });
  it("is null when every step is completed", () => {
    expect(run("completed", "completed")).toBeNull();
  });
  it("names the step in progress", () => {
    expect(run("completed", "inProgress", "pending")).toEqual({ current: 2, total: 3 });
  });
  it("names the first pending step with none in progress", () => {
    expect(run("pending", "pending")).toEqual({ current: 1, total: 2 });
  });
  it("prefers a later step in progress over an earlier pending step", () => {
    expect(run("completed", "pending", "inProgress")).toEqual({ current: 3, total: 3 });
  });
});
