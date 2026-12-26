import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vite-plus/test";

import type { TaskBoardTaskStatus } from "@t3tools/contracts";

import { ChecklistBar, DueChip, SharedBadge, StatusBadge, TaskFlagChips } from "./TaskBadges";

const status = (value: TaskBoardTaskStatus) => renderToStaticMarkup(<StatusBadge status={value} />);
const DAY = 86_400_000;

const bar = (done: number, total: number) =>
  renderToStaticMarkup(<ChecklistBar checklist={{ done, total }} />);

describe("ChecklistBar", () => {
  it("draws a partial bar on the muted track in the state colour", () => {
    const html = bar(3, 4);
    expect(html).toContain("bg-muted-foreground/70");
    expect(html).toContain("bg-state");
    expect(html).not.toContain("bg-success");
    expect(html).toContain("transform:translateX(-25%)");
    expect(html).toContain("3/4");
  });

  it("turns green only when every item is done", () => {
    const html = bar(4, 4);
    expect(html).toContain("bg-success");
    expect(html).not.toContain("bg-state");
  });

  it("draws nothing without a checklist", () => {
    expect(renderToStaticMarkup(<ChecklistBar checklist={undefined} />)).toBe("");
    expect(bar(0, 0)).toBe("");
  });
});

describe("StatusBadge", () => {
  it("gives In review its own violet fill, apart from In progress", () => {
    const review = status("review");
    expect(review).toContain("--color-series-2");
    expect(review).toContain("text-white");
    expect(review).not.toContain("bg-info");
    expect(status("in_progress")).toContain("bg-state");
    expect(status("in_progress")).not.toContain("series-2");
  });

  it("keeps Blocked off the red action colour", () => {
    const blocked = status("blocked");
    expect(blocked).toContain("--color-error");
    expect(blocked).toContain("text-white");
    expect(blocked).not.toMatch(/[\s"]bg-primary/);
    expect(blocked).not.toContain("bg-destructive");
  });

  it("uses the success token for Done, not a chart colour", () => {
    const done = status("done");
    expect(done).toContain("--color-success");
    expect(done).toContain("text-white");
    expect(done).not.toContain("chart");
  });

  it("never draws coloured text on a tint", () => {
    for (const value of ["todo", "in_progress", "review", "blocked", "done"] as const) {
      const html = status(value);
      expect(html).not.toMatch(/bg-(info|warning|destructive|success)\/\d/);
      expect(html).not.toMatch(/text-(info|warning|success|destructive)-foreground/);
    }
  });

  it("labels every chip with its words, so colour is never the only cue", () => {
    expect(status("review")).toContain("In review");
    expect(status("blocked")).toContain("Blocked");
    expect(status("done")).toContain("Done");
  });

  it("draws a different shape for each status", () => {
    const icons = (["todo", "in_progress", "review", "blocked", "done"] as const).map(
      (value) => /<svg[^>]*class="([^"]*)"/.exec(status(value))?.[1],
    );
    expect(new Set(icons).size).toBe(5);
  });
});

describe("DueChip", () => {
  const now = Date.UTC(2026, 11, 11, 12);
  const iso = (offsetDays: number) => new Date(now + offsetDays * DAY).toISOString().slice(0, 10);

  it("draws an overdue date as a solid chip with white text", () => {
    const html = renderToStaticMarkup(<DueChip due={iso(-3)} now={now} />);
    expect(html).toContain("text-white");
    expect(html).toContain("--color-error");
    expect(html).not.toContain("bg-destructive/8");
  });

  it("keeps a future date neutral", () => {
    const html = renderToStaticMarkup(<DueChip due={iso(5)} now={now} />);
    expect(html).not.toContain("text-white");
  });
});

describe("flag chips", () => {
  const now = Date.UTC(2026, 11, 11);
  it("show Stale and No gates in the foreground colour, not on a tint", () => {
    const html = renderToStaticMarkup(
      <TaskFlagChips
        task={{ status: "todo", updatedAt: now - 40 * DAY, checklist: undefined }}
        now={now}
      />,
    );
    expect(html).toContain("Stale");
    expect(html).toContain("No gates");
    expect(html).not.toContain("bg-warning/8");
  });

  it("marks a shared task without a tinted fill", () => {
    const html = renderToStaticMarkup(<SharedBadge task={{ shared: true, sharedBy: "Sam" }} />);
    expect(html).toContain("Shared by Sam");
    expect(html).not.toContain("bg-info/8");
  });
});
