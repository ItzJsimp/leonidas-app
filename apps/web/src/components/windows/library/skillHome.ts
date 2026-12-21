import type { ServerProvider, ServerProviderSkill } from "@t3tools/contracts";
import { resolveProviderSkillSourceKind } from "@t3tools/client-runtime/providerSkills";
import {
  groupSkillsForMenu,
  SKILL_FLOW_STEPS,
  SKILL_JOB_GROUPS,
} from "@t3tools/client-runtime/skillMenu";

import { searchProviderSkills } from "~/providerSkillSearch";

/** Skill name to the `needs` paths that are missing on this computer. */
export type MissingNeeds = Readonly<Record<string, ReadonlyArray<string>>>;

export interface JobTile {
  readonly id: string;
  readonly label: string;
  readonly skills: ReadonlyArray<ServerProviderSkill>;
  /** The first few skill names, for the tile's second line. */
  readonly names: ReadonlyArray<string>;
}

export interface SkillHome {
  readonly ready: number;
  readonly mine: ReadonlyArray<ServerProviderSkill>;
  readonly needsSetup: number;
  readonly starred: ReadonlyArray<ServerProviderSkill>;
  readonly recent: ReadonlyArray<ServerProviderSkill>;
  readonly jobs: ReadonlyArray<JobTile>;
  readonly total: number;
}

const TILE_NAMES = 3;
const RECENT_LIMIT = 5;

/**
 * A skill the user made, as against one that ships with a pack. Project scope does not count:
 * Claude lists a `.claude/skills` mirror of every repo skill as project skills.
 */
export function isMadeByYou(skill: ServerProviderSkill): boolean {
  return resolveProviderSkillSourceKind(skill) === "personal";
}

/** The first sentence of a description, for a card. */
export function firstSentence(text: string | undefined): string {
  const line = text?.split(/\r?\n/, 1)[0]?.trim() ?? "";
  return /^.*?[.!?](?=\s|$)/.exec(line)?.[0] ?? line;
}

/** The folder whose `needs` a skill checks: the open AIOS folder, else the one the skill sits in. */
export function skillRoot(skill: Pick<ServerProviderSkill, "path">, activeRoot: string | null) {
  if (activeRoot) return activeRoot;
  const match = /^(.*?)[\\/]\.(?:agents|claude)[\\/]skills[\\/]/i.exec(skill.path);
  return match?.[1] ?? skill.path.replace(/[\\/][^\\/]*[\\/][^\\/]*$/, "");
}

const named = (skills: ReadonlyArray<ServerProviderSkill>, names: ReadonlyArray<string>) => {
  const byName = new Map(skills.map((skill) => [skill.name, skill]));
  return names.flatMap((name) => byName.get(name) ?? []);
};

/** What the Library home lists: the usable skills (once each) grouped into its sections. */
export function buildSkillHome(
  allSkills: ReadonlyArray<ServerProviderSkill>,
  prefs: { readonly starred: ReadonlyArray<string>; readonly recent: ReadonlyArray<string> },
  missing: MissingNeeds,
): SkillHome {
  const skills = searchProviderSkills(allSkills, "");
  const needsSetup = skills.filter((skill) => (missing[skill.name]?.length ?? 0) > 0).length;
  return {
    ready: skills.length - needsSetup,
    mine: skills.filter(isMadeByYou),
    needsSetup,
    starred: named(skills, prefs.starred),
    recent: named(skills, prefs.recent).slice(0, RECENT_LIMIT),
    jobs: groupSkillsForMenu(skills, "job").map((group) => ({
      id: group.id,
      label: group.label,
      skills: group.skills,
      names: group.skills.slice(0, TILE_NAMES).map((skill) => skill.name),
    })),
    total: skills.length,
  };
}

/** The plain reason a skill is greyed out, or null when nothing it needs is missing. */
export function missingReason(missing: ReadonlyArray<string> | undefined): string | null {
  const first = missing?.[0];
  if (first === undefined) return null;
  return missing!.length === 1
    ? `Needs ${first}`
    : `Needs ${first} and ${missing!.length - 1} more`;
}

/** The job label of a skill, for breadcrumbs and badges. */
export function jobLabel(skill: Pick<ServerProviderSkill, "job">): string {
  return SKILL_JOB_GROUPS.find(([id]) => id === skill.job)?.[1] ?? "Other";
}

/** The flow step as "Build flow, step 5 of 8", or null when the skill is not a flow step. */
export function flowLabel(skill: Pick<ServerProviderSkill, "flow">): string | null {
  const steps = SKILL_FLOW_STEPS.filter(([id]) => id !== "all");
  const index = steps.findIndex(([id]) => id === skill.flow);
  if (skill.flow === "all") return "Autopilot, every step";
  return index < 0 ? null : `Build flow, step ${index + 1} of ${steps.length}`;
}

/** Rough size of the instructions, matching the composer chip: characters divided by four. */
export function approxTokens(text: string): number {
  return Math.round(text.length / 4);
}

/** "mattpocock/skills" from a GitHub source URL, else the text as it is. */
export function sourceLabel(source: string | undefined): string | null {
  if (!source) return null;
  const match = /github\.com[/:]([\w.-]+\/[\w.-]+)/i.exec(source);
  return match?.[1]?.replace(/\.git$/, "") ?? source;
}

/** How much of the instructions show before the "Full instructions" toggle. */
const PREVIEW_CHARS = 1400;

/** The first part of the instructions, cut at the last paragraph break that fits. */
export function previewText(body: string): { readonly text: string; readonly cut: boolean } {
  if (body.length <= PREVIEW_CHARS) return { text: body, cut: false };
  const head = body.slice(0, PREVIEW_CHARS);
  const paragraph = head.lastIndexOf("\n\n");
  return {
    text: (paragraph > PREVIEW_CHARS / 3 ? head.slice(0, paragraph) : head).trimEnd(),
    cut: true,
  };
}

/**
 * Lower is better. A repo skill leads: `.claude` project copies and `~/.claude` user copies
 * mirror the shipped skills, so a name that has a repo twin is not "made by you".
 */
const SCOPE_RANK = (skill: ServerProviderSkill) => {
  switch (resolveProviderSkillSourceKind(skill)) {
    case "repo":
      return 0;
    case "project":
      return 1;
    case "personal":
      return 2;
    default:
      return 3;
  }
};

const FILLED = ["job", "flow", "category", "source", "approxTokens", "description"] as const;

/**
 * One entry per skill name from every provider and workspace list. Providers disagree: Codex's
 * top-level list has no `job`, its folder lists and Claude's do. The shipped copy leads, and each
 * missing tag is filled from another entry of the same name.
 */
export function mergeProviderSkills(
  providers: ReadonlyArray<Pick<ServerProvider, "skills" | "workspaceSnapshots">>,
): ServerProviderSkill[] {
  const byName = new Map<string, ServerProviderSkill[]>();
  for (const provider of providers) {
    const lists = [provider.skills, ...(provider.workspaceSnapshots ?? []).map((w) => w.skills)];
    for (const skill of lists.flat()) {
      const key = skill.name.trim().toLowerCase();
      byName.set(key, [...(byName.get(key) ?? []), skill]);
    }
  }
  return [...byName.values()].map((entries) => {
    const [lead = entries[0]!, ...rest] = [...entries].sort(
      (a, b) => SCOPE_RANK(a) - SCOPE_RANK(b),
    );
    const fill = Object.fromEntries(
      FILLED.flatMap((key) => {
        const value = lead[key] ?? rest.find((entry) => entry[key] !== undefined)?.[key];
        return lead[key] === undefined && value !== undefined ? [[key, value]] : [];
      }),
    );
    return { ...lead, ...fill };
  });
}
