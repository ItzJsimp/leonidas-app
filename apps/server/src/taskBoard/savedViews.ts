// @effect-diagnostics nodeBuiltinImport:off - synchronous node APIs are used on purpose in this file.
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";

import type { TaskBoardSavedView } from "@t3tools/contracts";

// One file per member inside the AIOS folder, so the views follow the folder to every device.
const DIR = NodePath.join(".leonidas", "views");

// shortcut: two members whose names differ only in symbols share a file, give each a hash if that matters.
const fileFor = (root: string, member: string) =>
  NodePath.join(
    root,
    DIR,
    `${member
      .normalize("NFKC")
      .toLowerCase()
      .replace(/[^\p{L}\p{N}_-]+/gu, "-")
      .slice(0, 80)}.json`,
  );

const isView = (value: unknown): value is TaskBoardSavedView => {
  const item = value as Record<string, unknown> | null;
  return (
    typeof item === "object" &&
    item !== null &&
    typeof item.id === "string" &&
    typeof item.name === "string" &&
    typeof item.prefs === "string"
  );
};

/** The member's saved views. A missing or damaged file reads as no views. */
export function readSavedViews(root: string, member: string): ReadonlyArray<TaskBoardSavedView> {
  try {
    const parsed: unknown = JSON.parse(NodeFS.readFileSync(fileFor(root, member), "utf8"));
    return Array.isArray(parsed) ? parsed.filter(isView) : [];
  } catch {
    return [];
  }
}

/** Replaces the member's views. Writes beside the file, then renames, so a reader never sees half a list. */
export function writeSavedViews(
  root: string,
  member: string,
  views: ReadonlyArray<TaskBoardSavedView>,
): void {
  const file = fileFor(root, member);
  NodeFS.mkdirSync(NodePath.dirname(file), { recursive: true });
  const temp = `${file}.${process.pid}.tmp`;
  NodeFS.writeFileSync(temp, `${JSON.stringify(views, null, 2)}\n`, "utf8");
  NodeFS.renameSync(temp, file);
}
