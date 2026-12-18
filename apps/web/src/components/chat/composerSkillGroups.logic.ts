import type { SkillMenuGroup } from "@t3tools/client-runtime/skillMenu";

import type { ComposerCommandItem } from "./ComposerCommandMenu";

type SkillItem = Extract<ComposerCommandItem, { type: "skill" }>;

/**
 * Lays the skill rows of a menu out in the given sections, each row tagged with its section
 * label so the menu can print a header. Other rows (commands, folders) keep their order and come
 * first. A skill that no section holds is left out; typing a query still reaches it.
 */
export function groupSkillItems(
  items: ReadonlyArray<ComposerCommandItem>,
  sectionsFor: (skills: ReadonlyArray<SkillItem["skill"]>) => ReadonlyArray<SkillMenuGroup>,
): ComposerCommandItem[] {
  const skillItems = items.filter((item): item is SkillItem => item.type === "skill");
  if (skillItems.length === 0) return [...items];
  const byName = new Map(skillItems.map((item) => [item.skill.name, item]));
  const grouped = sectionsFor(skillItems.map((item) => item.skill)).flatMap((section) =>
    section.skills.flatMap((skill) => {
      const item = byName.get(skill.name);
      return item ? [{ ...item, group: section.label }] : [];
    }),
  );
  return [...items.filter((item) => item.type !== "skill"), ...grouped];
}
