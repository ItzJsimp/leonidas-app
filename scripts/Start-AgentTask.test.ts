import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import { describe, expect, it } from "vite-plus/test";

const script = NodePath.join(import.meta.dirname, "Start-AgentTask.ps1");
const hasPwsh = NodeChildProcess.spawnSync("pwsh", ["-v"]).status === 0;

describe.skipIf(!hasPwsh)("Start-AgentTask -Card", () => {
  it("accepts the task board id of an existing card", { timeout: 60_000 }, () => {
    const aios = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "start-agent-task-"));
    try {
      const repo = NodePath.join(aios, "projects", "app");
      NodeFS.mkdirSync(repo, { recursive: true });
      NodeFS.mkdirSync(NodePath.join(aios, "tasks"));
      NodeFS.writeFileSync(NodePath.join(aios, "AGENTS.md"), "");
      NodeFS.writeFileSync(NodePath.join(aios, "tasks", "fix-it.md"), "");
      NodeChildProcess.execFileSync("git", ["init", "-q"], { cwd: repo });
      const claim = (task: string, card: string) =>
        NodeChildProcess.spawnSync(
          "pwsh",
          ["-NoProfile", "-File", script, "-Task", task, "-Card", card, "-NoWorktree"],
          { cwd: repo, encoding: "utf8" },
        );

      expect(claim("one", "task-fix-it").stdout).toContain("claimed: one");
      expect(claim("two", "task-missing").status).toBe(1);
    } finally {
      NodeFS.rmSync(aios, { recursive: true, force: true });
    }
  });
});
