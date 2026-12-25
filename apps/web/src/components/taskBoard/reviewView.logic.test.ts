import type { TaskBoardTask } from "@t3tools/contracts";
import { describe, expect, it } from "vite-plus/test";

import {
  approveMove,
  keepReview,
  openReviewDay,
  reviewRevision,
  reviewTaskView,
  sendBackMove,
} from "./reviewView.logic";

const task = (id: string, patch: Partial<TaskBoardTask> = {}) =>
  ({
    id,
    title: id,
    status: "review",
    updatedAt: 1,
    projectSlug: "app",
    description: "",
    ...patch,
  }) as TaskBoardTask;

describe("openReviewDay", () => {
  it("reads from the day before on a first review", () => {
    expect(openReviewDay(null, "2026-12-23")).toEqual({ day: "2026-12-23", since: null });
    expect(openReviewDay("{broken", "2026-12-23")).toEqual({ day: "2026-12-23", since: null });
  });

  it("reads what is new since the last day it was opened", () => {
    const stored = JSON.stringify({ day: "2026-12-20", since: "2026-12-19" });
    expect(openReviewDay(stored, "2026-12-23")).toEqual({ day: "2026-12-23", since: "2026-12-20" });
  });

  it("keeps the same batch when opened again that day", () => {
    const first = openReviewDay(JSON.stringify({ day: "2026-12-20" }), "2026-12-23");
    expect(openReviewDay(JSON.stringify(first), "2026-12-23")).toEqual(first);
  });
});

describe("keepReview", () => {
  const read = () => ({
    needsEyes: [task("new", { updatedAt: 5 }), task("old", { updatedAt: 2 })],
    closedByProof: [task("a", { updatedAt: 2 }), task("b", { updatedAt: 9 })],
  });

  it("lists the longest waiting first and the latest closed first", () => {
    const review = keepReview(null, read());
    expect(review.needsEyes.map((item) => item.id)).toEqual(["old", "new"]);
    expect(review.closedByProof.map((item) => item.id)).toEqual(["b", "a"]);
  });

  it("returns the same object for a read with nothing new", () => {
    const first = keepReview(null, read());
    expect(keepReview(first, read())).toBe(first);
  });

  it("replaces only the card that changed", () => {
    const first = keepReview(null, read());
    const next = read();
    next.needsEyes[0] = task("new", { updatedAt: 6 });
    const second = keepReview(first, next);
    expect(second.needsEyes[0]).toBe(first.needsEyes[0]);
    expect(second.needsEyes[1]).not.toBe(first.needsEyes[1]);
    expect(second.closedByProof).toBe(first.closedByProof);
  });
});

describe("reviewRevision", () => {
  it("ignores cards outside review and done", () => {
    const base = [task("a")];
    expect(reviewRevision([...base, task("b", { status: "todo" })])).toBe(reviewRevision(base));
    expect(reviewRevision([task("a", { updatedAt: 2 })])).not.toBe(reviewRevision(base));
    expect(reviewRevision([...base, task("c", { status: "done" })])).not.toBe(reviewRevision(base));
  });
});

describe("review moves", () => {
  it("sets the status of an ordinary card", () => {
    const view = reviewTaskView(task("a"));
    expect(approveMove(view)).toEqual({ kind: "status", status: "done" });
    expect(sendBackMove(view)).toMatchObject({ kind: "sendBack" });
  });

  it("answers a review request, so it leaves Needs you too", () => {
    const view = reviewTaskView(task("a", { request: "review" }));
    expect(approveMove(view)).toEqual({ kind: "answer", answer: { action: "accept" } });
    expect(sendBackMove(view)).toMatchObject({ answer: { action: "sendBack" } });
  });

  it("opens a review request with an unchecked claim instead of accepting it", () => {
    const view = reviewTaskView(task("a", { request: "review", checklist: { done: 0, total: 1 } }));
    expect(approveMove(view)).toEqual({ kind: "open" });
  });
});
