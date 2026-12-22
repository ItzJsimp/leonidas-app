import { describe, expect, it } from "@effect/vitest";

import { groupProjectWork, PROJECT_WORK_GROUPS } from "./projectWork.ts";

type Task = Parameters<typeof groupProjectWork>[0]["tasks"][number];

const task = (id: string, extra: Partial<Task> = {}): Task => ({
  id,
  status: "in_progress",
  claimedAgent: null,
  ...extra,
});

const groupOf = (
  item: Task,
  sets: { running?: string[]; waiting?: string[]; landing?: string[] } = {},
) => {
  const groups = groupProjectWork({
    tasks: [item],
    runningThreadIds: new Set(sets.running),
    waitingThreadIds: new Set(sets.waiting),
    landingTaskIds: new Set(sets.landing),
  });
  return PROJECT_WORK_GROUPS.filter((group) => groups[group].length > 0);
};

describe("groupProjectWork", () => {
  it.each([
    ["waiting", task("a", { threadIds: ["t"] }), { waiting: ["t"] }],
    ["waiting", task("a", { request: "question" }), {}],
    ["landing", task("a"), { landing: ["a"] }],
    ["review", task("a", { status: "review" }), {}],
    ["review", task("a", { request: "review" }), {}],
    ["working", task("a", { threadIds: ["t"] }), { running: ["t"] }],
    ["idle", task("a", { threadIds: ["t"] }), {}],
    ["done", task("a", { status: "done" }), {}],
  ] as const)("puts a card in %s", (group, item, sets) => {
    expect(groupOf(item, sets as never)).toEqual([group]);
  });

  it("takes the first group when a card fits several", () => {
    const review = task("a", { status: "review", threadIds: ["t"] });
    expect(groupOf(review, { waiting: ["t"], landing: ["a"], running: ["t"] })).toEqual([
      "waiting",
    ]);
    expect(groupOf(review, { landing: ["a"], running: ["t"] })).toEqual(["landing"]);
    expect(groupOf(review, { running: ["t"] })).toEqual(["review"]);
  });

  it("keeps a closed card done when an old helper failed", () => {
    const closed = task("a", { status: "done", threadIds: ["t"] });
    expect(groupOf(closed, { waiting: ["t"] })).toEqual(["done"]);
  });
});
