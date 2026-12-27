/** Longer commands are named from their first part: the label never needs the rest. */
const MAX_DESCRIBED_CHARS = 2_000;
const MAX_TARGET_CHARS = 48;

const HEREDOC_BODY = /<<-?\s*(['"]?)(\w+)\1([^\n]*)\n[\s\S]*?(?:\n[ \t]*\2(?=\n|$)|$)/gu;
const ENV_ASSIGNMENT = /^[A-Za-z_]\w*=/u;
/** Words that only wrap the real program. */
const WRAPPERS = new Set(["sudo", "time", "nohup", "env", "command", "exec", "nice", "rtk"]);
/** Steps that set things up or print text, so they never name a command. */
const SETUP = new Set(
  "cd pushd popd set export unset source . alias umask trap echo printf true false : exit wait test [ [[ then else fi do done read shopt ulimit clear set-location push-location write-host write-output".split(
    " ",
  ),
);
const RUNNERS = new Set(["npx", "bunx", "pnpx", "uvx"]);
const PACKAGE_MANAGERS = new Set(["npm", "pnpm", "yarn", "bun", "vp"]);
const SYSTEM_INSTALLERS = new Set("pip pip3 uv brew apt apt-get winget choco scoop gem".split(" "));
const SCRIPT_PROGRAMS = new Set(
  "node python python3 py deno tsx ts-node ruby perl php bash sh zsh pwsh powershell".split(" "),
);
const SHELLS = new Set(["bash", "sh", "zsh", "pwsh", "powershell"]);
const SCRIPT_FILE = /\.(?:[cm]?[jt]sx?|py|rb|pl|php|sh|ps1|bat|cmd)$/iu;

/** What a tool or a package script does, by a word in its name. The first match wins. */
const JOBS: ReadonlyArray<readonly [RegExp, string]> = [
  [/^(?:typecheck|type-check|tsc|tsgo|mypy|pyright)$/u, "Check the code for type errors"],
  [
    /^(?:lint|eslint|oxlint|ruff|clippy|stylelint|shellcheck)(?::|$)/u,
    "Check the code for mistakes",
  ],
  [/^(?:format|fmt|prettier|oxfmt|black|gofmt)(?::|$)/u, "Tidy the code format"],
  [/^(?:test|tests|vitest|jest|pytest|mocha|rspec|phpunit|playwright)(?::|$)/u, "Run tests"],
  [/^(?:build|compile|bundle|webpack|rollup|esbuild|msbuild|gradle|mvn)(?::|$)/u, "Build the app"],
  [/^(?:dev|start|serve|preview|vite|nodemon)(?::|$)/u, "Run the app on this computer"],
  [/^(?:install|i|ci|add)$/u, "Install packages"],
  [/^(?:deploy|release|publish)(?::|$)/u, "Publish a release"],
];

const GIT: Readonly<Record<string, string>> = {
  push: "Upload code changes",
  pull: "Get the latest code",
  fetch: "Get the latest code",
  clone: "Download a code project",
  commit: "Save code changes",
  add: "Prepare code changes",
  merge: "Combine code changes",
  rebase: "Combine code changes",
  "cherry-pick": "Copy a code change",
  checkout: "Switch code versions",
  switch: "Switch code versions",
  restore: "Undo file changes",
  reset: "Undo code changes",
  stash: "Set code changes aside",
  status: "Check code changes",
  diff: "Check code changes",
  log: "Read the code history",
  show: "Read the code history",
  blame: "Read the code history",
  worktree: "Manage code folders",
  grep: "Search the code",
};

const GITHUB: Readonly<Record<string, string>> = {
  "pr create": "Open a pull request",
  "pr merge": "Merge a pull request",
  "pr checks": "Check the pull request tests",
  "run watch": "Wait for the online tests",
  "run view": "Read the online test results",
  "run list": "Read the online test results",
  "repo clone": "Download a code project",
};

const PLAIN_PROGRAMS: Readonly<Record<string, string>> = {
  cp: "Copy files",
  "copy-item": "Copy files",
  rsync: "Copy files",
  robocopy: "Copy files",
  scp: "Copy files to another computer",
  mv: "Move files",
  "move-item": "Move files",
  rm: "Delete files",
  del: "Delete files",
  rmdir: "Delete a folder",
  "remove-item": "Delete files",
  mkdir: "Create a folder",
  "new-item": "Create a file or folder",
  touch: "Create a file",
  chmod: "Change file permissions",
  ls: "List files",
  dir: "List files",
  "get-childitem": "List files",
  find: "Find files",
  fd: "Find files",
  tree: "List files",
  du: "Measure disk space",
  df: "Measure disk space",
  wc: "Count lines",
  jq: "Read data",
  sort: "Sort data",
  awk: "Read data",
  tar: "Pack or unpack files",
  zip: "Pack files",
  unzip: "Unpack files",
  "expand-archive": "Unpack files",
  "compress-archive": "Pack files",
  ffmpeg: "Convert audio or video",
  ssh: "Work on another computer",
  ps: "Check running programs",
  tasklist: "Check running programs",
  "get-process": "Check running programs",
  kill: "Stop a program",
  pkill: "Stop a program",
  taskkill: "Stop a program",
  "stop-process": "Stop a program",
  sqlite3: "Read a database",
  psql: "Read a database",
  mysql: "Read a database",
  make: "Build the app",
  gh: "Use GitHub",
  sleep: "Wait",
  "start-sleep": "Wait",
};

const READERS = new Set("cat head tail less more bat type get-content sed".split(" "));
const SEARCHERS = new Set("rg grep egrep findstr select-string ag".split(" "));
const DOWNLOADERS = new Set("curl wget iwr invoke-webrequest irm invoke-restmethod".split(" "));

/** Splits on unquoted `&&`, `||`, `;`, `|`, `&` and new lines, and into words. */
function shellSteps(command: string): ReadonlyArray<ReadonlyArray<string>> {
  const steps: string[][] = [[]];
  let word = "";
  let inWord = false;
  let quote: string | null = null;
  // A piped step only filters the step before it, so it never names the command.
  let piped = false;
  const endWord = () => {
    if (inWord && !piped) steps.at(-1)!.push(word);
    word = "";
    inWord = false;
  };
  for (let index = 0; index < command.length; index += 1) {
    const character = command[index]!;
    if (quote !== null) {
      if (character === quote) quote = null;
      else word += character;
    } else if (character === '"' || character === "'") {
      quote = character;
      inWord = true;
    } else if (/[\n;&|]/u.test(character)) {
      // `2>&1` and `&>file` redirect output: they do not end a step.
      if (character === "&" && (command[index - 1] === ">" || command[index + 1] === ">")) {
        word += character;
        continue;
      }
      endWord();
      const doubled = command[index + 1] === character;
      piped = character === "|" && !doubled && steps.at(-1)!.length > 0;
      if (doubled) index += 1;
      if (!piped) steps.push([]);
    } else if (/\s/u.test(character)) {
      endWord();
    } else {
      word += character;
      inWord = true;
    }
  }
  endWord();
  return steps.filter((step) => step.length > 0);
}

const baseName = (path: string) => path.split(/[\\/]/u).at(-1) ?? path;

function clip(text: string): string {
  const oneLine = text.replace(/\s+/gu, " ").trim();
  return oneLine.length > MAX_TARGET_CHARS
    ? `${oneLine.slice(0, MAX_TARGET_CHARS - 1).trimEnd()}…`
    : oneLine;
}

/** `triage-memory-queue.py` and `Start-AgentTask.ps1` as words: "triage memory queue". */
function scriptWords(path: string): string {
  return clip(
    baseName(path)
      .replace(SCRIPT_FILE, "")
      .replace(/([a-z\d])([A-Z])/gu, "$1 $2")
      .replace(/[-_.:]+/gu, " ")
      .toLowerCase(),
  );
}

const jobFor = (name: string) => JOBS.find(([pattern]) => pattern.test(name))?.[1];
const operands = (args: ReadonlyArray<string>) =>
  args.filter((arg) => !arg.startsWith("-") && !/^\d*[<>]/u.test(arg));

function describeScript(program: string, args: ReadonlyArray<string>): string {
  // `bash -lc '…'` and `pwsh -Command "…"` only wrap the real command.
  const inline = SHELLS.has(program)
    ? args.findIndex((arg) => /^-(?:l?c|command)$/iu.test(arg))
    : -1;
  if (inline !== -1) return describeCommand(args.slice(inline + 1).join(" "));
  const moduleIndex = args.indexOf("-m");
  const module = moduleIndex === -1 ? undefined : args[moduleIndex + 1];
  if (module !== undefined) {
    if (module === "pip") return "Install packages";
    if (module === "http.server") return "Run a web server on this computer";
    return jobFor(module) ?? `Run the ${scriptWords(module)} script`;
  }
  const file = args.find((arg) => SCRIPT_FILE.test(arg));
  return file === undefined ? "Run a short script" : `Run the ${scriptWords(file)} script`;
}

function describePackageCommand(args: ReadonlyArray<string>): string | null {
  const [first, second] = operands(args);
  const name = first === "run" || first === "exec" || first === "dlx" ? second : first;
  if (name === undefined) return "Install packages";
  // `pnpm vp test`: one manager runs another.
  if (PACKAGE_MANAGERS.has(name)) return describePackageCommand(args.slice(args.indexOf(name) + 1));
  return jobFor(name) ?? `Run the ${scriptWords(name)} script`;
}

function describeDownload(args: ReadonlyArray<string>): string {
  const url = args.find((arg) => /^https?:\/\//iu.test(arg));
  const host = url === undefined ? undefined : /^https?:\/\/([^/:?#]+)/iu.exec(url)?.[1];
  if (host === undefined) return "Get data from the web";
  return host === "localhost" || host === "127.0.0.1"
    ? "Check an app on this computer"
    : `Get data from ${clip(host)}`;
}

function describeDocker(args: ReadonlyArray<string>): string {
  if (args.includes("build")) return "Build a container";
  if (args.includes("up") || args.includes("run")) return "Start a container";
  if (args.includes("down") || args.includes("stop")) return "Stop a container";
  return "Use Docker";
}

function describeStep(words: ReadonlyArray<string>): string | null {
  let start = 0;
  while (start < words.length) {
    const word = words[start]!;
    if (ENV_ASSIGNMENT.test(word) || WRAPPERS.has(word)) start += 1;
    else if (word === "proxy" && words[start - 1] === "rtk") start += 1;
    else if (word === "timeout") {
      start += 1;
      while (/^(?:-|\d)/u.test(words[start] ?? "")) start += 1;
    } else break;
  }
  const raw = words[start];
  if (raw === undefined) return null;
  const program = baseName(raw)
    .toLowerCase()
    .replace(/\.(?:exe|cmd)$/u, "");
  const args = words.slice(start + 1);
  if (program === "until" || program === "while") return "Wait until something is ready";
  if (SETUP.has(program) || !/^[\w.@+-]+$/u.test(program)) return null;
  if (RUNNERS.has(program)) return describeStep(operands(args).slice(0, 1).concat(args.slice(1)));
  if (PACKAGE_MANAGERS.has(program)) return describePackageCommand(args);
  if (SCRIPT_PROGRAMS.has(program)) return describeScript(program, args);
  if (SCRIPT_FILE.test(raw)) return `Run the ${scriptWords(raw)} script`;
  if (program === "git") {
    const verb = args.find(
      (arg, index) => !arg.startsWith("-") && !/^-[cC]$/u.test(args[index - 1] ?? ""),
    );
    return GIT[verb ?? ""] ?? "Use Git";
  }
  if (program === "gh") return GITHUB[operands(args).slice(0, 2).join(" ")] ?? "Use GitHub";
  if (program === "docker" || program === "docker-compose") return describeDocker(args);
  if (program === "cargo" || program === "go" || program === "dotnet") {
    return jobFor(args[0] ?? "") ?? "Run the app on this computer";
  }
  if (SYSTEM_INSTALLERS.has(program)) {
    return args.includes("install") || args.includes("sync") || args.includes("add")
      ? "Install packages"
      : "Check installed packages";
  }
  if (DOWNLOADERS.has(program)) return describeDownload(args);
  if (SEARCHERS.has(program)) {
    const pattern = operands(args)[0];
    return pattern === undefined ? "Search files" : `Search for "${clip(pattern)}"`;
  }
  if (READERS.has(program)) {
    if (program === "sed" && args.some((arg) => arg.startsWith("-i"))) return "Edit files";
    const file = operands(args).at(-1);
    return file === undefined || !/[./\\]/u.test(file)
      ? "Read files"
      : `Read ${clip(baseName(file))}`;
  }
  return PLAIN_PROGRAMS[program] ?? jobFor(program) ?? `Run ${clip(program)}`;
}

/**
 * What a shell command does, in plain words, for a reader who does not know the shell.
 * The agent's own description is better: use this only when it wrote none. Never use it to
 * ask for permission, because it names the main steps and not every step.
 */
export function describeCommand(command: string): string {
  const text = command.slice(0, MAX_DESCRIBED_CHARS).replace(HEREDOC_BODY, "$3");
  const labels: string[] = [];
  for (const words of shellSteps(text)) {
    const label = describeStep(words);
    if (label !== null && !labels.includes(label)) labels.push(label);
  }
  // A wait between steps is not the work.
  const work = labels.length > 1 ? labels.filter((label) => label !== "Wait") : labels;
  const [first, second] = work;
  if (first === undefined) return "Run a command";
  if (second === undefined) return first;
  if (work.length > 2) return `${first}, then ${work.length - 1} more steps`;
  return `${first}, then ${second.charAt(0).toLowerCase()}${second.slice(1)}`;
}

// Only when the command is unknown: tells shell text from the agent's words.
const SHELL_TEXT = /&&|\|\||[|;<>$`]|\s--?[a-z]|^(?:cd|git|gh|npm|pnpm|vp|node|python3?|pwsh)\s/iu;

/**
 * A command as a reader sees it: what it does in plain words, and the shell text to show on
 * request. A provider repeats the command as its description when the agent wrote none.
 */
export function backgroundCommandText(task: {
  readonly description?: string | undefined;
  readonly command?: string | undefined;
}): { readonly label: string; readonly command: string | null } {
  const description = task.description?.replace(/\s+/gu, " ").trim() ?? "";
  const command = task.command?.trim() ?? "";
  const repeatsCommand =
    command.length > 0
      ? command.replace(/\s+/gu, " ").startsWith(description.replace(/…$/u, "").trimEnd())
      : SHELL_TEXT.test(description);
  if (description.length > 0 && !repeatsCommand) {
    return { label: description, command: command || null };
  }
  const shell = command || description;
  return { label: describeCommand(shell), command: shell || null };
}
