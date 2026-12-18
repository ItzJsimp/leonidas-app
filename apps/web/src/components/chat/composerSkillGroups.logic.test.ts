import { buildSkillMenuSections } from "@t3tools/client-runtime/skillMenu";
import { describe, expect, it } from "vite-plus/test";

import { groupSkillItems } from "./composerSkillGroups.logic";
import type { ComposerCommandItem } from "./ComposerCommandMenu";

const skillItem = (name: string, job?: string): ComposerCommandItem => ({
  id: `skill:codex:${name}`,
  type: "skill",
  provider: "codex" as never,
  skill: { name, path: `/s/${name}`, enabled: true, ...(job ? { job } : {}) },
  label: name,
  description: name,
});
const command: ComposerCommandItem = {
  id: "slash-command:model",
  type: "slash-command",
  command: "model" as never,
  label: "/model",
  description: "Pick a model",
};

describe("groupSkillItems", () => {
  const items = [skillItem("grilling", "plan"), command, skillItem("implement", "build")];
  const sections = (skills: Parameters<typeof buildSkillMenuSections>[0]) =>
    buildSkillMenuSections(skills, "job", { starred: ["grilling"], recent: [] }, true);

  it("keeps commands first, then lists skills by section with their group label", () => {
    const result = groupSkillItems(items, sections);
    expect(result.map((item) => item.id)).toEqual([
      "slash-command:model",
      "skill:codex:grilling",
      "skill:codex:implement",
    ]);
    expect(result.map((item) => (item.type === "skill" ? item.group : null))).toEqual([
      null,
      "Starred",
      "Build",
    ]);
  });

  it("returns the items unchanged when there are no skills", () => {
    expect(groupSkillItems([command], sections)).toEqual([command]);
  });
});
