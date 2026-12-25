import { describe, expect, it } from "vite-plus/test";

import { missingBriefParts, parseHelperBrief } from "./helperBrief.ts";

describe("helper brief", () => {
  it("names the headings that are missing", () => {
    expect(missingBriefParts("fix the typo")).toEqual(["Goal", "Context", "Limits", "Done when"]);
    expect(
      missingBriefParts("**Goal**: a\n- Context: b\n## Limits: c\nDone when: the test passes"),
    ).toEqual([]);
  });

  it("reads each part, over more than one line and in bold", () => {
    expect(
      parseHelperBrief(
        "Act as the review sub-agent for this task.\n\n**Goal:** the total is right\nContext: checkout\n- one coupon\nLimits: no price change\n**Done when**: tests pass",
      ),
    ).toEqual({
      intro: "",
      parts: {
        Goal: "the total is right",
        Context: "checkout\n- one coupon",
        Limits: "no price change",
        "Done when": "tests pass",
      },
    });
  });

  it("keeps words that stand above the first heading", () => {
    expect(
      parseHelperBrief("Read this first.\nGoal: a\nContext: b\nLimits: c\nDone when: d")?.intro,
    ).toBe("Read this first.");
  });

  it("leaves a message without a full brief alone", () => {
    expect(parseHelperBrief("Only one coupon counts for each order.")).toBeNull();
    expect(parseHelperBrief("Goal: a\nContext: b\nLimits:\nDone when: d")).toBeNull();
  });
});
