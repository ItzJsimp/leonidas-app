// PreToolUse guard for agents (Claude and Codex). Enforces four text rules in AGENTS.md:
//   1. Never kill by pattern (pkill, killall, taskkill /IM, Stop-Process -Name, pgrep piped to kill).
//   2. Never run a repo-wide check (`vp check` with no path, `-r` or `--recursive`).
//   3. Never edit the main checkout: use a claimed worktree. This covers edit tools and
//      shell writes (redirects, tee, cp, mv, rm, sed -i, Set-Content, Out-File, New-Item).
// Reads the hook payload as JSON on stdin. A block exits 2 with a short reason on stderr.
// Fails open: any crash exits 0 with no output, so a broken guard never blocks a session.
// Self-check: vp test run scripts/agent-guard.test.ts
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import * as NodeURL from "node:url";

const KILL_BY_PATTERN = [
  /\bpkill\b/i,
  /\bkillall\b/i,
  /\btaskkill\b[^\n]*\/(?:im|fi)\b/i,
  /\bStop-Process\b[^\n]*-Name\b/i,
  /\bGet-Process\b[^\n]*\|[^\n]*\bStop-Process\b/i,
  /\bpgrep\b[^\n]*\|\s*(?:xargs\s+)?kill\b/i,
  /\bkill\b[^\n]*\$\(\s*pgrep\b/i,
  /\|\s*xargs\s+kill\b/i,
];
const REPO_WIDE = [
  /\bvp\s+check(?:\s+--?[\w-]+(?:=\S+)?)*\s*(?:$|[;&|])/,
  /\b(?:vp|vpr|pnpm)\b[^\n;&|]*\s(?:-r|--recursive)\b/,
];
const REPO_WIDE_TOKEN = "REPO_WIDE_APPROVED";
// A read-only lead word with no chaining only names a pattern, it does not run it.
const READ_ONLY_LEAD = /^\s*(?:rtk\s+)?(?:git|rg|grep|cat|echo|head|tail|ls)\b/;
const CHAINING = /&&|\|\||;|\$\(|`|xargs/;

/** Return a block reason for a shell command, or null when it may run. */
export function checkBash(command) {
  if (typeof command !== "string" || !command) return null;
  if (READ_ONLY_LEAD.test(command) && !CHAINING.test(command)) return null;
  if (KILL_BY_PATTERN.some((p) => p.test(command))) {
    return "Blocked: never kill by pattern or name. Kill only a PID you captured at spawn, or your port's owner after you confirm its cwd.";
  }
  if (!command.includes(REPO_WIDE_TOKEN) && REPO_WIDE.some((p) => p.test(command))) {
    return `Blocked: repo-wide check. Use scoped checks: vp test run <files>, vp lint <files>. If the user asked for it, add ${REPO_WIDE_TOKEN} to the command.`;
  }
  return null;
}

/** Paths an edit tool or an apply_patch payload will touch. */
export function editPaths(toolInput, cwd) {
  if (!toolInput || typeof toolInput !== "object") return [];
  const direct = toolInput.file_path ?? toolInput.notebook_path ?? toolInput.path;
  const raw = [];
  if (typeof direct === "string") raw.push(direct);
  if (typeof toolInput.command === "string") {
    for (const m of toolInput.command.matchAll(/^\*\*\* (?:Add|Update|Delete) File: (.+)$/gm)) {
      raw.push(m[1].trim());
    }
  }
  return raw.map((p) =>
    NodePath.isAbsolute(p) ? NodePath.resolve(p) : NodePath.resolve(cwd ?? process.cwd(), p),
  );
}

// Shell commands that write files. Values after these flags are not paths.
const WRITE_CMDLETS =
  /^(?:set-content|add-content|out-file|new-item|remove-item|tee|tee-object|rm|del|touch|ni|sc|ac)$/i;
const COPY_MOVE = /^(?:cp|mv|copy|move|copy-item|move-item|cpi|mi)$/i;
const MANY_TARGETS = /^(?:rm|del|touch|tee)$/i;
const PATH_FLAG = /^-(?:Path|LiteralPath|FilePath|Destination)$/i;
const VALUE_FLAG =
  /^-(?:ItemType|Type|Value|Encoding|Name|Filter|Include|Exclude|InputObject|Stream|Width)$/i;
const NOT_A_FILE = /^(?:\/dev\/(?:null|stdout|stderr)|nul|\$null)$/i;

/** Drop heredoc and here-string bodies: their text is data, not commands. */
function stripHeredocs(command) {
  const out = [];
  let end = null;
  for (const line of command.replace(/@(['"])\r?\n[\s\S]*?\r?\n\1@/g, '""').split(/\r?\n/)) {
    if (end !== null) {
      if (line.trim() === end) end = null;
      continue;
    }
    const marker = line.match(/<<-?\s*(['"]?)(\w+)\1/);
    if (marker) end = marker[2];
    out.push(marker ? line.replace(marker[0], "") : line);
  }
  return out.join("\n");
}

/** Split a command into words and operators. Quotes group a word; quoted `>` is text. */
function shellTokens(command) {
  const text = stripHeredocs(command);
  const tokens = [];
  let word = "";
  let started = false;
  let quote = null;
  const push = () => {
    if (started) tokens.push(word);
    word = "";
    started = false;
  };
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quote) {
      if (c === quote) quote = null;
      else word += c;
      continue;
    }
    if (c === '"' || c === "'") {
      quote = c;
      started = true;
    } else if (c === "\n") {
      push();
      tokens.push({ op: ";" });
    } else if (/\s/.test(c)) {
      push();
    } else if (c === ">") {
      // `2>` and `2>>` redirect a stream: the digit is not a word.
      if (/^\d$/.test(word)) started = false;
      push();
      const op = text[i + 1] === ">" ? ">>" : ">";
      if (op === ">>") i++;
      tokens.push({ op });
    } else if (c === "|" || c === ";" || c === "&") {
      push();
      tokens.push({ op: c });
    } else {
      word += c;
      started = true;
    }
  }
  push();
  return tokens;
}

function segmentTargets(words) {
  let rest = words;
  while (rest.length > 0 && /^(?:rtk|proxy|sudo|command)$/i.test(rest[0])) rest = rest.slice(1);
  const [cmd, ...args] = rest;
  if (!cmd) return [];
  const isSed = /^sed$/i.test(cmd) && args.some((arg) => arg.startsWith("-i"));
  if (!isSed && !COPY_MOVE.test(cmd) && !WRITE_CMDLETS.test(cmd)) return [];
  const flagIndex = args.findIndex((arg) => PATH_FLAG.test(arg));
  if (flagIndex >= 0 && args[flagIndex + 1]) return [args[flagIndex + 1]];
  const positional = args.filter(
    (arg, i) => !arg.startsWith("-") && !(i > 0 && VALUE_FLAG.test(args[i - 1])),
  );
  if (isSed || COPY_MOVE.test(cmd)) return positional.slice(-1);
  return MANY_TARGETS.test(cmd) ? positional : positional.slice(0, 1);
}

function resolveShellPath(path, cwd) {
  let p = path.replace(/^~(?=[\\/]|$)/, NodeOS.homedir());
  // Git Bash writes `/d/dir`, which means `D:/dir` on Windows.
  // eslint-disable-next-line t3code/no-global-process-runtime -- Standalone hook script reads its host, not an injected application runtime.
  if (process.platform === "win32")
    p = p.replace(/^\/([a-z])(?=\/|$)/i, (_, d) => `${d.toUpperCase()}:`);
  return NodePath.isAbsolute(p) ? NodePath.resolve(p) : NodePath.resolve(cwd ?? process.cwd(), p);
}

/** Files a Bash or PowerShell command writes, moves or deletes, as absolute paths. */
export function shellWritePaths(command, cwd) {
  if (typeof command !== "string" || !command) return [];
  const tokens = shellTokens(command);
  const raw = [];
  let segment = [];
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i];
    if (typeof token === "string") {
      segment.push(token);
    } else if (token.op === ">" || token.op === ">>") {
      if (typeof tokens[i + 1] === "string") raw.push(tokens[++i]);
    } else {
      raw.push(...segmentTargets(segment));
      segment = [];
    }
  }
  raw.push(...segmentTargets(segment));
  // shortcut: a path that holds a variable, or a write after `cd`, is not resolved. Add cases when one slips past.
  return raw
    .filter((p) => p && !p.includes("$") && !NOT_A_FILE.test(p))
    .map((p) => resolveShellPath(p, cwd));
}

/** True when `repoRoot` is a main checkout: its `.git` is a folder, not the file a worktree has. */
export function isMainCheckout(repoRoot) {
  const git = NodePath.join(repoRoot, ".git");
  return NodeFS.existsSync(git) && NodeFS.statSync(git).isDirectory();
}

/** Return a block reason when any path is inside the main checkout, or null. */
export function checkEdit(paths, repoRoot, env = process.env) {
  if (env.LEONIDAS_ALLOW_MAIN_EDIT === "1" || !isMainCheckout(repoRoot)) return null;
  for (const p of paths) {
    const rel = NodePath.relative(repoRoot, p);
    if (rel.startsWith("..") || NodePath.isAbsolute(rel)) continue;
    if (/^(?:\.git|node_modules)(?:[\\/]|$)/.test(rel)) continue;
    return `Blocked: ${rel} is in the main checkout. Claim a worktree: pwsh scripts/Start-AgentTask.ps1 -Task <slug> -Card <card>, then edit there.`;
  }
  return null;
}

function main() {
  let payload;
  try {
    payload = JSON.parse(NodeFS.readFileSync(0, "utf8"));
  } catch {
    return;
  }
  const input = payload?.tool_input;
  const repoRoot = NodePath.resolve(NodePath.dirname(NodeURL.fileURLToPath(import.meta.url)), "..");
  // Writes first: a read-only lead word such as `cat` must not hide `cat >> file`.
  const reason =
    typeof input?.command === "string" && !/^\*\*\* /m.test(input.command)
      ? (checkEdit(shellWritePaths(input.command, payload?.cwd), repoRoot) ??
        checkBash(input.command))
      : checkEdit(editPaths(input, payload?.cwd), repoRoot);
  if (reason) {
    console.error(reason);
    process.exitCode = 2;
  }
}

if (
  process.argv[1] &&
  NodePath.resolve(process.argv[1]) === NodeURL.fileURLToPath(import.meta.url)
) {
  try {
    main();
  } catch {
    // Fail open: a broken guard must never block a session.
  }
}
