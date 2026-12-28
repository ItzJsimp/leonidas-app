// @effect-diagnostics nodeBuiltinImport:off - a plain promise writer, run through Effect.tryPromise
import * as NodeFSP from "node:fs/promises";
import * as NodePath from "node:path";

import { skillFieldsProblem, skillMarkdown } from "@t3tools/shared/skillMarkdown";

export interface SkillSaveProvider {
  readonly driver: string;
  readonly enabled: boolean;
  readonly skills: ReadonlyArray<{ readonly path: string; readonly scope?: string | undefined }>;
  readonly runtimePaths?: { readonly homePath: string } | undefined;
}

/** The `skills` folder that holds a user skill, or null for plugin skills and odd paths. */
function userSkillsFolder(skill: { readonly path: string; readonly scope?: string | undefined }) {
  if (skill.scope !== "user" || /[\\/]plugins[\\/]/i.test(skill.path)) return null;
  return /^(.*[\\/]skills)[\\/][^\\/]+[\\/]SKILL\.md$/i.exec(skill.path)?.[1] ?? null;
}

/** The folder most of an engine's user skills sit in: it follows a per-account config folder. */
function knownUserFolder(provider: SkillSaveProvider): string | null {
  const counts = new Map<string, number>();
  for (const skill of provider.skills) {
    const folder = userSkillsFolder(skill);
    if (folder) counts.set(folder, (counts.get(folder) ?? 0) + 1);
  }
  return [...counts].toSorted((a, b) => b[1] - a[1])[0]?.[0] ?? null;
}

/**
 * The skill folders to write a new skill into: one per connected engine, without repeats.
 * shortcut: only Claude, Codex and Antigravity have known folders; add a driver here when it reads
 * skills from disk.
 */
export function skillSaveFolders(input: {
  readonly scope: "project" | "user";
  readonly cwd: string;
  readonly home: string;
  readonly env: {
    readonly CLAUDE_CONFIG_DIR?: string | undefined;
    readonly CODEX_HOME?: string | undefined;
  };
  readonly providers: ReadonlyArray<SkillSaveProvider>;
}): string[] {
  const folders = new Set<string>();
  for (const provider of input.providers) {
    if (!provider.enabled) continue;
    const folder =
      input.scope === "project"
        ? {
            claudeAgent: NodePath.join(input.cwd, ".claude", "skills"),
            codex: NodePath.join(input.cwd, ".agents", "skills"),
            antigravity: NodePath.join(input.cwd, ".agents", "skills"),
          }[provider.driver]
        : (knownUserFolder(provider) ??
          {
            claudeAgent: NodePath.join(
              input.env.CLAUDE_CONFIG_DIR?.trim() || NodePath.join(input.home, ".claude"),
              "skills",
            ),
            codex: NodePath.join(
              provider.runtimePaths?.homePath ??
                (input.env.CODEX_HOME?.trim() || NodePath.join(input.home, ".codex")),
              "skills",
            ),
            antigravity: NodePath.join(input.home, ".gemini", "config", "skills"),
          }[provider.driver]);
    if (folder) folders.add(NodePath.resolve(folder));
  }
  return [...folders];
}

/**
 * Writes `<folder>/<name>/SKILL.md` into each folder. It checks every folder first and writes
 * nothing when the fields are bad or any folder already has a skill of that name.
 */
export async function writeSkill(
  folders: ReadonlyArray<string>,
  fields: Parameters<typeof skillMarkdown>[0],
): Promise<{ readonly paths: ReadonlyArray<string> } | { readonly problem: string }> {
  const problem = skillFieldsProblem(fields);
  if (problem) return { problem };
  if (folders.length === 0)
    return { problem: "Connect Claude, Codex or Antigravity to save skills." };
  const paths = folders.map((folder) => NodePath.join(folder, fields.name, "SKILL.md"));
  for (const path of paths) {
    const taken = await NodeFSP.stat(NodePath.dirname(path)).then(
      () => true,
      () => false,
    );
    if (taken)
      return {
        problem: `A skill named ${fields.name} already exists in ${NodePath.dirname(NodePath.dirname(path))}.`,
      };
  }
  const text = skillMarkdown(fields);
  for (const path of paths) {
    await NodeFSP.mkdir(NodePath.dirname(path), { recursive: true });
    await NodeFSP.writeFile(path, text, { flag: "wx" });
  }
  return { paths };
}
