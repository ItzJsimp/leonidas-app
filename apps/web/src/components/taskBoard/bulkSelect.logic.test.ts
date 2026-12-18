import { describe, expect, it } from "@effect/vitest";

import { bulkChanges, bulkDueFor, summarizeChangeSet, toggleChecked } from "./bulkSelect.logic";

describe("bulkSelect", () => {
  it("toggles one id without touching the others", () => {
    const first = toggleChecked(new Set(["a"]), "b");
    expect([...first]).toEqual(["a", "b"]);
    expect([...toggleChecked(first, "a")]).toEqual(["b"]);
  });

  it("turns one action into a change per checked card", () => {
    expect(bulkChanges(["a", "b"], { kind: "status", status: "parked" })).toEqual([
      { taskId: "a", status: "parked" },
      { taskId: "b", status: "parked" },
    ]);
    expect(bulkChanges(["a"], { kind: "project", slug: null })).toEqual([
      { taskId: "a", projectSlug: null },
    ]);
  });

  it("sets one priority on every checked card", () => {
    expect(bulkChanges(["a", "b"], { kind: "priority", priority: "high" })).toEqual([
      { taskId: "a", priority: "high" },
      { taskId: "b", priority: "high" },
    ]);
  });

  it("sets one due date or owner, and clears them with null", () => {
    expect(bulkChanges(["a"], { kind: "due", due: "2026-12-31" })).toEqual([
      { taskId: "a", due: "2026-12-31" },
    ]);
    expect(bulkChanges(["a"], { kind: "assignee", assignee: null })).toEqual([
      { taskId: "a", assignee: null },
    ]);
  });

  it("turns a due preset into a calendar day", () => {
    const now = new Date(2026, 11, 17, 12).getTime();
    expect(bulkDueFor(0, now)).toBe("2026-12-17");
    expect(bulkDueFor(7, now)).toBe("2026-12-24");
    expect(bulkDueFor(null, now)).toBeNull();
  });

  it("summarizes a result with the first refusal", () => {
    const row = (outcome: string, reason?: string) => ({ outcome, reason }) as never;
    expect(
      summarizeChangeSet([
        row("changed"),
        row("unchanged"),
        row("refused", "Full: cap 50."),
        row("refused", "Other."),
      ]),
    ).toEqual({ changed: 1, refused: 2, firstReason: "Full: cap 50." });
  });
});
