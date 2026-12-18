import { describe, expect, it } from "@effect/vitest";
import type { TaskBoardTask } from "@t3tools/contracts";

import { parseLedger, planChangeSet, serializeLedger, type LedgerRow } from "./changeSets.ts";

const card = (id: string, over: Partial<TaskBoardTask> = {}) =>
  ({
    id,
    title: `Card ${id}`,
    status: "todo",
    priority: "medium",
    createdAt: 1,
    projectSlug: "leonidas-code",
    ...over,
  }) as TaskBoardTask;

const rule = (slug: string | null) =>
  slug === "full" ? { cap: 1, warn: 1 } : { cap: 50, warn: 30 };

describe("planChangeSet", () => {
  it("diffs status, priority and project per card and skips no-ops", () => {
    const rows = planChangeSet(
      [card("a"), card("b", { status: "done" })],
      [
        { taskId: "a", status: "done", priority: "low" },
        { taskId: "b", status: "done" },
        { taskId: "zzz", status: "done" },
      ],
      rule,
    );
    expect(rows.map((r) => [r.taskId, r.outcome])).toEqual([
      ["a", "changed"],
      ["b", "unchanged"],
      ["zzz", "missing"],
    ]);
    expect(rows[0]).toMatchObject({
      before: { status: "todo", priority: "medium", projectSlug: "leonidas-code" },
      after: { status: "done", priority: "low", projectSlug: "leonidas-code" },
    });
  });

  it("refuses moves that would overfill the target, counting earlier moves in the same set", () => {
    const rows = planChangeSet(
      [card("a"), card("b"), card("c", { projectSlug: "full" })],
      [
        { taskId: "a", projectSlug: "full" },
        { taskId: "c", status: "done" },
        { taskId: "b", projectSlug: "full" },
      ],
      rule,
    );
    // "full" holds c (1 of 1): a is refused; closing c frees the slot; b then fits.
    expect(rows.map((r) => r.outcome)).toEqual(["refused", "changed", "changed"]);
    expect(rows[0]?.reason).toContain("cap 1");
  });
});

describe("planChangeSet rich fields", () => {
  it("diffs due, milestone, assignee, effort and labels and skips equal values", () => {
    const rows = planChangeSet(
      [card("a", { due: "2026-12-01", labels: ["x"] }), card("b", { assignee: "jake" })],
      [
        { taskId: "a", due: "2026-12-31", milestone: "0.9.0", labels: ["x", "y"], effort: "2h" },
        { taskId: "b", assignee: "jake", due: null },
      ],
      rule,
    );
    expect(rows.map((r) => r.outcome)).toEqual(["changed", "unchanged"]);
    expect(rows[0]).toMatchObject({
      before: { due: "2026-12-01", milestone: null, effort: null, labels: ["x"] },
      after: { due: "2026-12-31", milestone: "0.9.0", effort: "2h", labels: ["x", "y"] },
    });
  });
});

describe("planChangeSet duplicates", () => {
  it("refuses a second change to the same card so undo keeps the true original", () => {
    const rows = planChangeSet(
      [card("a")],
      [
        { taskId: "a", status: "in_progress" },
        { taskId: "a", status: "done" },
      ],
      rule,
    );
    expect(rows.map((r) => r.outcome)).toEqual(["changed", "refused"]);
    expect(rows[1]?.reason).toContain("twice");
  });
});

describe("ledger csv", () => {
  it("round-trips the rich fields and still reads a ledger written without them", () => {
    const row: LedgerRow = {
      taskId: "t1",
      title: "T",
      file: "t1.md",
      before: { status: "todo", priority: "low", projectSlug: null, due: null, labels: ["a"] },
      after: { status: "todo", priority: "low", projectSlug: null, due: "2026-12-31", labels: [] },
      beforeSha: "aa",
      afterSha: "bb",
    };
    expect(parseLedger(serializeLedger([row]))).toEqual([row]);
    const old =
      "task_id,title,file,status_before,status_after,priority_before,priority_after,project_before,project_after,before_sha,after_sha\nt1,T,t1.md,todo,done,low,low,,,aa,bb\n";
    expect(parseLedger(old)[0]?.after).toEqual({
      status: "done",
      priority: "low",
      projectSlug: null,
    });
  });

  it("round-trips quotes, commas and empty project", () => {
    const rows: LedgerRow[] = [
      {
        taskId: "t1",
        title: 'Say "hi", then go',
        file: "t1.md",
        before: { status: "todo", priority: "low", projectSlug: null },
        after: { status: "done", priority: "low", projectSlug: null },
        beforeSha: "aa",
        afterSha: "bb",
      },
    ];
    expect(parseLedger(serializeLedger(rows))).toEqual(rows);
  });
});
