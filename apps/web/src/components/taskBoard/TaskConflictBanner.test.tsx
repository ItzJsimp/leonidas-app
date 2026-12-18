import { describe, expect, it } from "@effect/vitest";
import { renderToStaticMarkup } from "react-dom/server";

import { TaskConflictBanner } from "./TaskConflictBanner";
import type { TaskView } from "./taskBoard.logic";

const card = {
  id: "t1",
  title: "Ship it",
  status: "todo",
  priority: "critical",
  due: null,
  milestone: null,
  assignee: null,
  effort: null,
  labels: [],
  energy: null,
  verify: null,
  projectSlug: "demo",
  startFiles: [],
  blockedBy: [],
} as unknown as TaskView;

const html = (patch: object) =>
  renderToStaticMarkup(
    <TaskConflictBanner
      tasks={[card]}
      actions={{ conflict: { task: card, patch }, resolveConflict: () => {} } as never}
    />,
  );

describe("TaskConflictBanner", () => {
  it("shows your value beside the current one and offers both choices", () => {
    const out = html({ priority: "high" });
    expect(out).toContain("changed while you were editing");
    expect(out).toContain("High");
    expect(out).toContain("Critical");
    expect(out).toContain("Save my change");
    expect(out).toContain("Keep the current card");
  });

  it("offers only the current card when the edit was a Done when change", () => {
    const out = html({ gates: [{ op: "remove", item: 1 }] });
    expect(out).not.toContain("Save my change");
    expect(out).toContain("Keep the current card");
  });

  it("renders nothing without a conflict", () => {
    expect(
      renderToStaticMarkup(
        <TaskConflictBanner
          tasks={[]}
          actions={{ conflict: null, resolveConflict: () => {} } as never}
        />,
      ),
    ).toBe("");
  });
});
