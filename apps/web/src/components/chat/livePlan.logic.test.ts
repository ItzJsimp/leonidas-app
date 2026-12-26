import { describe, expect, it } from "vite-plus/test";

import {
  gateTree,
  planState,
  reasoningTail,
  selectPlan,
  steerText,
  stepLine,
  type LiveStep,
} from "./livePlan.logic";

const step = (id: string, status: LiveStep["status"], at?: string): LiveStep => ({
  id,
  text: `do ${id}`,
  status,
  ...(at ? { durationAnchorAt: at } : {}),
});
const plan = (id: string, status: string, steps: LiveStep[], kind = "todo_list") => ({
  id,
  kind,
  status,
  steps,
});

describe("selectPlan", () => {
  it("takes the newest live list", () => {
    const a = plan("a", "completed", [step("1", "completed")]);
    const b = plan("b", "active", [step("1", "running")]);
    const c = plan("c", "superseded", [step("1", "pending")]);
    expect(selectPlan([a, b, c])?.id).toBe("b");
    expect(selectPlan([plan("x", "active", [], "todo_list")])).toBeNull();
    expect(selectPlan([plan("x", "active", [step("1", "running")], "proposed_plan")])).toBeNull();
  });
});

describe("stepLine and planState", () => {
  const steps = [step("1", "completed"), step("2", "running"), step("3", "pending")];
  it("names the running step", () => {
    expect(stepLine(steps, planState(steps, "running"))).toBe("Step 2 of 3: do 2");
  });
  it("shows waiting and stopped", () => {
    expect(stepLine(steps, planState(steps, "waiting"))).toBe("Step 2 of 3: do 2 · Waiting");
    expect(stepLine(steps, planState(steps, "interrupted"))).toBe("Step 2 of 3: do 2 · Stopped");
    expect(planState(steps, "failed")).toBe("stopped");
  });
  it("collapses when all steps are done", () => {
    const done = [step("1", "completed"), step("2", "completed")];
    expect(stepLine(done, planState(done, "waiting"))).toBe("Plan done, 2 steps");
  });
});

describe("gateTree", () => {
  it("nests prefixed steps under their gate and the rest under the first open gate", () => {
    const gates = [
      { item: 1, text: "one", done: true },
      { item: 2, text: "two", done: false },
    ];
    const tree = gateTree(gates, [
      step("a", "running"),
      { ...step("b", "pending"), text: "Gate 1: x" },
    ]);
    expect(tree[0]!.steps.map((s) => s.text)).toEqual(["x"]);
    expect(tree[1]!.steps.map((s) => s.id)).toEqual(["a"]);
  });
});

describe("reasoningTail", () => {
  it("keeps the last three non-empty lines and says when text is hidden", () => {
    expect(reasoningTail("a\n\nb\nc\nd")).toEqual({ tail: "b\nc\nd", clipped: true });
    expect(reasoningTail("a")).toEqual({ tail: "a", clipped: false });
    expect(reasoningTail("x".repeat(500)).tail).toHaveLength(241);
  });
});

describe("planState after a run ends", () => {
  it("stops an open step when the run completed", () => {
    expect(planState([step("1", "running")], "completed")).toBe("stopped");
    expect(planState([step("1", "completed")], "completed")).toBe("done");
  });
});
