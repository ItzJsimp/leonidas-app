import { describe, expect, it } from "vite-plus/test";

import {
  currentStep,
  planCardRuns,
  placePlanCards,
  planState,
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

describe("planState after a run ends", () => {
  it("stops an open step when the run completed", () => {
    expect(planState([step("1", "running")], "completed")).toBe("stopped");
    expect(planState([step("1", "completed")], "completed")).toBe("done");
  });
});

describe("currentStep", () => {
  it("names the running step, else the first open one, else the last", () => {
    const done = { status: "completed" } as const;
    const open = { status: "pending" } as const;
    expect(currentStep([done, open, { status: "running" }])).toBe(3);
    expect(currentStep([done, open, open])).toBe(2);
    expect(currentStep([done, done])).toBe(2);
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

describe("planCardRuns", () => {
  const run = (id: string, ordinal: number, startedAt: string | null = "t") => ({
    id,
    ordinal,
    status: "completed",
    startedAt,
  });
  const plan = (id: string, runId: string, status: LiveStep["status"], state = "completed") => ({
    id,
    kind: "todo_list",
    status: state,
    runId,
    steps: [{ status }],
  });
  const runs = [run("r1", 1), run("r2", 2), run("queued", 3, null)];

  it("moves an unfinished plan to the newest started turn", () => {
    expect([...planCardRuns([plan("p1", "r1", "pending")], runs)]).toEqual([["r2", "p1"]]);
  });

  it("leaves a finished plan in its turn", () => {
    expect([...planCardRuns([plan("p1", "r1", "completed")], runs)]).toEqual([["r1", "p1"]]);
  });

  it("drops the older copy of an unfinished plan", () => {
    const plans = [
      plan("p1", "r1", "pending", "superseded"),
      plan("p2", "r2", "running", "active"),
    ];
    expect([...planCardRuns(plans, runs)]).toEqual([["r2", "p2"]]);
  });
});
