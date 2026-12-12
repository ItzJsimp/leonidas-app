// @effect-diagnostics nodeBuiltinImport:off
import * as NodeChildProcess from "node:child_process";
import * as NodeFSP from "node:fs/promises";
import * as NodePath from "node:path";

import { LEGACY_PROJECT_FILE_NAME, T3_PROJECT_FILE_NAME } from "@t3tools/contracts";

const exists = (filePath: string) =>
  NodeFSP.access(filePath).then(
    () => true,
    () => false,
  );

/** True when git tracks the file. A folder that is not a repo, or no git, reads as untracked. */
export const isTrackedByGit = (root: string, name: string): Promise<boolean> =>
  new Promise((resolve) => {
    NodeChildProcess.execFile(
      "git",
      ["ls-files", "--error-unmatch", "--", name],
      { cwd: root, windowsHide: true, timeout: 5_000 },
      (error) => resolve(error === null),
    );
  });

/**
 * The file name to use for a request of the project file (leonidas.json).
 * - leonidas.json exists: use it (an old t3.json beside it is never touched).
 * - Only t3.json exists and git does not track it: rename it to leonidas.json silently.
 * - Only t3.json exists and git tracks it: keep using t3.json, so teammates on old
 *   versions keep their actions. The user renames it from Settings.
 * Any other request returns unchanged.
 */
export async function resolveProjectFileName(
  root: string,
  requested: string,
  tracked: (root: string, name: string) => Promise<boolean> = isTrackedByGit,
): Promise<string> {
  if (requested.trim() !== T3_PROJECT_FILE_NAME) return requested;
  const current = NodePath.join(root, T3_PROJECT_FILE_NAME);
  const legacy = NodePath.join(root, LEGACY_PROJECT_FILE_NAME);
  if ((await exists(current)) || !(await exists(legacy))) return T3_PROJECT_FILE_NAME;
  if (await tracked(root, LEGACY_PROJECT_FILE_NAME)) return LEGACY_PROJECT_FILE_NAME;
  try {
    await NodeFSP.rename(legacy, current);
    return T3_PROJECT_FILE_NAME;
  } catch {
    // A failed rename must not hide the user's actions: keep reading the old file.
    return LEGACY_PROJECT_FILE_NAME;
  }
}

/** Renames a tracked t3.json to leonidas.json with `git mv`, or a plain rename outside git. */
export async function renameLegacyProjectFile(root: string): Promise<void> {
  const legacy = NodePath.join(root, LEGACY_PROJECT_FILE_NAME);
  const current = NodePath.join(root, T3_PROJECT_FILE_NAME);
  if (!(await exists(legacy)) || (await exists(current))) return;
  if (await isTrackedByGit(root, LEGACY_PROJECT_FILE_NAME)) {
    await new Promise<void>((resolve, reject) => {
      NodeChildProcess.execFile(
        "git",
        ["mv", "--", LEGACY_PROJECT_FILE_NAME, T3_PROJECT_FILE_NAME],
        { cwd: root, windowsHide: true, timeout: 10_000 },
        (error) => (error === null ? resolve() : reject(error)),
      );
    });
    return;
  }
  await NodeFSP.rename(legacy, current);
}
