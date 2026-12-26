import { describe, expect, it } from "vite-plus/test";

import {
  gateTree,
  placePlanCards,
  planState,
  reasoningTail,
  selectPlan,
  steerText,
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

describe("planState", () => {
  const steps = [step("1", "completed"), step("2", "running")];
  it("shows waiting, stopped and done", () => {
    expect(planState(steps, "waiting")).toBe("waiting");
    expect(planState(steps, "failed")).toBe("stopped");
    expect(planState([step("1", "completed")], "waiting")).toBe("done");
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

describe("placePlanCards", () => {
  const rows = [
    { id: "ask", runId: "r1", answer: false },
    { id: "tool", runId: null, answer: false },
    { id: "answer", runId: "r1", answer: true },
  ];
  const ids = (running: string | null) =>
    placePlanCards(rows, new Map([["r1", { id: "card" }]]), running, (row) =>
      "answer" in row ? row : { runId: null, answer: false },
    ).map((row) => row.id);

  it("sits above the final answer when the run is over, and at the end while it runs", () => {
    expect(ids(null)).toEqual(["ask", "tool", "card", "answer"]);
    expect(ids("r1")).toEqual(["ask", "tool", "answer", "card"]);
  });
});
