import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vite-plus/test";

import { ChecklistBar } from "./TaskBadges";

const bar = (done: number, total: number) =>
  renderToStaticMarkup(<ChecklistBar checklist={{ done, total }} />);

describe("ChecklistBar", () => {
  it("draws a partial bar on the muted track in the state colour", () => {
    const html = bar(3, 4);
    expect(html).toContain("bg-muted-foreground/70");
    expect(html).toContain("bg-state");
    expect(html).not.toContain("bg-success");
    expect(html).toContain("width:75%");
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
