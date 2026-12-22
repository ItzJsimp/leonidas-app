import { describe, expect, it } from "vite-plus/test";

import { groupProjectWork, PROJECT_WORK_GROUPS, type ProjectWorkGroup } from "./projectWork.ts";

type Task = Parameters<typeof groupProjectWork>[0][number];

const card = (fields: Partial<Task> = {}): Task => ({
  id: "card",
  status: "todo",
  claimedAgent: null,
  ...fields,
});

const groupsOf = (task: Task, running: string[] = [], landing: string[] = []) => {
  const groups = groupProjectWork([task], new Set(running), new Set(landing));
  return PROJECT_WORK_GROUPS.filter((group: ProjectWorkGroup) => groups[group].length > 0);
};

describe("groupProjectWork", () => {
  it("puts a card in review in Ready for review", () => {
    expect(groupsOf(card({ status: "review" }))).toEqual(["readyForReview"]);
  });

  it("puts an open approval or question in Waiting on you", () => {
    expect(groupsOf(card({ request: "approval" }))).toEqual(["waitingOnYou"]);
    expect(groupsOf(card({ request: "question", status: "blocked" }))).toEqual(["waitingOnYou"]);
  });

  it("puts a card with a running linked chat in Working", () => {
    expect(groupsOf(card({ threadIds: ["a"] }), ["a"])).toEqual(["working"]);
    expect(groupsOf(card({ claimedAgent: { threadId: "b" } }), ["b"])).toEqual(["working"]);
  });

  it("puts a card the merge queue holds in Landing", () => {
    expect(groupsOf(card(), [], ["card"])).toEqual(["landing"]);
  });

  it("puts a card in progress with no running chat in Idle", () => {
    expect(groupsOf(card({ status: "in_progress", threadIds: ["a"] }))).toEqual(["idle"]);
  });

  it("puts a done card in Resolved, also when its old request is still set", () => {
    expect(groupsOf(card({ status: "done" }))).toEqual(["resolved"]);
    expect(groupsOf(card({ status: "done", request: "approval" }))).toEqual(["resolved"]);
  });

  it("takes the first group that matches", () => {
    const task = card({ status: "in_progress", request: "question", threadIds: ["a"] });
    expect(groupsOf(task, ["a"], ["card"])).toEqual(["waitingOnYou"]);
  });

  it("leaves out work that fits no group", () => {
    for (const status of ["todo", "blocked", "parked", "retired"] as const) {
      expect(groupsOf(card({ status }))).toEqual([]);
    }
  });
});
