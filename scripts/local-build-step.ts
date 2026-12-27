// @effect-diagnostics nodeBuiltinImport:off globalConsole:off - Git hooks run this with Node built-ins only.
// Tells an agent the next step to get its branch into the owner's local build. Silent when local builds are off.
// The commit hook runs it for every engine. Hook-PushCompleteSignal.ps1 runs it after a push: node <this> <branch>.
// The full rule: .agents/rules/local-build.md.
import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import * as NodeURL from "node:url";

const RUN = "pwsh -NoProfile -File scripts/Set-LocalChange.ps1";

interface Change {
  readonly id: string;
  readonly branch: string;
  readonly sha: string;
}

/** The next step for `branch`, or null. `tip` is its commit, when the caller knows it. */
export function localBuildStep(input: {
  readonly branch: string;
  readonly tip?: string | undefined;
  readonly stateDir: string;
}): string | null {
  const { branch, tip, stateDir } = input;
  const root = NodePath.join(stateDir, "local-runtime");
  if (!branch || branch === "main" || !NodeFS.existsSync(NodePath.join(root, "enabled")))
    return null;
  const change = readChanges(NodePath.join(root, "changes")).find((c) => c.branch === branch);
  if (!change) {
    const task = branch.replace(/^task\//, "");
    return `LOCAL BUILD: the owner does not have ${branch} in the app yet. A pull request does not put it there. When the work is done and its checks pass: 1) show what changed, 2) ask with your question tool: Approve or Change it, 3) after a yes run: ${RUN} -Action Approve -Branch ${branch} -Task ${task}. Rule: .agents/rules/local-build.md`;
  }
  if (change.sha === tip) return null;
  return `LOCAL BUILD: the owner approved ${branch} at ${change.sha.slice(0, 7)}. Newer commits are not in the app. A fix that keeps what the owner approved: run ${RUN} -Action Update -Id ${change.id}. Anything else: ask the owner again first. Rule: .agents/rules/local-build.md`;
}

function readChanges(dir: string): ReadonlyArray<Change> {
  try {
    return NodeFS.readdirSync(dir)
      .filter((name) => name.endsWith(".json"))
      .map((name) => JSON.parse(NodeFS.readFileSync(NodePath.join(dir, name), "utf8")) as Change);
  } catch {
    return [];
  }
}

if (
  process.argv[1] &&
  NodePath.resolve(process.argv[1]) === NodeURL.fileURLToPath(import.meta.url)
) {
  try {
    const git = (...args: string[]) =>
      NodeChildProcess.execFileSync("git", args, { encoding: "utf8", stdio: "pipe" }).trim();
    const pushed = process.argv[2];
    const step = localBuildStep({
      branch: pushed ?? git("branch", "--show-current"),
      tip: pushed === undefined ? undefined : git("rev-parse", `refs/heads/${pushed}`),
      stateDir: NodePath.join(
        process.env.T3CODE_HOME || NodePath.join(NodeOS.homedir(), ".t3"),
        "userdata",
      ),
    });
    if (step) console.log(step);
  } catch {
    // A reminder must never block a commit or a push.
  }
}
