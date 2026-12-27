// @effect-diagnostics nodeBuiltinImport:off - The test builds temp folders with Node APIs.
import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";

import { describe, expect, it } from "@effect/vitest";

// @ts-expect-error The guard is a plain .mjs script with no type declarations.
import * as Guard from "./agent-guard.mjs";

const { checkBash, checkEdit, checkSharedIndex, editPaths, pathlessCommits, shellWritePaths } =
  Guard;

describe("checkBash", () => {
  it.each([
    "pkill -f vite",
    "killall node",
    "taskkill /IM node.exe /F",
    'powershell -Command "Stop-Process -Name node"',
    "pgrep -f server | xargs kill",
    "kill $(pgrep -f server)",
  ])("blocks kill by pattern: %s", (command) => {
    expect(checkBash(command)).toContain("never kill by pattern");
  });

  it.each([
    "vp check",
    "vp check --fix",
    "vp run -r typecheck",
    "pnpm -r test",
    "pnpm run --recursive build",
  ])("blocks a repo-wide run: %s", (command) => {
    expect(checkBash(command)).toContain("repo-wide");
  });

  it("allows a scoped run, a kill by PID, a read-only mention and an approved run", () => {
    for (const command of [
      "vp check apps/web/src/a.ts",
      "vp test run scripts/a.test.ts",
      "kill 4242",
      "rg pkill scripts",
      "git commit -m 'never use pkill'",
      "vp check REPO_WIDE_APPROVED",
    ]) {
      expect(checkBash(command)).toBeNull();
    }
  });
});

describe("checkBash, rules that were text", () => {
  it.each(["git stash", "git stash push -m x", "git switch fix/x", "git checkout -b fix/x"])(
    "blocks a stash or branch switch in the main checkout: %s",
    (command) => {
      expect(checkBash(command, { mainCheckout: true })).toContain("main checkout");
      expect(checkBash(command, { mainCheckout: false })).toBeNull();
    },
  );

  it("allows a stash list and a file checkout in the main checkout", () => {
    expect(checkBash("git stash list", { mainCheckout: true })).toBeNull();
    expect(checkBash("git checkout -- a.ts", { mainCheckout: true })).toBeNull();
  });

  it.each([
    "node apps/server/src/bin.ts --home-dir ~/.t3",
    'vp run dev -- --home-dir "C:/Users/alex/.t3"',
    "T3CODE_HOME=$HOME/.t3 vp run dev",
    "sqlite3 ~/.t3/userdata/statev2.sqlite 'delete from x'",
  ])("blocks the live install: %s", (command) => {
    expect(checkBash(command)).toContain("live install");
  });

  it("allows a read-only open and a worktree home", () => {
    expect(checkBash("sqlite3 -readonly ~/.t3/userdata/statev2.sqlite '.tables'")).toBeNull();
    expect(checkBash("vp run dev -- --home-dir ./.t3")).toBeNull();
  });

  it("reads a heredoc body as data unless a shell runs it", () => {
    const kill = ["pk", "ill -f x"].join("");
    expect(checkBash(`python - <<'EOF'\nprint("${kill}")\nEOF`)).toBeNull();
    expect(checkBash(`bash <<'EOF'\n${kill}\nEOF`)).toContain("never kill by pattern");
  });

  it("blocks a baked dev origin", () => {
    expect(checkBash("VITE_HTTP_URL=http://localhost:3000 vp run dev")).toContain("VITE_HTTP_URL");
    expect(checkBash("vp run dev")).toBeNull();
  });

  it("blocks plain pnpm install and allows vp install", () => {
    expect(checkBash("pnpm install --frozen-lockfile")).toContain("vp install");
    expect(checkBash("cd x && pnpm i")).toContain("vp install");
    expect(checkBash("vp install --frozen-lockfile")).toBeNull();
    expect(checkBash('git add a && git commit -m "never run pnpm install"')).toBeNull();
    expect(checkBash("pnpm --config.verify-deps-before-run=false exec vp test run")).toBeNull();
  });
});

describe("checkBash gh repo guard", () => {
  it.each([
    "gh pr list",
    "gh release view",
    "gh issue create --title x",
    "gh run list",
    "gh workflow run ci.yml",
    "rtk gh pr list",
    "git log | gh pr list",
    "cd x && gh pr view 3",
  ])("blocks %s", (command) => {
    expect(checkBash(command)).toContain("-R");
  });

  it.each([
    "gh pr list -R owner/repo",
    "gh pr list --repo owner/repo",
    "gh --repo=o/r release view",
    "GH_REPO=o/r gh pr list",
    "gh auth status",
    "gh api repos/o/r",
    "gh repo view",
    'echo "gh pr list"',
    "rg 'gh pr list' docs",
  ])("allows %s", (command) => {
    expect(checkBash(command)).toBeNull();
  });
});

describe("checkBash, dev-live and release workflow", () => {
  it("keeps agents from starting an extra team release", () => {
    expect(checkBash("gh workflow run team-release.yml -R o/r")).toContain("Release-Urgent");
    expect(checkBash('gh -R o/r workflow run "team-release.yml" --ref main')).toContain(
      "Release-Urgent",
    );
    expect(checkBash("gh workflow run release-batch.yml -R o/r")).toBeNull();
    expect(checkBash("gh run list -R o/r --workflow team-release.yml")).toBeNull();
    expect(checkBash("git commit -m 'no more gh workflow run team-release.yml'")).toBeNull();
  });

  it("keeps dev-live detached", () => {
    expect(checkBash("git checkout fix/x", { devLive: true })).toContain("dev-live");
    expect(checkBash("git switch main", { devLive: true })).toContain("dev-live");
    expect(checkBash("git checkout -- a.ts", { devLive: true })).toBeNull();
    expect(checkBash("git checkout fix/x", { devLive: false })).toBeNull();
  });

  it("asks the owner before a release workflow edit", () => {
    const wt = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "guard-rel-"));
    const file = [NodePath.join(wt, ".github", "workflows", "team-release.yml")];
    expect(checkEdit(file, wt, {})).toContain("team-release.yml");
    expect(checkEdit(file, wt, { LEONIDAS_ALLOW_RELEASE_EDIT: "1" })).toBeNull();
  });
});

describe("editPaths and checkEdit", () => {
  const root = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "guard-main-"));
  const worktree = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "guard-wt-"));
  NodeFS.mkdirSync(NodePath.join(root, ".git"));
  NodeFS.writeFileSync(NodePath.join(worktree, ".git"), "gitdir: elsewhere");

  it("reads Edit paths and apply_patch paths", () => {
    expect(editPaths({ file_path: "/a/b.ts" }, "/c")).toEqual([NodePath.resolve("/a/b.ts")]);
    expect(
      editPaths({ command: "*** Begin Patch\n*** Update File: x/y.ts\n*** End Patch" }, "/c"),
    ).toEqual([NodePath.resolve("/c", "x/y.ts")]);
  });

  it("blocks an edit inside the main checkout", () => {
    expect(checkEdit([NodePath.join(root, "apps", "a.ts")], root, {})).toContain("main checkout");
  });

  it("allows a worktree, files outside, .git, node_modules and the override", () => {
    expect(checkEdit([NodePath.join(worktree, "a.ts")], worktree, {})).toBeNull();
    expect(checkEdit([NodePath.join(worktree, "..", "other.ts")], root, {})).toBeNull();
    expect(checkEdit([NodePath.join(root, ".git", "x")], root, {})).toBeNull();
    expect(checkEdit([NodePath.join(root, "node_modules", "x")], root, {})).toBeNull();
    expect(
      checkEdit([NodePath.join(root, "a.ts")], root, { LEONIDAS_ALLOW_MAIN_EDIT: "1" }),
    ).toBeNull();
  });
});

describe("shellWritePaths", () => {
  const root = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "guard-shell-"));
  const outside = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "guard-out-"));
  NodeFS.mkdirSync(NodePath.join(root, ".git"));
  const inRoot = (name: string) => NodePath.resolve(root, name);

  it("finds the heredoc append that once reached the main checkout", () => {
    const command = "cat >> CONTEXT.md <<'EOF'\nhello > world\nEOF";
    expect(shellWritePaths(command, root)).toEqual([inRoot("CONTEXT.md")]);
    expect(checkEdit(shellWritePaths(command, root), root, {})).toContain("main checkout");
  });

  it.each([
    "echo x > a.txt",
    "echo x 2>> a.txt",
    "Set-Content -Path a.txt -Value x",
    '"x" | Out-File a.txt',
    "New-Item -ItemType File -Force a.txt",
    "Copy-Item src.txt -Destination a.txt",
    "mv /tmp/x a.txt",
    "sed -i 's/a/b/' a.txt",
    "rm -f a.txt",
    "rtk proxy tee -a a.txt",
    "@'\nfoo > bar\n'@ | Set-Content a.txt",
  ])("finds the write target: %s", (command) => {
    expect(shellWritePaths(command, root)).toEqual([inRoot("a.txt")]);
  });

  it.each([
    'echo "a > b"',
    "vp test run x 2>&1",
    "ls > /dev/null",
    "Get-Item x 2>$null",
    'node -e "const f = (x) => x > 1"',
    "sed -n 1,20p a.txt",
    "cat a.txt",
  ])("finds no write: %s", (command) => {
    expect(shellWritePaths(command, root)).toEqual([]);
  });

  it.each([
    'cd "$TEMP/x"; cat > a.py',
    "cd $env:TEMP\\x; Set-Content db.mjs x",
    'cd "$(mktemp -d)" && echo x > notes.txt',
    'cd "$work" && cd sub && rm notes.txt',
  ])("allows a relative write after cd to a temp or unknown folder: %s", (command) => {
    expect(checkEdit(shellWritePaths(command, root), root, {})).toBeNull();
  });

  it.each([
    "cd apps/web; cat > a.ts",
    `cd "$work"; cat > "${inRoot("a.ts")}"`,
    `cd "$work" && cd "${root}" && cat > a.ts`,
  ])("still blocks a write into the main checkout: %s", (command) => {
    expect(checkEdit(shellWritePaths(command, root), root, {})).toContain("main checkout");
  });

  it("resolves a relative write after cd from the new folder", () => {
    expect(shellWritePaths(`cd "${outside}" && rm -rf old`, root)).toEqual([
      NodePath.resolve(outside, "old"),
    ]);
    expect(
      checkEdit(shellWritePaths(`cd "${outside}" && echo x > a.txt`, root), root, {}),
    ).toBeNull();
    expect(shellWritePaths("cd sub; rm a.txt", root)).toEqual([
      NodePath.resolve(root, "sub", "a.txt"),
    ]);
  });

  it("allows writes outside the main checkout", () => {
    const paths = shellWritePaths(`New-Item -ItemType Directory -Force "${outside}/x"`, root);
    expect(paths).toEqual([NodePath.resolve(outside, "x")]);
    expect(checkEdit(paths, root, {})).toBeNull();
  });

  // eslint-disable-next-line t3code/no-global-process-runtime -- The drive path rule exists only on a Windows host.
  it.runIf(process.platform === "win32")("reads Git Bash drive paths", () => {
    expect(shellWritePaths("echo x > /d/dir/a.txt", root)).toEqual([
      NodePath.resolve("D:/dir/a.txt"),
    ]);
  });
});

describe("checkSharedIndex", () => {
  // An AIOS-like repo around this checkout, where another session staged other.md.
  const aios = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "guard-aios-"));
  const app = NodePath.join(aios, "projects", "app");
  const git = (...args: string[]) => NodeChildProcess.execFileSync("git", ["-C", aios, ...args]);
  git("init", "-q");
  NodeFS.mkdirSync(app, { recursive: true });
  NodeFS.writeFileSync(NodePath.join(aios, "other.md"), "x");
  NodeFS.writeFileSync(NodePath.join(aios, "mine.md"), "x");
  git("add", "other.md");

  it("blocks a commit with no pathspec that would take another session's file", () => {
    const reason = checkSharedIndex(`cd "${aios}" && git add mine.md && git commit -m x`, app, app);
    expect(reason).toContain("other.md");
    expect(checkSharedIndex(`git -C "${aios}" commit -am "Fix: x"`, app, app)).toContain(
      "pathspec",
    );
  });

  it("allows a pathspec commit, a command that staged every file, and other repos", () => {
    expect(checkSharedIndex(`git -C "${aios}" commit -m x -- mine.md`, app, app)).toBeNull();
    expect(checkSharedIndex(`git -C "${aios}" commit -m x mine.md`, app, app)).toBeNull();
    expect(checkSharedIndex(`cd "${aios}" && git add . && git commit -m x`, app, app)).toBeNull();
    const elsewhere = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "guard-other-"));
    expect(checkSharedIndex(`git -C "${aios}" commit -m x`, app, elsewhere)).toBeNull();
  });

  it("finds commit folders and pathspecs", () => {
    expect(pathlessCommits('git commit -F msg.txt --author "A <a@b>"', app)).toHaveLength(1);
    expect(pathlessCommits("git commit -m x a.ts", app)).toEqual([]);
    expect(pathlessCommits('echo "commit"', app)).toEqual([]);
  });
});
