// @effect-diagnostics nodeBuiltinImport:off - small synchronous state files are read with Node.
import * as NodeFS from "node:fs";

/**
 * Copies a state file that did not parse to `<file>.damaged`, so the next save cannot erase what
 * the user had. A missing file has nothing to keep, and a failed copy never stops the read.
 */
export function keepDamagedCopy(file: string): void {
  try {
    NodeFS.copyFileSync(file, `${file}.damaged`);
  } catch {
    // No file, or a folder that cannot be written.
  }
}
