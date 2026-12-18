import type { ServerProviderSkill } from "@t3tools/contracts";
import { describe, expect, it } from "vite-plus/test";

import {
  buildSkillMenuSections,
  groupSkillsForMenu,
  nextSkillMenuView,
  pickLeadSkills,
} from "./skillMenu.ts";

const skill = (name: string, extra: Partial<ServerProviderSkill> = {}): ServerProviderSkill => ({
  name,
  path: `/skills/${name}/SKILL.md`,
  enabled: true,
  ...extra,
});

const SKILLS = [
  skill("to-spec", { job: "plan", flow: "spec" }),
  skill("grilling", { job: "plan", flow: "sharpen" }),
  skill("implement", { job: "build", flow: "build" }),
  skill("technical-writing", { job: "write" }),
  skill("my-project-skill"),
];

const ids = (groups: ReturnType<typeof groupSkillsForMenu>) =>
  groups.map((group) => [group.id, group.skills.map((s) => s.name)]);

describe("groupSkillsForMenu", () => {
  it("groups by job in menu order and puts untagged skills last", () => {
    expect(ids(groupSkillsForMenu(SKILLS, "job"))).toEqual([
      ["build", ["implement"]],
      ["write", ["technical-writing"]],
      ["plan", ["grilling", "to-spec"]],
      ["other", ["my-project-skill"]],
    ]);
  });

  it("lists flow steps in main-flow order and leaves out skills that are no step", () => {
    expect(ids(groupSkillsForMenu(SKILLS, "flow"))).toEqual([
      ["sharpen", ["grilling"]],
      ["spec", ["to-spec"]],
      ["build", ["implement"]],
    ]);
  });

  it("leads the used view with starred, then recent, then the rest", () => {
    const groups = groupSkillsForMenu(SKILLS, "used", {
      starred: ["implement", "gone"],
      recent: ["implement", "to-spec"],
    });
    expect(ids(groups)).toEqual([
      ["starred", ["implement"]],
      ["recent", ["to-spec"]],
      ["all", ["grilling", "my-project-skill", "technical-writing"]],
    ]);
  });

  it("lists every skill once in A to Z", () => {
    expect(groupSkillsForMenu(SKILLS, "az")[0]?.skills.map((s) => s.name)).toEqual([
      "grilling",
      "implement",
      "my-project-skill",
      "technical-writing",
      "to-spec",
    ]);
  });
});

describe("nextSkillMenuView", () => {
  it("steps through the views and wraps back to the first", () => {
    expect(nextSkillMenuView("job")).toBe("flow");
    expect(nextSkillMenuView("flow")).toBe("used");
    expect(nextSkillMenuView("used")).toBe("az");
    expect(nextSkillMenuView("az")).toBe("job");
  });
});

describe("pickLeadSkills", () => {
  it("caps starred and recent together and skips repeats", () => {
    const lead = pickLeadSkills(SKILLS, ["grilling", "implement"], ["implement", "to-spec"], 3);
    expect(lead.starred.map((s) => s.name)).toEqual(["grilling", "implement"]);
    expect(lead.recent.map((s) => s.name)).toEqual(["to-spec"]);
  });
});

describe("buildSkillMenuSections", () => {
  const usage = { starred: ["implement"], recent: ["to-spec"] };

  it("leads with starred and recent, then the view groups", () => {
    expect(ids(buildSkillMenuSections(SKILLS, "job", usage)).map(([id]) => id)).toEqual([
      "starred",
      "recent",
      "build",
      "write",
      "plan",
      "other",
    ]);
  });

  it("drops led skills from the groups when asked, so each skill shows once", () => {
    const names = buildSkillMenuSections(SKILLS, "job", usage, true).flatMap((group) =>
      group.skills.map((s) => s.name),
    );
    expect(names).toEqual([
      "implement",
      "to-spec",
      "technical-writing",
      "grilling",
      "my-project-skill",
    ]);
  });

  it("returns the used view as it is", () => {
    expect(buildSkillMenuSections(SKILLS, "used", usage)).toEqual(
      groupSkillsForMenu(SKILLS, "used", usage),
    );
  });
});
