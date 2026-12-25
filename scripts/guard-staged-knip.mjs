// Pre-commit guard. Runs the CI knip exports check on the workspaces the commit touches, so an
// unused export fails in seconds here and not after a full merge-queue run.
// One workspace takes about 20 s, so knip runs only when a staged change can leave an export unused:
// see mayLeaveUnusedExport. The merge queue and CI still run the full `vp run knip:check` each time.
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

const IDENTIFIER = /[A-Za-z_$][\w$]*/g;
const EXPORTED_NAME =
  /\bexport\s+(?:default\s+)?(?:declare\s+)?(?:abstract\s+)?(?:async\s+)?(?:const|let|var|function\*?|class|type|interface|enum|namespace)\s+([A-Za-z_$][\w$]*)/g;
const EXPORT_LIST = /\bexport\s*(?:type\s*)?[{*]/;
const identifiers = (text) => new Set(text.match(IDENTIFIER) ?? []);

/**
 * The names a staged file exports for the first time, or no longer mentions. Only these can become an
 * unused export. Null when the change adds an export list, which this reader does not parse.
 * `after` is the full staged text of the file.
 */
export function touchedNames({ added, removed, after }) {
  if (EXPORT_LIST.test(added)) return null;
  const names = new Set([...added.matchAll(EXPORTED_NAME)].map((match) => match[1]));
  const kept = identifiers(after);
  for (const name of identifiers(removed)) if (!kept.has(name)) names.add(name);
  return names;
}

/**
 * True when one of the names is exported and only one file mentions it.
 * shortcut: a same-name mention in an unrelated file hides an unused export; the merge queue finds it.
 * `lines` is `git grep` output as `file:line text`.
 */
export function mayLeaveUnusedExport(names, lines) {
  const files = new Map();
  const exported = new Set();
  for (const line of lines) {
    const split = line.indexOf(":");
    const text = line.slice(split + 1);
    for (const name of identifiers(text)) {
      if (names.has(name))
        files.set(name, (files.get(name) ?? new Set()).add(line.slice(0, split)));
    }
    if (EXPORT_LIST.test(text)) for (const name of identifiers(text)) exported.add(name);
    for (const match of text.matchAll(EXPORTED_NAME)) exported.add(match[1]);
  }
  return [...names].some((name) => exported.has(name) && files.get(name)?.size === 1);
}

const git = (args, input) =>
  NodeChildProcess.execFileSync("git", args, {
    encoding: "utf8",
    input,
    maxBuffer: 256 * 1024 * 1024,
  });

/** False only when the staged diff proves that knip has nothing new to find. */
function needsKnip(stagedFiles) {
  const names = new Set();
  for (const file of stagedFiles.filter((name) => CODE_FILE.test(name))) {
    const lines = git(["diff", "--cached", "-U0", "--no-color", "--", file]).split("\n");
    const side = (sign) =>
      lines
        .filter((line) => line.startsWith(sign) && !line.startsWith(sign.repeat(3)))
        .map((line) => line.slice(1))
        .join("\n");
    const touched = touchedNames({
      added: side("+"),
      removed: side("-"),
      after: git(["show", `:${file}`]),
    });
    if (touched === null) return true;
    for (const name of touched) names.add(name);
  }
  if (names.size === 0) return false;
  // `git grep` slows down with each name: 5 take 1 s and 25 take over 40 s. Knip takes 20 s.
  if (names.size > 5) return true;
  try {
    const grep = ["grep", "--cached", "-I", "--full-name", "--no-color", "-w", "-F", "-f", "-"];
    const lines = git([...grep, "--", "*.ts", "*.tsx", "*.mts", "*.cts"], [...names].join("\n"));
    return mayLeaveUnusedExport(names, lines.split("\n"));
  } catch (error) {
    // Exit 1 means no line holds a name. Any other failure falls back to knip.
    return error.status !== 1;
  }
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
  if (workspaces.length === 0 || !needsKnip(stagedFiles)) return;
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
