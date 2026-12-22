// @effect-diagnostics nodeBuiltinImport:off - The test runs the PowerShell check on a temp repo.
import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import { describe, expect, it } from "vite-plus/test";

const SCRIPT = NodePath.resolve(
  import.meta.dirname,
  "../.agents/skills/performance-gate/scripts/Measure-ChangeFootprint.ps1",
);
const hasPwsh = NodeChildProcess.spawnSync("pwsh", ["-v"]).status === 0;

/** The debug-leftovers count for one new line in a fresh repo. */
function leftovers(line: string): string {
  const repo = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "footprint-"));
  try {
    const git = (...args: string[]) =>
      NodeChildProcess.execFileSync("git", ["-C", repo, ...args], { stdio: "ignore" });
    git("init");
    git("config", "user.email", "test@example.com");
    git("config", "user.name", "Test");
    NodeFS.writeFileSync(NodePath.join(repo, "a.ts"), "\n");
    git("add", "a.ts");
    git("commit", "-m", "start");
    NodeFS.appendFileSync(NodePath.join(repo, "a.ts"), `${line}\n`);
    const out = NodeChildProcess.spawnSync("pwsh", ["-NoProfile", "-File", SCRIPT, "-Repo", repo], {
      encoding: "utf8",
    }).stdout;
    return /debug-leftovers\s+(\d+)/.exec(out)?.[1] ?? out;
  } finally {
    NodeFS.rmSync(repo, { recursive: true, force: true });
  }
}

describe.skipIf(!hasPwsh)("change footprint debug leftovers", { timeout: 60_000 }, () => {
  it.each(["const id = PlanId.make(`plan:mcp-todo:${command.threadId}`);", 'const kind = "todo";'])(
    "ignores todo inside an identifier: %s",
    (line) => {
      expect(leftovers(line)).toBe("0");
    },
  );

  it.each(["// TODO: fix", "# TODO later", "console.log(1);", "debugger;"])("flags %s", (line) => {
    expect(leftovers(line)).toBe("1");
  });
});
