import { describe, expect, it } from "@effect/vitest";

import { canReapply, conflictRows, isStaleFailure } from "./taskConflict.logic";
import type { TaskView } from "./taskBoard.logic";

const card = {
  title: "Ship it",
  status: "todo",
  priority: "medium",
  due: "2026-12-20",
  milestone: null,
  assignee: null,
  effort: null,
  labels: ["a"],
  energy: null,
  verify: null,
  projectSlug: "demo",
  startFiles: [],
  blockedBy: [],
} as unknown as TaskView;

describe("taskConflict", () => {
  it("spots a stale_revision failure and nothing else", () => {
    expect(isStaleFailure({ reason: "stale_revision", message: "x" })).toBe(true);
    expect(isStaleFailure({ reason: "storage_error" })).toBe(false);
    expect(isStaleFailure(null)).toBe(false);
  });

  it("lists only the fields where the user's value differs from the card now", () => {
    expect(
      conflictRows({ priority: "high", due: null, title: "Ship it", labels: ["a"] }, card),
    ).toEqual([
      { label: "Priority", mine: "High", now: "Medium" },
      { label: "Due", mine: "None", now: "2026-12-20" },
    ]);
  });

  it("shows a Done when edit as a row and refuses to send it over a newer card", () => {
    const patch = { gates: [{ op: "remove", item: 2 }] } as const;
    expect(conflictRows(patch, card)).toHaveLength(1);
    expect(canReapply(patch)).toBe(false);
    expect(canReapply({ priority: "high" })).toBe(true);
  });
});
