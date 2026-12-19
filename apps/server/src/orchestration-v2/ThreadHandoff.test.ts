import { describe, expect, it } from "@effect/vitest";

import { HANDOFF_BRIEF_PROMPT, HANDOFF_FIRST_TURN_TEXT, splitBriefReply } from "./ThreadHandoff.ts";

describe("splitBriefReply", () => {
  it("splits at the exact deep-notes heading", () => {
    const { brief, deepNotes } = splitBriefReply(
      "## Goal\nShip it.\n\n## Deep notes\nWe tried X; it failed because Y.\n",
    );
    expect(brief).toBe("## Goal\nShip it.");
    expect(deepNotes).toBe("We tried X; it failed because Y.");
  });

  it("keeps a reply without the heading whole, and ignores a heading inside a line", () => {
    expect(splitBriefReply("## Goal\nSee ## Deep notes later")).toEqual({
      brief: "## Goal\nSee ## Deep notes later",
      deepNotes: null,
    });
    expect(splitBriefReply("## Goal\nx\n## Deep notes\n").deepNotes).toBeNull();
  });

  it("asks for the section and names the recall tool", () => {
    expect(HANDOFF_BRIEF_PROMPT).toContain("\n## Deep notes".slice(1));
    expect(HANDOFF_FIRST_TURN_TEXT).toContain("leo_thread_log_search");
  });
});
