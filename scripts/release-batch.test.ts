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
// 2026-12-26 in Pacific time.
const at = (time: string) => Date.parse(`2026-12-26T${time}:00-08:00`) / 1000;
const EIGHT_AM = at("08:05");
const NOON = at("12:05");
const EARLY = at("07:55");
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
it("releases later that day when the 8 AM run was skipped", () => {
  expect(run({ now: NOON, passed: [shas[2]!] })).toContain("--ref main");
});
it("follows summer time", () => {
  const passed = [shas[2]!];
  const july = (time: string) => Date.parse(`2027-07-01T${time}:00-07:00`) / 1000;
  expect(run({ now: july("07:55"), passed })).toContain("Next release is at");
  expect(run({ now: july("08:05"), passed })).toContain("--ref main");
});
it("waits before 8, after a release today, when paused, and when nothing new passed", () => {
  const passed = [shas[2]!];
  expect(run({ now: EARLY, passed })).toContain("Next release is at");
  const published = "2026-12-26T16:02:00Z";
  expect(run({ now: EIGHT_AM, passed, published })).toContain("already");
  expect(run({ now: at("20:05"), passed, published })).toContain("already");
  expect(run({ now: EIGHT_AM, passed, paused: true })).toContain("Paused");
  expect(run({ now: EIGHT_AM, passed: [shas[0]!] })).toContain("No commit since");
});
it("releases an urgent commit at any time", () => {
  commit("a.ts", "four\n\nRelease-Urgent: crash");
  expect(run({ now: EARLY, passed: [shas[3]!] })).toContain("urgent=1");
  // The urgent fix has not passed CI yet: older work must not go out early in its place.
  expect(run({ now: EARLY, passed: [shas[2]!] })).toContain("Next release is at");
});
