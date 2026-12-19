import { describe, expect, it } from "vite-plus/test";

import {
  allowSkillMessage,
  dedupeSkillUses,
  describeSkillUses,
  splitSkillAnnouncements,
  stopSkillMessage,
} from "./assistantSkillUses.logic";

const known = new Set(["grill-me", "pr", "review-two-axis"]);

describe("splitSkillAnnouncements", () => {
  it("takes a leading announcement off the text", () => {
    const result = splitSkillAnnouncements(
      "Using grill-me: Sharpen the plan before building\n\nTwo decisions are open.",
      known,
      false,
    );
    expect(result.uses).toEqual([{ name: "grill-me", reason: "Sharpen the plan before building" }]);
    expect(result.text).toBe("Two decisions are open.");
  });

  it("takes several leading announcements", () => {
    const result = splitSkillAnnouncements(
      "Using review-two-axis: Check the diff\nUsing pr: Write the PR text\nThe diff matches the spec.",
      known,
      false,
    );
    expect(result.uses.map((use) => use.name)).toEqual(["review-two-axis", "pr"]);
    expect(result.text).toBe("The diff matches the spec.");
  });

  it("leaves text alone when the skill is not one the user has", () => {
    const text = "Using made-up-skill: invented\nHello";
    expect(splitSkillAnnouncements(text, known, false)).toEqual({ text, uses: [] });
  });

  it("leaves an announcement in the middle of a reply alone", () => {
    const text = "Here is the plan.\nUsing grill-me: later line";
    expect(splitSkillAnnouncements(text, known, false)).toEqual({ text, uses: [] });
  });

  it("keeps a line that is still being typed", () => {
    const text = "Using grill-me: Sharpen the pl";
    expect(splitSkillAnnouncements(text, known, true)).toEqual({ text, uses: [] });
    expect(splitSkillAnnouncements(`${text}\n`, known, true).uses).toHaveLength(1);
  });

  it("accepts a name in backticks and cuts a very long reason", () => {
    const result = splitSkillAnnouncements(`Using \`pr\`: ${"x".repeat(400)}\nDone.`, known, false);
    expect(result.uses[0]?.name).toBe("pr");
    expect(result.uses[0]?.reason).toHaveLength(240);
  });
});

describe("skill use words", () => {
  it("describes one skill with its reason and many by count", () => {
    expect(describeSkillUses([{ name: "pr", reason: "Write the PR text" }])).toBe(
      "Used pr · Write the PR text",
    );
    expect(describeSkillUses([{ name: "pr", reason: "" }])).toBe("Used pr");
    expect(
      describeSkillUses([
        { name: "pr", reason: "a" },
        { name: "tdd", reason: "b" },
      ]),
    ).toBe("Used 2 skills");
  });

  it("keeps one use per skill", () => {
    expect(
      dedupeSkillUses([
        { name: "pr", reason: "first" },
        { name: "PR", reason: "second" },
      ]),
    ).toEqual([{ name: "pr", reason: "first" }]);
  });

  it("asks and allows in plain words", () => {
    expect(stopSkillMessage("pr")).toBe("Do not use the pr skill in this chat.");
    expect(allowSkillMessage("pr")).toBe("You may use the pr skill again in this chat.");
  });
});
