import { describe, expect, it } from "vite-plus/test";

import {
  NEW_PROJECT,
  NO_PROJECT,
  draftCanSubmit,
  draftCheck,
  draftHasText,
  draftInput,
  newDraft,
  withTrailingBlank,
} from "./taskDraft.logic";

const filled = (items: ReadonlyArray<string>) => ({
  ...newDraft(null),
  title: "Make CSV export faster",
  items: withTrailingBlank(items),
});

describe("draft", () => {
  it("starts empty, in the open project, and drops without asking", () => {
    const draft = newDraft("fixture-alpha");
    expect(draft.projectSlug).toBe("fixture-alpha");
    expect(newDraft(null).projectSlug).toBe(NO_PROJECT);
    expect(draftHasText(draft)).toBe(false);
    expect(draftHasText({ ...draft, items: ["x"] })).toBe(true);
    expect(draftHasText({ ...draft, title: "  " })).toBe(false);
  });

  it("keeps one blank row at the end of the items", () => {
    expect(withTrailingBlank(["a", "", ""])).toEqual(["a", ""]);
    expect(withTrailingBlank([])).toEqual([""]);
    expect(withTrailingBlank(["a", "", "b"])).toEqual(["a", "", "b", ""]);
  });

  it("needs a title, and a name for a new project", () => {
    expect(draftCanSubmit(newDraft(null))).toBe(false);
    expect(draftCanSubmit(filled(["`a` exits 0"]))).toBe(true);
    const fresh = { ...filled([]), projectSlug: NEW_PROJECT };
    expect(draftCanSubmit(fresh)).toBe(false);
    expect(draftCanSubmit({ ...fresh, newProject: "Weekly planning" })).toBe(true);
  });
});

describe("draftCheck", () => {
  it("marks each row and counts the items that are not testable", () => {
    const check = draftCheck(
      filled([
        "Export of 100000 rows takes under 5 seconds",
        "Make it better",
        "`vp lint` exits 0",
      ]),
    );
    expect(check.flags).toEqual([true, false, true, null]);
    expect(check.filled).toBe(3);
    expect(check.untestable).toBe(1);
    expect(check.result.ok).toBe(false);
  });

  it("passes only when every item is testable", () => {
    expect(draftCheck(filled(["`a` exits 0", "Page shows 3 rows"])).result.ok).toBe(true);
    expect(draftCheck(filled(["`a` exits 0"])).result.ok).toBe(false);
  });
});

describe("draftInput", () => {
  it("sends the items as gates and the owner, due date and status as fields", () => {
    const draft = {
      ...filled(["`a` exits 0", "Page shows 3 rows"]),
      assignee: "Sam",
      due: "2026-12-30",
      status: "in_progress" as const,
      context: " Why ",
    };
    expect(draftInput(draft, false)).toEqual({
      title: "Make CSV export faster",
      description: "Why",
      status: "in_progress",
      priority: "medium",
      assignee: "Sam",
      due: "2026-12-30",
      projectSlug: null,
      gates: ["`a` exits 0", "Page shows 3 rows"],
    });
  });

  it("sets the override flag only for Create anyway, and slugs a new project", () => {
    const draft = { ...filled(["x"]), projectSlug: NEW_PROJECT, newProject: "Weekly planning" };
    const input = draftInput(draft, true);
    expect(input.overrideCheck).toBe(true);
    expect(input.projectSlug).toBe("weekly-planning");
    expect("overrideCheck" in draftInput(draft, false)).toBe(false);
  });
});
