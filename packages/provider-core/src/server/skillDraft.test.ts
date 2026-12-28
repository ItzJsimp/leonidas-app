import { describe, expect, it } from "vite-plus/test";

import { buildSkillDraftPrompt, sanitizeSkillDraft } from "./skillDraft.ts";

const draft = {
  name: "weekly-review",
  does: "Review the week.",
  useWhen: "the user says review my week",
  job: "plan",
  steps: ["List what got done", "Pick the top 3"],
};

describe("buildSkillDraftPrompt", () => {
  it("lists the jobs, quotes the request and adds the current draft on a revision", () => {
    const first = buildSkillDraftPrompt({ request: "Every Friday, review my week" });
    expect(first.prompt).toContain(
      "exactly one of build, write, plan, ask, life, business, leonidas",
    );
    expect(first.prompt).toContain('Request: "Every Friday, review my week"');
    expect(first.prompt).not.toContain("Current draft");
    const revision = buildSkillDraftPrompt({ request: "Add a calendar step", currentDraft: draft });
    expect(revision.prompt).toContain('"name":"weekly-review"');
  });
});

describe("sanitizeSkillDraft", () => {
  it("fixes the name, falls back to a known job and drops empty or repeated steps", () => {
    expect(
      sanitizeSkillDraft({
        name: "Weekly Review!",
        does: "  Review\nthe week. ",
        useWhen: "Friday",
        job: "Cooking",
        steps: [
          "Pick the top 3",
          " ",
          "Pick the top 3",
          ...Array.from({ length: 12 }, (_, i) => `Step ${i}`),
        ],
      }),
    ).toEqual({
      name: "weekly-review",
      does: "Review the week.",
      useWhen: "Friday",
      job: "build",
      steps: ["Pick the top 3", ...Array.from({ length: 9 }, (_, i) => `Step ${i}`)],
    });
    expect(sanitizeSkillDraft({ ...draft, name: "!!!", job: " PLAN " })).toMatchObject({
      name: "new-skill",
      job: "plan",
    });
  });
});
