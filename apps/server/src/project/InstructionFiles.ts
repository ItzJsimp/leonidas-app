// @effect-diagnostics nodeBuiltinImport:off - small pure path rules plus plain file reads
import * as NodeFSP from "node:fs/promises";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";

import type { InstructionFileKind } from "@t3tools/contracts";

const KINDS: ReadonlyArray<InstructionFileKind> = ["shared", "local", "personal"];

export interface InstructionFileTarget {
  readonly path: string;
  /** Short name for display. */
  readonly fileName: string;
}

export interface InstructionFileScope {
  /** Driver id of the thread's provider instance, such as `claudeAgent` or `codex`. */
  readonly driver: string;
  readonly workspaceRoot: string;
  /** Config home of the provider instance. Empty falls back to the provider default. */
  readonly providerHome: string;
  readonly homeDir?: string;
}

const tilde = (full: string, homeDir: string) =>
  full.startsWith(homeDir + NodePath.sep)
    ? "~" + full.slice(homeDir.length).replaceAll("\\", "/")
    : full;

/**
 * Maps a kind to a file. The only input a client controls is the kind, so no client text
 * reaches a path. Returns null when the provider has no file of that kind.
 */
export function resolveInstructionFile(
  scope: InstructionFileScope,
  kind: InstructionFileKind,
): InstructionFileTarget | null {
  const homeDir = scope.homeDir ?? NodeOS.homedir();
  const claude = scope.driver === "claudeAgent";
  const codex = scope.driver === "codex";
  const projectFile = (name: string): InstructionFileTarget => ({
    path: NodePath.join(scope.workspaceRoot, name),
    fileName: name,
  });
  if (kind === "shared") return projectFile(claude ? "CLAUDE.md" : "AGENTS.md");
  if (kind === "local") return claude ? projectFile("CLAUDE.local.md") : null;
  if (kind !== "personal" || (!claude && !codex)) return null;
  const home = scope.providerHome.trim()
    ? NodePath.resolve(scope.providerHome)
    : NodePath.join(homeDir, claude ? ".claude" : ".codex");
  const full = NodePath.join(home, claude ? "CLAUDE.md" : "AGENTS.md");
  return { path: full, fileName: tilde(full, homeDir) };
}

/** Keeps the line endings the file already uses. An editor field always returns `\n`. */
export function matchLineEndings(existing: string, next: string): string {
  const plain = next.replaceAll("\r\n", "\n");
  return existing.includes("\r\n") ? plain.replaceAll("\n", "\r\n") : plain;
}

export async function readInstructionFile(
  target: InstructionFileTarget,
): Promise<{ contents: string; exists: boolean }> {
  try {
    return { contents: await NodeFSP.readFile(target.path, "utf8"), exists: true };
  } catch (cause) {
    if ((cause as NodeJS.ErrnoException).code === "ENOENT") return { contents: "", exists: false };
    throw cause;
  }
}

export async function writeInstructionFile(
  target: InstructionFileTarget,
  contents: string,
): Promise<void> {
  const { contents: existing } = await readInstructionFile(target);
  await NodeFSP.mkdir(NodePath.dirname(target.path), { recursive: true });
  await NodeFSP.writeFile(target.path, matchLineEndings(existing, contents), "utf8");
}

/** Names of the other instruction files of this provider that exist. */
export async function listAlsoLoads(
  scope: InstructionFileScope,
  current: InstructionFileKind,
): Promise<ReadonlyArray<string>> {
  const names: string[] = [];
  for (const kind of KINDS) {
    const target = kind === current ? null : resolveInstructionFile(scope, kind);
    if (target && (await readInstructionFile(target)).exists) names.push(target.fileName);
  }
  return names;
}
