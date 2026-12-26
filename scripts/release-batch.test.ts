// @effect-diagnostics nodeBuiltinImport:off - The test runs a shell script against a temporary git repository.
import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import { afterAll, beforeAll, expect, it, vi } from "vite-plus/test";

const script = NodePath.resolve(import.meta.dirname, "release-batch.sh").replaceAll("\\", "/");
const gitBash = String.raw`C:\Program Files\Git\bin\bash.exe`;
// On Windows, a plain "bash" can be the WSL one, which cannot see this repository.
const bash = NodeFS.existsSync(gitBash) ? gitBash : "bash";
// 2026-12-26 08:05 and 12:05 in Arizona.
const EIGHT_AM = 1798297500;
const NOON = 1798311900;
vi.setConfig({ testTimeout: 30_000, hookTimeout: 30_000 });
let repo = "";
const shas: string[] = [];

const git = (...args: string[]) =>
  NodeChildProcess.execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", ...args], {
    cwd: repo,
    encoding: "utf8",
  }).trim();
const commit = (file: string, message: string) => {
  NodeFS.writeFileSync(NodePath.join(repo, file), message);
  git("add", file);
  git("commit", "-q", "-m", message);
  shas.push(git("rev-parse", "HEAD"));
};

const run = (input: { now: number; passed: string[]; published?: string; paused?: boolean }) =>
  NodeChildProcess.execFileSync(bash, ["-c", `PATH="$PWD/bin:$PATH" bash "${script}"`], {
    cwd: repo,
    encoding: "utf8",
    env: {
      ...process.env,
      NOW: String(input.now),
      PAUSED: String(input.paused ?? false),
      GITHUB_REPOSITORY: "o/r",
      FAKE_PASSED: input.passed.join("\n"),
      FAKE_PUBLISHED: input.published ?? "2026-12-25T15:10:00Z",
    },
  });

beforeAll(() => {
  repo = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "release-batch-"));
  git("init", "-q");
  commit("a.ts", "one");
  git("tag", "v1.0.0");
  commit("a.ts", "two");
  commit("a.ts", "three");
  NodeFS.mkdirSync(NodePath.join(repo, "bin"));
  NodeFS.writeFileSync(
    NodePath.join(repo, "bin/gh"),
    `#!/usr/bin/env bash
case "$*" in
  "release list"*) printf 'v1.0.0\\t%s\\n' "$FAKE_PUBLISHED" ;;
  *team-release.yml*status*) echo 0 ;;
  "run list --workflow ci.yml"*) echo "$FAKE_PASSED" ;;
  *) echo "gh $*" ;;
esac
`,
    { mode: 0o755 },
  );
});
afterAll(() => NodeFS.rmSync(repo, { recursive: true, force: true }));

it("releases main at 8 when its newest commit passed", () => {
  expect(run({ now: EIGHT_AM, passed: [shas[2]!, shas[1]!] })).toContain("--ref main");
});
it("releases the newest passing commit when a newer one did not pass", () => {
  const out = run({ now: EIGHT_AM, passed: [shas[1]!, shas[0]!] });
  expect(out).toContain(`Releasing ${shas[1]!.slice(0, 10)} from release-cut`);
  expect(out).toContain("--ref release-cut");
});
it("waits between slots, after a release in this slot, when paused, and when nothing new passed", () => {
  const passed = [shas[2]!];
  expect(run({ now: NOON, passed })).toContain("Next release is at");
  expect(run({ now: EIGHT_AM, passed, published: "2026-12-26T15:02:00Z" })).toContain("already");
  expect(run({ now: EIGHT_AM, passed, paused: true })).toContain("Paused");
  expect(run({ now: EIGHT_AM, passed: [shas[0]!] })).toContain("No commit since");
});
it("releases an urgent commit at any time", () => {
  commit("a.ts", "four\n\nRelease-Urgent: crash");
  expect(run({ now: NOON, passed: [shas[3]!] })).toContain("urgent=1");
});
