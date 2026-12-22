// @effect-diagnostics nodeBuiltinImport:off - reads the repo library file for real skill names
import * as NodeFS from "node:fs";

import type { ServerProviderSkill } from "@t3tools/contracts";
import { describe, expect, it } from "vite-plus/test";

import {
  approxTokens,
  buildSkillHome,
  flowLabel,
  firstSentence,
  isMadeByYou,
  mergeProviderSkills,
  skillRoot,
  missingReason,
  previewText,
  sourceLabel,
} from "./skillHome";

const skill = (input: Partial<ServerProviderSkill> & Pick<ServerProviderSkill, "name">) =>
  ({
    path: `/skills/${input.name}/SKILL.md`,
    enabled: true,
    ...input,
  }) satisfies ServerProviderSkill;

const SKILLS = [
  skill({ name: "grill-me", job: "plan", flow: "sharpen" }),
  skill({ name: "to-spec", job: "plan", flow: "spec" }),
  skill({ name: "ux-copy", job: "write" }),
  skill({ name: "weekly-review", job: "plan", scope: "user" }),
  skill({ name: "no-job" }),
  skill({ name: "disabled", enabled: false, job: "plan" }),
];

describe("buildSkillHome", () => {
  const home = buildSkillHome(
    SKILLS,
    { starred: ["to-spec", "gone"], recent: ["ux-copy", "grill-me", "to-spec"] },
    { "to-spec": ["scripts/New-Task.ps1"] },
  );

  it("counts ready, made by you and needs setup", () => {
    expect(home.total).toBe(5);
    expect(home.needsSetup).toBe(1);
    expect(home.ready).toBe(4);
    expect(home.mine.map((s) => s.name)).toEqual(["weekly-review"]);
  });
  it("keeps starred and recent in stored order and drops unknown names", () => {
    expect(home.starred.map((s) => s.name)).toEqual(["to-spec"]);
    expect(home.recent.map((s) => s.name)).toEqual(["ux-copy", "grill-me", "to-spec"]);
  });
  it("groups by job with a count source and the first names, and keeps an Other group", () => {
    const plan = home.jobs.find((job) => job.id === "plan");
    expect(plan?.skills).toHaveLength(3);
    expect(plan?.names).toEqual(["grill-me", "to-spec", "weekly-review"]);
    expect(home.jobs.at(-1)?.id).toBe("other");
  });
  it("has empty recent when nothing was used", () => {
    expect(buildSkillHome(SKILLS, { starred: [], recent: [] }, {}).recent).toEqual([]);
  });
});

describe("labels", () => {
  it("counts only user skills as made by you", () => {
    expect(isMadeByYou(skill({ name: "a", scope: "user" }))).toBe(true);
    expect(isMadeByYou(skill({ name: "a", scope: "project" }))).toBe(false);
    expect(isMadeByYou(skill({ name: "a", scope: "repo" }))).toBe(false);
    expect(isMadeByYou(skill({ name: "a" }))).toBe(false);
  });
  it("words the missing reason", () => {
    expect(missingReason(undefined)).toBeNull();
    expect(missingReason([])).toBeNull();
    expect(missingReason(["a.ps1"])).toBe("Needs a.ps1");
    expect(missingReason(["a.ps1", "b.ps1", "c.ps1"])).toBe("Needs a.ps1 and 2 more");
  });
  it("words the flow step, size and source", () => {
    expect(flowLabel({ flow: "build" })).toBe("Build flow, step 5 of 9");
    expect(flowLabel({ flow: undefined })).toBeNull();
    expect(approxTokens("x".repeat(5120))).toBe(1280);
    expect(sourceLabel("https://github.com/mattpocock/skills.git")).toBe("mattpocock/skills");
    expect(sourceLabel(undefined)).toBeNull();
  });
});

describe("previewText", () => {
  it("keeps a short body whole", () => {
    expect(previewText("Short.")).toEqual({ text: "Short.", cut: false });
  });
  it("cuts a long body at a paragraph break", () => {
    const body = `${"a".repeat(1000)}\n\n${"b".repeat(1000)}`;
    expect(previewText(body)).toEqual({ text: "a".repeat(1000), cut: true });
  });
});

const libraryNames = (
  JSON.parse(
    NodeFS.readFileSync(new URL("../../../../../../.agents/library.json", import.meta.url), "utf8"),
  ) as {
    items: { name: string }[];
  }
).items.map((item) => item.name);

describe("mergeProviderSkills", () => {
  const real = ["grill-me", "implement", "plan-my-time"];
  it("uses real library names", () => {
    for (const name of real) expect(libraryNames).toContain(name);
  });
  it("fills the job from another list when the first one has none", () => {
    // Codex lists repo skills without a job; its folder list and Claude's carry it.
    const codex = { skills: real.map((name) => skill({ name, scope: "repo" })) };
    const claude = {
      skills: real.map((name) => skill({ name, scope: "project", job: "plan", flow: "spec" })),
      workspaceSnapshots: [],
    };
    const merged = mergeProviderSkills([codex, claude]);
    expect(merged.map((s) => s.name)).toEqual(real);
    expect(merged.every((s) => s.job === "plan" && s.flow === "spec")).toBe(true);
    expect(merged.every((s) => s.scope === "repo")).toBe(true);
  });
  it("reads workspace snapshot lists, and a repo copy outranks a user mirror", () => {
    const merged = mergeProviderSkills([
      {
        skills: [skill({ name: "grill-me", scope: "repo" })],
        workspaceSnapshots: [
          {
            cwd: "/p",
            checkedAt: "2026-01-01T00:00:00Z",
            slashCommands: [],
            skills: [skill({ name: "Grill-Me", scope: "user", job: "plan" })],
          },
        ],
      },
    ]);
    expect(merged).toHaveLength(1);
    expect(merged[0]).toMatchObject({ scope: "repo", job: "plan" });
  });
});

describe("home helpers", () => {
  it("takes the first sentence", () => {
    expect(firstSentence("Plan a week. Use when asked.\nMore")).toBe("Plan a week.");
    expect(firstSentence("No full stop")).toBe("No full stop");
    expect(firstSentence(undefined)).toBe("");
  });
  it("finds the folder a skill belongs to when no AIOS folder is open", () => {
    expect(skillRoot({ path: "C:\\aios\\.agents\\skills\\a\\SKILL.md" }, null)).toBe("C:\\aios");
    expect(skillRoot({ path: "C:\\u\\.claude\\skills\\a\\SKILL.md" }, "D:\\root")).toBe("D:\\root");
  });
});
