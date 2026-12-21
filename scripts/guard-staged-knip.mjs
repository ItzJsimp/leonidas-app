// Pre-commit guard. Runs the CI knip exports check on the workspaces the commit touches, so an
// unused export fails in seconds here and not after a full merge-queue run.
// The full `vp run knip:check` takes about 60 s; one workspace's exports take about 7 s.
// shortcut: knip reads the working tree, not the staged blobs. Upgrade if partial commits need it.
import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";
import * as NodeURL from "node:url";

const CODE_FILE = /\.(?:[cm]?tsx?)$/;

/** The workspaces the CI exports check covers, read from the `knip:check` script. */
export function knipCheckWorkspaces(knipCheckScript) {
  return [...knipCheckScript.matchAll(/--workspace (\S+)/g)].map((match) => match[1]);
}

/** The checked workspaces that hold at least one staged TypeScript file. */
export function touchedWorkspaces(stagedFiles, workspaces) {
  return workspaces.filter((workspace) =>
    stagedFiles.some((file) => CODE_FILE.test(file) && file.startsWith(`${workspace}/`)),
  );
}

function main() {
  const root = process.cwd();
  // guard-unchecked-commit.mjs already warns when this checkout cannot run checks.
  if (!NodeFS.existsSync(NodePath.join(root, "node_modules", ".bin"))) return;
  const stagedFiles = NodeChildProcess.execFileSync(
    "git",
    ["diff", "--cached", "--name-only", "--diff-filter=ACMR"],
    { encoding: "utf8" },
  )
    .split("\n")
    .filter(Boolean);
  const { scripts } = JSON.parse(NodeFS.readFileSync(NodePath.join(root, "package.json"), "utf8"));
  const workspaces = touchedWorkspaces(stagedFiles, knipCheckWorkspaces(scripts["knip:check"]));
  if (workspaces.length === 0) return;
  const args = ["exec", "knip", ...workspaces.flatMap((workspace) => ["--workspace", workspace])];
  args.push("--include", "exports", "--preprocessor", "./scripts/knip-schemas.ts");
  args.push("--no-config-hints");
  // The hook puts node_modules/.bin on PATH; the shell finds vp or vp.cmd there.
  const result = NodeChildProcess.spawnSync("vp", args, { encoding: "utf8", shell: true });
  if (result.status === 0) return;
  console.error(
    [
      "",
      `Commit blocked: knip found unused exports in ${workspaces.join(", ")}.`,
      `${result.stdout}${result.stderr}`.trim(),
      "Fix: remove the export keyword, or use the export. The merge queue runs the same check.",
      "",
    ].join("\n"),
  );
  process.exitCode = 1;
}

if (process.argv[1] === NodeURL.fileURLToPath(import.meta.url)) main();
