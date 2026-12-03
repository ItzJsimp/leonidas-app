// @effect-diagnostics nodeBuiltinImport:off - moves card files on disk, like aiosFolders.
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";

import { parseFrontmatter } from "./aiosCards.ts";

/**
 * One-time move of cards the app kept in its own board (before new cards went to the AIOS
 * `tasks/` folder) into that folder. Agent-run records stay native. The plan is pure reading;
 * only `applyNativeMove` writes.
 */
export interface NativeMoveOptions {
  /** The app's native board folder: it holds `tasks/`. */
  readonly nativeRoot: string;
  readonly aiosRoot: string;
  /** Rewrites a card's `project:` before the move, for example `leonidas-code` to `leonidas-app`. */
  readonly slugMap?: Readonly<Record<string, string>>;
}

export interface NativeMoveItem {
  readonly file: string;
  readonly id: string;
  readonly fromSlug: string;
  readonly toSlug: string;
}

export type NativeSkipReason =
  | "not_task_kind"
  | "no_project"
  | "unknown_project"
  | "target_exists"
  | "unreadable";

export interface NativeMovePlan {
  readonly moves: ReadonlyArray<NativeMoveItem>;
  readonly skipped: ReadonlyArray<{
    readonly file: string;
    readonly reason: NativeSkipReason;
    readonly slug?: string;
  }>;
}

const scalar = (value: string | ReadonlyArray<string> | undefined): string =>
  typeof value === "string" ? value.trim() : "";

const isProjectFolder = (aiosRoot: string, slug: string) => {
  try {
    return (
      slug !== "" &&
      !/[\\/]/.test(slug) &&
      slug !== "." &&
      slug !== ".." &&
      NodeFS.statSync(NodePath.join(aiosRoot, "projects", slug)).isDirectory()
    );
  } catch {
    return false;
  }
};

export function planNativeMove(options: NativeMoveOptions): NativeMovePlan {
  const nativeTasks = NodePath.join(options.nativeRoot, "tasks");
  const aiosTasks = NodePath.join(options.aiosRoot, "tasks");
  const moves: NativeMoveItem[] = [];
  const skipped: Array<NativeMovePlan["skipped"][number]> = [];
  let files: string[];
  try {
    files = NodeFS.readdirSync(nativeTasks).filter((name) => name.endsWith(".md"));
  } catch {
    return { moves, skipped };
  }
  for (const file of files.toSorted()) {
    let fields: Record<string, string | ReadonlyArray<string>> | undefined;
    try {
      fields = parseFrontmatter(
        NodeFS.readFileSync(NodePath.join(nativeTasks, file), "utf8"),
      )?.fields;
    } catch {
      fields = undefined;
    }
    if (!fields || scalar(fields.id) === "") {
      skipped.push({ file, reason: "unreadable" });
      continue;
    }
    const kind = scalar(fields.kind);
    if (kind !== "" && kind !== "task") {
      skipped.push({ file, reason: "not_task_kind" });
      continue;
    }
    const fromSlug = scalar(fields.project).toLowerCase();
    if (fromSlug === "") {
      skipped.push({ file, reason: "no_project" });
      continue;
    }
    const toSlug = options.slugMap?.[fromSlug] ?? fromSlug;
    if (!isProjectFolder(options.aiosRoot, toSlug)) {
      skipped.push({ file, reason: "unknown_project", slug: fromSlug });
      continue;
    }
    if (NodeFS.existsSync(NodePath.join(aiosTasks, file))) {
      skipped.push({ file, reason: "target_exists" });
      continue;
    }
    moves.push({ file, id: scalar(fields.id), fromSlug, toSlug });
  }
  return { moves, skipped };
}

const rewriteProject = (raw: string, from: string, to: string): string => {
  if (from === to) return raw;
  const end = raw.indexOf("\n---", 4);
  if (end < 0) return raw;
  const header = raw.slice(0, end).replace(/^project:.*$/m, `project: "${to}"`);
  return header + raw.slice(end);
};

/** Copies each planned card into the AIOS `tasks/` folder without overwriting, then removes the native copy. */
export function applyNativeMove(
  options: NativeMoveOptions,
  plan: NativeMovePlan,
): { readonly moved: number } {
  const nativeTasks = NodePath.join(options.nativeRoot, "tasks");
  const aiosTasks = NodePath.join(options.aiosRoot, "tasks");
  NodeFS.mkdirSync(aiosTasks, { recursive: true });
  let moved = 0;
  for (const item of plan.moves) {
    const source = NodePath.join(nativeTasks, item.file);
    const raw = NodeFS.readFileSync(source, "utf8");
    NodeFS.writeFileSync(
      NodePath.join(aiosTasks, item.file),
      rewriteProject(raw, item.fromSlug, item.toSlug),
      { flag: "wx" },
    );
    NodeFS.rmSync(source);
    moved += 1;
  }
  return { moved };
}
