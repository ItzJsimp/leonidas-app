import { describe, expect, it } from "@effect/vitest";

import {
  skillDescription,
  skillFieldsProblem,
  skillMarkdown,
  toSkillName,
} from "./skillMarkdown.ts";

const fields = {
  name: "weekly-review",
  does: "Review the week and plan the top 3",
  useWhen: 'Use when the user says "review my week".',
  job: "plan",
  steps: ["List what got done", "", "  Pick the top 3\nfor next week  "],
};

describe("skillMarkdown", () => {
  it("writes frontmatter, a title and numbered steps", () => {
    expect(skillMarkdown(fields)).toBe(
      [
        "---",
        "name: weekly-review",
        'description: "Review the week and plan the top 3. Use when the user says \\"review my week\\"."',
        "metadata:",
        "  job: plan",
        "---",
        "",
        "# Weekly Review",
        "",
        "1. List what got done",
        "2. Pick the top 3 for next week",
        "",
      ].join("\n"),
    );
  });

  it("keeps a line break out of the frontmatter", () => {
    expect(skillMarkdown({ ...fields, does: "One\nTwo", useWhen: "now" })).toContain(
      'description: "One Two. Use when now."',
    );
  });
});

describe("skillDescription", () => {
  it("lowercases a sentence start after Use when, and keeps names", () => {
    expect(skillDescription({ does: "Sort a list", useWhen: "The user asks to sort it" })).toBe(
      "Sort a list. Use when the user asks to sort it.",
    );
    expect(skillDescription({ does: "Plan", useWhen: "Friday afternoon" })).toBe(
      "Plan. Use when Friday afternoon.",
    );
  });
});

describe("skillFieldsProblem", () => {
  it("accepts good fields and names the first problem", () => {
    expect(skillFieldsProblem(fields)).toBeNull();
    expect(skillFieldsProblem({ ...fields, name: "Weekly Review" })).toMatch(/lowercase/);
    expect(skillFieldsProblem({ ...fields, name: "../etc" })).toMatch(/lowercase/);
    expect(skillFieldsProblem({ ...fields, does: " " })).toMatch(/what the skill does/);
    expect(skillFieldsProblem({ ...fields, useWhen: "" })).toMatch(/when to use/);
    expect(skillFieldsProblem({ ...fields, job: "cooking" })).toMatch(/job/);
    expect(skillFieldsProblem({ ...fields, steps: [" "] })).toMatch(/step/);
  });
});

describe("toSkillName", () => {
  it("turns free text into a folder name", () => {
    expect(toSkillName("  Weekly Review!! ")).toBe("weekly-review");
    expect(toSkillName("Ünïcode & more")).toBe("n-code-more");
  });
});
