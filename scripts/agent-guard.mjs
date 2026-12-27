// PreToolUse guard for agents (Claude and Codex). Each rule is a pattern plus a block message
// below; the message is the rule text, so no instruction file restates it.
// Reads the hook payload as JSON on stdin. A block exits 2 with a short reason on stderr.
// Fails open: any crash exits 0 with no output, so a broken guard never blocks a session.
// Self-check: vp test run scripts/agent-guard.test.ts
import * as NodeChildProcess from "node:child_process";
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

const DEV_LIVE_GIT = /\bgit\s+(?:switch|checkout)\s+(?!--)(?!-[^bB-])\S/;
const MAIN_CHECKOUT_GIT = /\bgit\s+(?:stash(?!\s+(?:list|show)\b)|switch\b|checkout\s+-[bB]\b)/;
// `~/.t3` itself, not a worktree's own `.t3`: the home prefix is required.
const LIVE_HOME = String.raw`(?:~|\$HOME|\$env:USERPROFILE|%USERPROFILE%|[A-Za-z]:[\\/]Users[\\/][^\\/\s"']+)[\\/]\.t3(?=[\\/\s"']|$)`;
const LIVE_INSTALL = [
  new RegExp(String.raw`(?:--home-dir|T3CODE_HOME)[=\s]+["']?` + LIVE_HOME),
  new RegExp(String.raw`\bsqlite3\b(?![^\n]*-readonly)[^\n]*` + LIVE_HOME),
];
const SHELL_HEREDOC = /\b(?:bash|sh|zsh|pwsh|powershell)\b[^\n]*<</;
const BAKED_ORIGIN = /\bVITE_(?:HTTP|WS)_URL\s*=\s*\S/;
const PLAIN_PNPM_INSTALL = /(?:^|[;&|]\s*|\s)pnpm\s+(?:install|i)(?=\s|$)/;

const GH_REPO_SUBCOMMANDS = /^(?:pr|issue|release|run|workflow)$/i;
const GH_REPO_FLAG = /^(?:-R\S*|--repo(?:=.*)?)$/;

/** True when a `gh pr|issue|release|run|workflow` command names no repo, so it hits upstream. */
function ghWithoutRepo(command) {
  const segments = [[]];
  for (const token of shellTokens(command)) {
    if (typeof token === "string") segments[segments.length - 1].push(token);
    else segments.push([]);
  }
  for (const words of segments) {
    let rest = words;
    let repoEnv = false;
    while (
      rest.length > 0 &&
      (/^(?:rtk|proxy|sudo|command|env|exec)$/i.test(rest[0]) || /^\w+=/.test(rest[0]))
    ) {
      if (/^GH_REPO=\S/.test(rest[0])) repoEnv = true;
      rest = rest.slice(1);
    }
    if (!/^gh(?:\.exe)?$/i.test(rest[0] ?? "")) continue;
    const args = rest.slice(1);
    const sub = args.find((arg) => !arg.startsWith("-"));
    if (!sub || !GH_REPO_SUBCOMMANDS.test(sub)) continue;
    if (!repoEnv && !args.some((arg) => GH_REPO_FLAG.test(arg))) return true;
  }
  return false;
}

const START_TEAM_RELEASE = /\bgh\b[^\n;&|]*\bworkflow\s+run\b[^\n;&|]*\bteam-release\b/;

/** Return a block reason for a shell command, or null when it may run. */
export function checkBash(command, { mainCheckout = false, devLive = false } = {}) {
  if (typeof command !== "string" || !command) return null;
  if (mainCheckout && MAIN_CHECKOUT_GIT.test(command)) {
    return "Blocked: no stash or branch switch in the main checkout. Live agents commit here, and an old stash exists. Claim a worktree: pwsh scripts/Start-AgentTask.ps1 -Task <slug> -Card <card>.";
  }
  if (ghWithoutRepo(command)) {
    return "Blocked: in this fork `gh` defaults to upstream pingdotgg/t3code. Add -R <owner>/<repo> (or --repo) to gh pr, issue, release, run and workflow commands.";
  }
  if (
    START_TEAM_RELEASE.test(stripHeredocs(command).replace(/"[^"]*\s[^"]*"|'[^']*\s[^']*'/g, '""'))
  ) {
    return 'Blocked: users get one release a day, at 8 AM Pacific. For a crash, data loss or an app that does not start, put "Release-Urgent: <reason>" in the fix commit, then run pwsh scripts/Set-ReleaseControl.ps1 -Action ShipNow.';
  }
  if (devLive && DEV_LIVE_GIT.test(command)) {
    return "Blocked: dev-live must stay detached. Sync-DevLive.ps1 runs reset --hard here and drags any branch tip along. Check the branch out in its own worktree.";
  }
  if (READ_ONLY_LEAD.test(command) && !CHAINING.test(command)) return null;
  // A heredoc body is data unless a shell reads it: `python - <<EOF` that mentions a kill command is a script.
  const scan = SHELL_HEREDOC.test(command) ? command : stripHeredocs(command);
  if (KILL_BY_PATTERN.some((p) => p.test(scan))) {
    return "Blocked: never kill by pattern or name. Kill only a PID you captured at spawn, or your port's owner after you confirm its cwd.";
  }
  if (!command.includes(REPO_WIDE_TOKEN) && REPO_WIDE.some((p) => p.test(scan))) {
    return `Blocked: repo-wide check. Use scoped checks: vp test run <files>, vp lint <files>. If the user asked for it, add ${REPO_WIDE_TOKEN} to the command.`;
  }
  if (LIVE_INSTALL.some((p) => p.test(scan))) {
    return "Blocked: ~/.t3 is the live install database. Copy it, or use the worktree's own .t3 (vp run migrate-dev-db). Open copies read-only with sqlite3 -readonly.";
  }
  // Quoted text and heredoc bodies are data, such as a commit message, not commands.
  const unquoted = stripHeredocs(command).replace(/"[^"]*"|'[^']*'/g, '""');
  if (BAKED_ORIGIN.test(unquoted)) {
    return "Blocked: do not set VITE_HTTP_URL or VITE_WS_URL for dev. A baked origin breaks remote browsers. Let the client derive its origin.";
  }
  if (PLAIN_PNPM_INSTALL.test(unquoted)) {
    return "Blocked: plain pnpm install fails in this shell (Node loader error). Run vp install --frozen-lockfile in your claimed worktree.";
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

// `$TEMP`, `${TMPDIR}`, `$env:TEMP` and `%TEMP%` forms of the temp and home folders.
const FOLDER_VARIABLE =
  /\$(?:env:)?\{?(TEMP|TMPDIR|TMP|HOME|USERPROFILE)\b\}?|%(TEMP|TMP|USERPROFILE)%/gi;

/** The folder a `cd` lands in, or null when it names a variable the guard cannot resolve. */
function changeFolder(dir, here) {
  const expanded = dir.replace(FOLDER_VARIABLE, (_, a, b) =>
    /^(?:HOME|USERPROFILE)$/i.test(a ?? b) ? NodeOS.homedir() : NodeOS.tmpdir(),
  );
  if (expanded.includes("$") || /%\w+%/.test(expanded)) return null;
  const path = shellPath(expanded);
  if (NodePath.isAbsolute(path)) return NodePath.resolve(path);
  return here === null ? null : NodePath.resolve(here, path);
}

function shellPath(path) {
  let p = path.replace(/^~(?=[\\/]|$)/, NodeOS.homedir());
  // Git Bash writes `/d/dir`, which means `D:/dir` on Windows.
  // eslint-disable-next-line t3code/no-global-process-runtime -- Standalone hook script reads its host, not an injected application runtime.
  if (process.platform === "win32")
    p = p.replace(/^\/([a-z])(?=\/|$)/i, (_, d) => `${d.toUpperCase()}:`);
  return p;
}

function resolveShellPath(path, cwd) {
  const p = shellPath(path);
  return NodePath.isAbsolute(p) ? NodePath.resolve(p) : NodePath.resolve(cwd ?? process.cwd(), p);
}

/** Files a Bash or PowerShell command writes, moves or deletes, as absolute paths. */
export function shellWritePaths(command, cwd) {
  if (typeof command !== "string" || !command) return [];
  const tokens = shellTokens(command);
  const out = [];
  let here = cwd ?? process.cwd();
  let segment = [];
  const add = (paths) => {
    for (const p of paths) {
      if (!p || p.includes("$") || NOT_A_FILE.test(p)) continue;
      // After a `cd` to an unknown folder, only an absolute path says where it writes.
      if (here === null && !NodePath.isAbsolute(shellPath(p))) continue;
      out.push(resolveShellPath(p, here));
    }
  };
  const endSegment = () => {
    // `cd dir && rm x` writes dir/x: later relative paths resolve from the new folder.
    const [cmd, dir] = segment;
    if (cmd && /^(?:cd|pushd|set-location|sl)$/i.test(cmd) && dir) {
      here = changeFolder(dir, here);
    } else {
      add(segmentTargets(segment));
    }
    segment = [];
  };
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i];
    if (typeof token === "string") {
      segment.push(token);
    } else if (token.op === ">" || token.op === ">>") {
      if (typeof tokens[i + 1] === "string") add([tokens[++i]]);
    } else {
      endSegment();
    }
  }
  endSegment();
  // shortcut: a path that holds a variable is not resolved. Add cases when one slips past.
  return out;
}

/** True when `repoRoot` is a main checkout: its `.git` is a folder, not the file a worktree has. */
function isMainCheckout(repoRoot) {
  const git = NodePath.join(repoRoot, ".git");
  return NodeFS.existsSync(git) && NodeFS.statSync(git).isDirectory();
}

// `git commit` flags whose value is the next word, so that word is not a pathspec.
const COMMIT_VALUE_FLAG =
  /^(?:-[a-zA-Z]*[mFCct]|--(?:message|file|reuse-message|reedit-message|template|author|date|cleanup|fixup|squash|trailer))$/;

/** Each `git commit` with no pathspec: its folder, and the paths the same command stages with `git add`. */
export function pathlessCommits(command, cwd) {
  if (typeof command !== "string" || !/\bcommit\b/.test(command)) return [];
  let here = cwd ?? process.cwd();
  const added = [];
  const out = [];
  let segment = [];
  const endSegment = () => {
    let words = segment;
    segment = [];
    while (words.length > 0 && /^(?:rtk|proxy|sudo|command)$/i.test(words[0]))
      words = words.slice(1);
    const [cmd, ...args] = words;
    if (cmd && /^(?:cd|pushd|set-location|sl)$/i.test(cmd) && args[0] && !args[0].includes("$")) {
      here = resolveShellPath(args[0], here);
      return;
    }
    if (!/^git(?:\.exe)?$/i.test(cmd ?? "")) return;
    let dir = here;
    let i = 0;
    for (; i < args.length && args[i].startsWith("-"); i++) {
      if (args[i] === "-C" && args[i + 1]) dir = resolveShellPath(args[++i], dir);
      else if (args[i] === "-c") i++;
    }
    const [sub, ...rest] = args.slice(i);
    if (sub === "add") {
      for (const arg of rest) if (!arg.startsWith("-")) added.push(resolveShellPath(arg, dir));
      return;
    }
    if (sub !== "commit" || rest.includes("--") || rest.includes("--dry-run")) return;
    const hasPathspec = rest.some(
      (arg, k) => !arg.startsWith("-") && !(k > 0 && COMMIT_VALUE_FLAG.test(rest[k - 1])),
    );
    if (!hasPathspec) out.push({ dir, added: [...added] });
  };
  for (const token of shellTokens(command)) {
    if (typeof token === "string") segment.push(token);
    else endSegment();
  }
  endSegment();
  return out;
}

function gitLines(dir, args) {
  return NodeChildProcess.execFileSync("git", ["-C", dir, ...args], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "ignore"],
    timeout: 5000,
  })
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
}

/**
 * Block a `git commit` with no pathspec in a shared checkout (this main checkout or a repo around it,
 * such as an AIOS) when the index holds files the command did not stage: other sessions staged them.
 */
export function checkSharedIndex(command, cwd, repoRoot) {
  const key = (p) => {
    const abs = NodePath.resolve(p);
    // eslint-disable-next-line t3code/no-global-process-runtime -- Standalone hook script reads its host, not an injected application runtime.
    return process.platform === "win32" ? abs.toLowerCase() : abs;
  };
  for (const { dir, added } of pathlessCommits(command, cwd)) {
    try {
      const top = NodePath.resolve(gitLines(dir, ["rev-parse", "--show-toplevel"])[0]);
      const rel = NodePath.relative(top, repoRoot);
      if (rel.startsWith("..") || NodePath.isAbsolute(rel) || !isMainCheckout(top)) continue;
      if (NodeFS.existsSync(NodePath.join(top, ".git", "MERGE_HEAD"))) continue;
      const mine = added.map(key);
      const foreign = gitLines(top, ["diff", "--cached", "--name-only"]).filter((file) => {
        const abs = key(NodePath.resolve(top, file));
        return !mine.some((p) => abs === p || abs.startsWith(p + NodePath.sep));
      });
      if (foreign.length > 0) {
        return `Blocked: the index in ${top} holds ${foreign.length} staged file(s) this command did not stage, such as ${foreign.slice(0, 3).join(", ")}. Other sessions may have staged them. Commit by pathspec: git commit -m <message> -- <your paths>.`;
      }
    } catch {
      // Not a repo, or git failed: fail open.
    }
  }
  return null;
}

/** Return a block reason when any path is inside the main checkout, or null. */
export function checkEdit(paths, repoRoot, env = process.env) {
  for (const p of paths) {
    const rel = NodePath.relative(repoRoot, p).replaceAll("\\", "/");
    if (rel === ".github/workflows/team-release.yml" && env.LEONIDAS_ALLOW_RELEASE_EDIT !== "1") {
      return "Blocked: team-release.yml ships every push to every user. Ask the owner first. With approval, set LEONIDAS_ALLOW_RELEASE_EDIT=1.";
    }
  }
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
  // `--shared-index <root>` runs only the shared index rule for the checkout at <root> (the AIOS hook uses it).
  const sharedAt = process.argv.indexOf("--shared-index");
  if (sharedAt > 1 && process.argv[sharedAt + 1]) {
    const root = NodePath.resolve(process.argv[sharedAt + 1]);
    const blocked = checkSharedIndex(input?.command, payload?.cwd, root);
    if (blocked) {
      console.error(blocked);
      process.exitCode = 2;
    }
    return;
  }
  const repoRoot = NodePath.resolve(NodePath.dirname(NodeURL.fileURLToPath(import.meta.url)), "..");
  // Writes first: a read-only lead word such as `cat` must not hide `cat >> file`.
  const reason =
    typeof input?.command === "string" && !/^\*\*\* /m.test(input.command)
      ? (checkEdit(shellWritePaths(input.command, payload?.cwd), repoRoot) ??
        checkBash(input.command, {
          mainCheckout: isMainCheckout(repoRoot),
          devLive: NodePath.basename(repoRoot) === "dev-live",
        }) ??
        checkSharedIndex(input.command, payload?.cwd, repoRoot))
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
