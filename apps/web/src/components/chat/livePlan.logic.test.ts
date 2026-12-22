import { describe, expect, it } from "vite-plus/test";

import {
  attributeToSteps,
  gateTree,
  planCardBody,
  planState,
  selectPlans,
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

describe("selectPlans", () => {
  it("takes the newest live list and folds older ones", () => {
    const a = plan("a", "completed", [step("1", "completed")]);
    const b = plan("b", "superseded", [step("1", "pending")]);
    const c = plan("c", "active", [step("1", "running")]);
    const picked = selectPlans([a, b, c]);
    expect(picked?.current.id).toBe("c");
    expect(picked?.older.map((p) => p.id)).toEqual(["a"]);
  });
  it("hides every surface with no plan", () => {
    expect(selectPlans([plan("x", "active", [], "todo_list")])).toBeNull();
    expect(selectPlans([plan("x", "active", [step("1", "running")], "proposed_plan")])).toBeNull();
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

describe("attributeToSteps", () => {
  it("files items by step start windows", () => {
    const steps = [
      step("1", "completed", "2026-01-01T00:00:00Z"),
      step("2", "running", "2026-01-01T00:01:00Z"),
      step("3", "pending"),
    ];
    const items = [
      { at: "2025-12-31T23:59:00Z", n: "early" },
      { at: "2026-01-01T00:00:30Z", n: "a" },
      { at: "2026-01-01T00:01:00Z", n: "b" },
      { at: "2026-01-01T00:05:00Z", n: "c" },
    ];
    const map = attributeToSteps(steps, items);
    expect(map.get("1")?.map((i) => i.n)).toEqual(["a"]);
    expect(map.get("2")?.map((i) => i.n)).toEqual(["b", "c"]);
    expect(map.has("3")).toBe(false);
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

describe("text helpers", () => {
  it("builds steering text and card body", () => {
    expect(steerText("skip", 2, "wire")).toBe("Skip step 3: wire");
    expect(steerText("next", 0, "wire")).toBe("Do next step 1: wire");
    expect(planCardBody([step("1", "completed"), step("2", "pending")])).toBe(
      "## Done when\n\n- [x] do 1\n- [ ] do 2",
    );
  });
});
