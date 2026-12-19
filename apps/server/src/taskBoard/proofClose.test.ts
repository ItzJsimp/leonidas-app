// @effect-diagnostics nodeBuiltinImport:off - a temp Git repo is a plain Node fixture.
import { describe, expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";

import type * as ProcessRunner from "../processRunner.ts";
import { gitRunLanded } from "./proofClose.ts";

const git = (cwd: string, ...args: string[]) =>
  NodeChildProcess.execFileSync("git", args, { cwd, encoding: "utf8" });

// Runs real Git, so the test covers the actual `--not origin/main` range.
const runner = {
  run: ({ args, cwd }: { args: ReadonlyArray<string>; cwd: string }) =>
    Effect.sync(() => {
      try {
        return { code: 0, stdout: git(cwd, ...args), stderr: "" };
      } catch {
        return { code: 1, stdout: "", stderr: "" };
      }
    }),
} as unknown as ProcessRunner.ProcessRunner["Service"];

describe("gitRunLanded", () => {
  it.effect("is false until the run's commit reaches origin/main, and true with no commits", () =>
    Effect.gen(function* () {
      const root = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "proof-"));
      try {
        const origin = NodePath.join(root, "origin.git");
        const work = NodePath.join(root, "work");
        git(root, "init", "--bare", "-b", "main", origin);
        git(root, "clone", "-q", origin, work);
        git(work, "config", "user.email", "t@example.com");
        git(work, "config", "user.name", "t");
        git(work, "commit", "-q", "--allow-empty", "-m", "base");
        git(work, "push", "-q", "origin", "HEAD:main");
        git(work, "fetch", "-q", "origin");
        const since = "1970-01-01T00:00:00Z";
        expect(yield* gitRunLanded(runner, work, since, null)).toBe(true);
        git(work, "commit", "-q", "--allow-empty", "-m", "work");
        expect(yield* gitRunLanded(runner, work, since, null)).toBe(false);
        git(work, "push", "-q", "origin", "HEAD:main");
        git(work, "fetch", "-q", "origin");
        expect(yield* gitRunLanded(runner, work, since, null)).toBe(true);
        expect(yield* gitRunLanded(runner, root, since, null)).toBe(false);
      } finally {
        NodeFS.rmSync(root, { recursive: true, force: true });
      }
    }),
  );
});
