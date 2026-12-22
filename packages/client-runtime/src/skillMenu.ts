import type { ServerProviderSkill } from "@t3tools/contracts";

/** The four ways the skills menu can list skills. The default is `job`. */
export type SkillMenuView = "job" | "flow" | "used" | "az";

/** `label` names the view in the picker; `short` fits the small control that shows the current view. */
export const SKILL_MENU_VIEWS: ReadonlyArray<{
  readonly id: SkillMenuView;
  readonly label: string;
  readonly short: string;
}> = [
  { id: "job", label: "By job", short: "By job" },
  { id: "flow", label: "By build flow", short: "By flow" },
  { id: "used", label: "Most used and recent", short: "Recent" },
  { id: "az", label: "A to Z", short: "A to Z" },
];

export const DEFAULT_SKILL_MENU_VIEW: SkillMenuView = "job";

/** The view after this one, wrapping around: what a click on the view button switches to. */
export function nextSkillMenuView(view: SkillMenuView): SkillMenuView {
  const index = SKILL_MENU_VIEWS.findIndex((entry) => entry.id === view);
  return SKILL_MENU_VIEWS[(index + 1) % SKILL_MENU_VIEWS.length]?.id ?? DEFAULT_SKILL_MENU_VIEW;
}

/** At most this many starred and recent skills show before the user types. */
const SKILL_MENU_LEAD_LIMIT = 6;

/** `metadata.job` ids in menu order, with their group names. Build leads: it is the main flow. */
export const SKILL_JOB_GROUPS: ReadonlyArray<readonly [id: string, label: string]> = [
  ["build", "Build"],
  ["write", "Write"],
  ["plan", "Plan"],
  ["ask", "Ask and learn"],
  ["life", "Life"],
  ["business", "Business"],
  ["leonidas", "Leonidas"],
];

/** `metadata.flow` ids in main-flow order. `all` is the autopilot that runs every step. */
export const SKILL_FLOW_STEPS: ReadonlyArray<readonly [id: string, label: string]> = [
  ["sharpen", "1 Sharpen the idea"],
  ["prototype", "2 Try it"],
  ["spec", "3 Write the spec"],
  ["tickets", "4 Split into tickets"],
  ["build", "5 Build"],
  ["verify", "6 Verify"],
  ["review", "7 Review"],
  ["ship", "8 Ship"],
  ["retro", "9 Look back"],
  ["all", "Autopilot"],
];

export interface SkillMenuGroup {
  readonly id: string;
  readonly label: string;
  readonly skills: ReadonlyArray<ServerProviderSkill>;
}

const byName = (left: ServerProviderSkill, right: ServerProviderSkill) =>
  left.name.localeCompare(right.name);

function groupByTag(
  skills: ReadonlyArray<ServerProviderSkill>,
  order: ReadonlyArray<readonly [id: string, label: string]>,
  tagOf: (skill: ServerProviderSkill) => string | undefined,
  untaggedLabel: string | null,
): SkillMenuGroup[] {
  const buckets = new Map<string, ServerProviderSkill[]>(order.map(([id]) => [id, []]));
  const other: ServerProviderSkill[] = [];
  for (const skill of skills) {
    const bucket = buckets.get(tagOf(skill) ?? "");
    if (bucket) bucket.push(skill);
    else other.push(skill);
  }
  const groups = order
    .map(([id, label]) => ({ id, label, skills: [...(buckets.get(id) ?? [])].sort(byName) }))
    .filter((group) => group.skills.length > 0);
  if (untaggedLabel && other.length > 0) {
    groups.push({ id: "other", label: untaggedLabel, skills: [...other].sort(byName) });
  }
  return groups;
}

/** The skills the user starred, then the ones used lately, without repeats, capped at `limit`. */
export function pickLeadSkills(
  skills: ReadonlyArray<ServerProviderSkill>,
  starred: ReadonlyArray<string>,
  recent: ReadonlyArray<string>,
  limit: number = SKILL_MENU_LEAD_LIMIT,
): { readonly starred: ServerProviderSkill[]; readonly recent: ServerProviderSkill[] } {
  const byKey = new Map(skills.map((skill) => [skill.name, skill]));
  const lookup = (names: ReadonlyArray<string>, taken: Set<string>) => {
    const found: ServerProviderSkill[] = [];
    for (const name of names) {
      const skill = byKey.get(name);
      if (skill && !taken.has(name)) {
        taken.add(name);
        found.push(skill);
      }
    }
    return found;
  };
  const taken = new Set<string>();
  const first = lookup(starred, taken).slice(0, limit);
  const second = lookup(recent, taken).slice(0, Math.max(0, limit - first.length));
  return { starred: first, recent: second };
}

/**
 * Groups skills for one view of the menu. `job` and `flow` use the skill's `metadata.job` and
 * `metadata.flow`. `flow` lists only skills that are a flow step, so it holds no "Other" bucket.
 * `used` leads with starred and recent skills, then every other skill in one list.
 */
export function groupSkillsForMenu(
  skills: ReadonlyArray<ServerProviderSkill>,
  view: SkillMenuView,
  usage: { readonly starred: ReadonlyArray<string>; readonly recent: ReadonlyArray<string> } = {
    starred: [],
    recent: [],
  },
): SkillMenuGroup[] {
  switch (view) {
    case "job":
      return groupByTag(skills, SKILL_JOB_GROUPS, (skill) => skill.job, "Other");
    case "flow":
      return groupByTag(
        skills.filter((skill) => skill.flow),
        SKILL_FLOW_STEPS,
        (skill) => skill.flow,
        null,
      );
    case "used": {
      const lead = pickLeadSkills(skills, usage.starred, usage.recent, Number.POSITIVE_INFINITY);
      const used = new Set([...lead.starred, ...lead.recent].map((skill) => skill.name));
      const rest = skills.filter((skill) => !used.has(skill.name)).sort(byName);
      return [
        { id: "starred", label: "Starred", skills: lead.starred },
        { id: "recent", label: "Recent", skills: lead.recent },
        { id: "all", label: "All skills", skills: rest },
      ].filter((group) => group.skills.length > 0);
    }
    case "az":
      return [{ id: "all", label: "A to Z", skills: [...skills].sort(byName) }];
  }
}

/**
 * What the menus list before the user types: starred and recent skills first (the `used` view
 * already holds them), then the view's groups. `dedupe` drops a skill from its group when it
 * already leads, for a menu whose rows need unique ids.
 */
export function buildSkillMenuSections(
  skills: ReadonlyArray<ServerProviderSkill>,
  view: SkillMenuView,
  usage: { readonly starred: ReadonlyArray<string>; readonly recent: ReadonlyArray<string> },
  dedupe = false,
): SkillMenuGroup[] {
  const groups = groupSkillsForMenu(skills, view, usage);
  if (view === "used") return groups;
  const lead = pickLeadSkills(skills, usage.starred, usage.recent);
  const led = new Set([...lead.starred, ...lead.recent].map((skill) => skill.name));
  const rest = dedupe
    ? groups.map((group) => ({ ...group, skills: group.skills.filter((s) => !led.has(s.name)) }))
    : groups;
  return [
    { id: "starred", label: "Starred", skills: lead.starred },
    { id: "recent", label: "Recent", skills: lead.recent },
    ...rest,
  ].filter((group) => group.skills.length > 0);
}
