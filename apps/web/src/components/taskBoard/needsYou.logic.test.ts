import type { TaskBoardTask } from "@t3tools/contracts";
import { describe, expect, it } from "vite-plus/test";

import {
  buildAnswer,
  filterRequests,
  hasFailedClaim,
  isRequest,
  parseClaims,
  quickAction,
  requestBrief,
  requestCounts,
  requestsOf,
} from "./needsYou.logic";
import type { TaskView } from "./taskBoard.logic";

const NOW = new Date(2026, 11, 11, 12, 0, 0).getTime();

function view(id: string, overrides: Partial<TaskBoardTask> = {}): TaskView {
  return {
    id,
    project: "Leonidas",
    title: `Task ${id}`,
    description: "",
    status: "todo",
    priority: "medium",
    claimedBy: null,
    claimedAt: null,
    claimedAgent: null,
    completedBy: null,
    completedAt: null,
    completionSummary: null,
    createdAt: NOW - 1_000_000,
    updatedAt: NOW - 1_000,
    labels: [],
    source: "aios_card",
    sourceId: id,
    sourceFile: `${id}.md`,
    issueUrl: null,
    history: [],
    origin: "local",
    section: "general",
    ...overrides,
  };
}

const REVIEW_BODY = [
  "Fix the picker.",
  "",
  "## Done when",
  "",
  "- [x] Tab cycles inside the picker",
  "- [ ] Docs list the keys",
  "",
  "## Notes",
  "",
  "- [ ] not a claim",
].join("\n");

describe("requests", () => {
  it("lists open requests, the one waiting longest first", () => {
    const tasks = [
      view("new", { request: "approval", updatedAt: NOW - 1_000 }),
      view("old", { request: "question", updatedAt: NOW - 9_000 }),
      view("plain"),
      view("done", { request: "approval", status: "done" }),
      view("run", { request: "approval", kind: "agent_run" }),
    ];
    expect(requestsOf(tasks).map((task) => task.id)).toEqual(["old", "new"]);
    expect(isRequest(tasks[2]!)).toBe(false);
    expect(isRequest(tasks[3]!)).toBe(false);
    expect(isRequest(tasks[4]!)).toBe(false);
  });

  it("counts by kind and filters", () => {
    const requests = [
      view("a", { request: "approval" }),
      view("b", { request: "approval" }),
      view("c", { request: "review" }),
    ];
    expect(requestCounts(requests)).toEqual({
      all: 3,
      approval: 2,
      question: 0,
      review: 1,
      manual: 0,
    });
    expect(filterRequests(requests, "review").map((task) => task.id)).toEqual(["c"]);
    expect(filterRequests(requests, "all")).toHaveLength(3);
  });
});

describe("claims", () => {
  it("reads claims under Done when only", () => {
    expect(parseClaims(REVIEW_BODY)).toEqual([
      { text: "Tab cycles inside the picker", done: true },
      { text: "Docs list the keys", done: false },
    ]);
    expect(parseClaims("No section here.")).toEqual([]);
  });

  it("finds a failed claim from the body, else from the checklist counts", () => {
    expect(hasFailedClaim(view("a", { description: REVIEW_BODY }))).toBe(true);
    expect(
      hasFailedClaim(view("b", { description: "## Done when\n\n- [x] one\n- [x] two\n" })),
    ).toBe(false);
    expect(hasFailedClaim(view("c", { checklist: { done: 1, total: 3 } }))).toBe(true);
    expect(hasFailedClaim(view("d"))).toBe(false);
  });

  it("keeps the brief and drops the Done when section", () => {
    expect(requestBrief(REVIEW_BODY)).toContain("Fix the picker.");
    expect(requestBrief(REVIEW_BODY)).not.toContain("Docs list the keys");
    expect(requestBrief(REVIEW_BODY)).toContain("## Notes");
  });
});

describe("quickAction", () => {
  it("sends one-click answers only when no text is needed", () => {
    expect(quickAction(view("a", { request: "approval" }))).toEqual({
      label: "Approve",
      answer: { action: "approve" },
    });
    expect(quickAction(view("b", { request: "manual" })).answer).toEqual({ action: "markDone" });
    expect(quickAction(view("c", { request: "question" }))).toEqual({
      label: "Answer",
      answer: null,
    });
  });

  it("accepts a clean review at once and opens a review with a failed claim", () => {
    const clean = view("a", {
      request: "review",
      description: "## Done when\n\n- [x] ok\n- [x] ok2",
    });
    expect(quickAction(clean)).toEqual({ label: "Accept", answer: { action: "accept" } });
    const failed = view("b", { request: "review", description: REVIEW_BODY });
    expect(quickAction(failed)).toEqual({ label: "Review", answer: null });
  });
});

describe("buildAnswer", () => {
  it("needs a note to deny or send back, and text to answer", () => {
    expect(buildAnswer("deny", { text: " ", failedClaim: false })).toEqual({
      blocked: "Add a note first.",
    });
    expect(buildAnswer("sendBack", { text: "Redo", failedClaim: true })).toEqual({
      answer: { action: "sendBack", note: "Redo" },
    });
    expect(buildAnswer("answer", { text: "", failedClaim: false })).toEqual({
      blocked: "Type an answer first.",
    });
    expect(buildAnswer("answer", { text: " Keep both ", failedClaim: false })).toEqual({
      answer: { action: "answer", text: "Keep both" },
    });
  });

  it("needs a reason to accept a review with a failed claim", () => {
    expect(buildAnswer("accept", { text: "", failedClaim: true })).toEqual({
      blocked: "A claim is not done. Add a reason to accept.",
    });
    expect(buildAnswer("accept", { text: "Docs follow later", failedClaim: true })).toEqual({
      answer: { action: "accept", reason: "Docs follow later" },
    });
    expect(buildAnswer("accept", { text: "", failedClaim: false })).toEqual({
      answer: { action: "accept" },
    });
  });

  it("sends an optional note with approve and mark done", () => {
    expect(buildAnswer("approve", { text: "", failedClaim: false })).toEqual({
      answer: { action: "approve" },
    });
    expect(buildAnswer("markDone", { text: "Done", failedClaim: false })).toEqual({
      answer: { action: "markDone", note: "Done" },
    });
  });
});
