import { describe, expect, it } from "vite-plus/test";

import { orderDetailsSections } from "./DetailsPanelSections";

describe("orderDetailsSections", () => {
  it("keeps the default order when nothing is saved", () => {
    expect(orderDetailsSections([], ["project", "context", "limits"])).toEqual([
      "project",
      "context",
      "limits",
    ]);
  });

  it("puts saved ids first and appends new sections", () => {
    expect(orderDetailsSections(["limits", "project"], ["project", "context", "limits"])).toEqual([
      "limits",
      "project",
      "context",
    ]);
  });

  it("drops saved ids that are not shown or unknown", () => {
    expect(orderDetailsSections(["old", "changes", "context"], ["project", "context"])).toEqual([
      "context",
      "project",
    ]);
  });
});
