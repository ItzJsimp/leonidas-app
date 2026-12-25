import * as HostProcess from "@t3tools/shared/HostProcess";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, describe, it } from "@effect/vitest";
import * as NodeSqliteClient from "@t3tools/shared/nodeSqliteClient";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Path from "effect/Path";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as SqlClient from "effect/sql/SqlClient";

import { runMigrations } from "../persistence/Migrations.ts";
import * as ProcessRunner from "../processRunner.ts";
import { checkFolder } from "../subagents/projectChatDelegation.ts";
import { DelegatedTaskAcceptance, layer } from "./DelegatedTaskAcceptance.ts";

const at = "2026-10-14T12:00:00.000Z";

const fakeRunner = (code: number | null, stdout: string, calls: Array<string | undefined>) =>
  Layer.succeed(ProcessRunner.ProcessRunner, {
    run: (input) =>
      Effect.sync(() => {
        calls.push(input.cwd);
        return {
          stdout,
          stderr: "",
          code: code as never,
          timedOut: false,
          stdoutTruncated: false,
          stderrTruncated: false,
          stdoutInvalidUtf8: false,
          stderrInvalidUtf8: false,
        };
      }),
  });

const run = <A, E>(
  runner: Layer.Layer<ProcessRunner.ProcessRunner>,
  effect: Effect.Effect<A, E, DelegatedTaskAcceptance | SqlClient.SqlClient>,
) =>
  Effect.gen(function* () {
    yield* runMigrations();
    return yield* effect;
  }).pipe(
    Effect.provide(
      layer.pipe(
        Layer.provideMerge(runner),
        Layer.provideMerge(NodeSqliteClient.layer({ filename: ":memory:" })),
      ),
    ),
  );

describe("DelegatedTaskAcceptance", () => {
  it.effect("returns none for a task without a check", () =>
    run(
      fakeRunner(0, "", []),
      Effect.gen(function* () {
        const acceptance = yield* DelegatedTaskAcceptance;
        assert.isTrue(Option.isNone(yield* acceptance.evaluate("t1", "/work", at)));
      }),
    ),
  );

  it.effect("passes on exit 0, fails otherwise, and runs each check once", () => {
    const calls: Array<string | undefined> = [];
    return run(
      fakeRunner(0, "all good", calls),
      Effect.gen(function* () {
        const acceptance = yield* DelegatedTaskAcceptance;
        yield* acceptance.register("t1", "npm test");
        yield* acceptance.register("t1", "a different command");
        const first = yield* acceptance.evaluate("t1", "/work", at);
        const second = yield* acceptance.evaluate("t1", "/elsewhere", at);
        assert.deepStrictEqual(first, second);
        assert.deepStrictEqual(Option.getOrNull(first), {
          command: "npm test",
          verdict: "pass",
          exitCode: 0,
          outputTail: "all good",
        });
        assert.deepStrictEqual(calls, ["/work"]);
      }),
    );
  });

  it.effect("reports fail for a nonzero exit", () =>
    run(
      fakeRunner(2, "1 test failed", []),
      Effect.gen(function* () {
        const acceptance = yield* DelegatedTaskAcceptance;
        yield* acceptance.register("t1", "npm test");
        const result = Option.getOrNull(yield* acceptance.evaluate("t1", "/work", at));
        assert.deepStrictEqual([result?.verdict, result?.exitCode], ["fail", 2]);
      }),
    ),
  );

  it.effect("still reports a verdict that could not be saved", () =>
    run(
      fakeRunner(1, "1 test failed", []),
      Effect.gen(function* () {
        const acceptance = yield* DelegatedTaskAcceptance;
        const sql = yield* SqlClient.SqlClient;
        yield* acceptance.register("t1", "npm test");
        yield* sql`CREATE TRIGGER refuse BEFORE UPDATE ON delegated_task_acceptance
          BEGIN SELECT RAISE(ABORT, 'database is locked'); END`;
        const result = Option.getOrNull(yield* acceptance.evaluate("t1", "/work", at));
        assert.strictEqual(result?.verdict, "fail");
      }),
    ),
  );

  it.effect("reports error when the task has no folder to run in", () => {
    const calls: Array<string | undefined> = [];
    return run(
      fakeRunner(0, "", calls),
      Effect.gen(function* () {
        const acceptance = yield* DelegatedTaskAcceptance;
        yield* acceptance.register("t1", "npm test");
        const result = Option.getOrNull(yield* acceptance.evaluate("t1", null, at));
        assert.strictEqual(result?.verdict, "error");
        assert.deepStrictEqual(calls, []);
      }),
    );
  });
});

// A real shell and two real folders: the check must read the worktree's file, not the project's.
it.live("checks a worktree helper in its worktree, and fails when that is unknown", () =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const folder = Effect.fn("acceptanceTest.folder")(function* (text: string) {
      const directory = yield* fs.makeTempDirectoryScoped({ prefix: "acceptance-" });
      yield* fs.writeFileString(path.join(directory, "marker.txt"), text);
      return directory;
    });
    const root = yield* folder("main folder");
    const worktreePath = yield* folder("helper edit");
    const task = {
      workspaceStrategy: { type: "worktree" as const, baseRef: "HEAD" },
      branch: "t3/helper",
    };
    const platform = yield* HostProcess.Platform;
    const command =
      platform === "win32"
        ? 'findstr /c:"helper edit" marker.txt'
        : "grep -q 'helper edit' marker.txt";
    yield* runMigrations();
    const acceptance = yield* DelegatedTaskAcceptance;
    const verdict = (id: string, cwd: string | null) =>
      acceptance.register(id, command).pipe(
        Effect.andThen(acceptance.evaluate(id, cwd, at)),
        Effect.map((result) => Option.getOrThrow(result).verdict),
      );
    assert.equal(
      yield* verdict("in-worktree", checkFolder({ ...task, worktreePath }, root)),
      "pass",
    );
    assert.equal(yield* verdict("in-root", root), "fail");
    assert.equal(checkFolder(task, root), null);
    assert.equal(yield* verdict("unknown", checkFolder(task, root)), "error");
    assert.equal(
      yield* verdict("gone", checkFolder({ ...task, worktreePath: `${root}-gone` }, root)),
      "error",
    );
  }).pipe(
    Effect.scoped,
    Effect.provide(
      layer.pipe(
        Layer.provideMerge(ProcessRunner.layer),
        Layer.provideMerge(NodeSqliteClient.layer({ filename: ":memory:" })),
        Layer.provideMerge(NodeServices.layer),
      ),
    ),
  ),
);

// The line a live helper's check used. cmd exited 0 on it while the typo was still there.
it.live("fails a PowerShell check while the typo is still in the file", () =>
  Effect.gen(function* () {
    const platform = yield* HostProcess.Platform;
    if (platform !== "win32") return;
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const folder = yield* fs.makeTempDirectoryScoped({ prefix: "acceptance-ps-" });
    const readme = path.join(folder, "README.md");
    const command =
      "if (Select-String -Path README.md -Pattern 'tset' -Quiet) { exit 1 } else { exit 0 }";
    yield* runMigrations();
    const acceptance = yield* DelegatedTaskAcceptance;
    const verdict = (id: string, check: string) =>
      acceptance.register(id, check).pipe(
        Effect.andThen(acceptance.evaluate(id, folder, at)),
        Effect.map((result) => Option.getOrThrow(result).verdict),
      );
    yield* fs.writeFileString(readme, "a tset file");
    assert.equal(yield* verdict("typo", command), "fail");
    yield* fs.writeFileString(readme, "a test file");
    assert.equal(yield* verdict("fixed", command), "pass");
    assert.equal(yield* verdict("broken", "if ((( {"), "fail");
    assert.equal(yield* verdict("unknown", "no-such-command-here"), "fail");
    assert.equal(yield* verdict("missing-file", "Get-Content nope.txt; 'ok'"), "fail");
  }).pipe(
    Effect.scoped,
    Effect.provide(
      layer.pipe(
        Layer.provideMerge(ProcessRunner.layer),
        Layer.provideMerge(NodeSqliteClient.layer({ filename: ":memory:" })),
        Layer.provideMerge(NodeServices.layer),
      ),
    ),
  ),
);
