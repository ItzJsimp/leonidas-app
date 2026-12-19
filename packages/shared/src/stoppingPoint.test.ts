import { describe, expect, it } from "vite-plus/test";

import {
  dropStoppingPoint,
  readStoppingPoint,
  STOPPING_POINT_MAX,
  withStoppingPoint,
} from "./stoppingPoint.ts";

const card = "## Done when\n\n- [ ] a\n\n## Activity\n\n- 2026-12-18 Jake: made\n";

describe("stoppingPoint", () => {
  it("adds the section above Activity", () => {
    const next = withStoppingPoint(card, "Next: wire the button.");
    expect(next.indexOf("## Stopping point")).toBeLessThan(next.indexOf("## Activity"));
    expect(readStoppingPoint(next)).toBe("Next: wire the button.");
  });

  it("replaces the old text and keeps the other sections", () => {
    const once = withStoppingPoint(card, "first");
    const twice = withStoppingPoint(once, "second");
    expect(readStoppingPoint(twice)).toBe("second");
    expect(twice.match(/## Stopping point/g)).toHaveLength(1);
    expect(twice).toContain("- [ ] a");
    expect(twice).toContain("Jake: made");
  });

  it("adds the section at the end when the card has no Activity", () => {
    expect(readStoppingPoint(withStoppingPoint("Body only.", "x"))).toBe("x");
  });

  it("cuts a long text and returns null when there is no section", () => {
    const next = withStoppingPoint(card, "a".repeat(STOPPING_POINT_MAX + 50));
    expect(readStoppingPoint(next)).toHaveLength(STOPPING_POINT_MAX);
    expect(readStoppingPoint(card)).toBeNull();
  });

  it("drops the section for a view that shows it alone", () => {
    const out = dropStoppingPoint(withStoppingPoint(card, "x"));
    expect(out).not.toContain("Stopping point");
    expect(out).toContain("## Activity");
    expect(dropStoppingPoint(card)).toBe(card);
  });
});
