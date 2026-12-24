// The `prepare` step for Git hooks. A linked worktree shares .git/config with the main checkout, where
// core.hooksPath is already set. `vp config` writes that file again and can fail there, which fails the install.
// So run it only when the hooks are not in place, then drop the unused stubs.
import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";

import { pruneHookStubs } from "./prune-hook-stubs.mjs";

const hooksPath = NodeChildProcess.spawnSync("git", ["config", "core.hooksPath"], {
  encoding: "utf8",
}).stdout?.trim();

if (hooksPath !== ".vite-hooks/_" || !NodeFS.existsSync(".vite-hooks/_/h")) {
  // One command string through the shell: Windows needs it to start vp.cmd.
  const result = NodeChildProcess.spawnSync("vp config --no-agent", {
    stdio: "inherit",
    shell: true,
  });
  if (result.status !== 0) process.exit(result.status ?? 1);
}
pruneHookStubs(".vite-hooks");
