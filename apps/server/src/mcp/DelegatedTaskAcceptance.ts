import type { OrchestratorMcpAcceptanceResult } from "@t3tools/contracts";
import * as KeyedLock from "@t3tools/shared/KeyedLock";
import * as NodeProcess from "node:process";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as SqlClient from "effect/sql/SqlClient";

import * as ProcessRunner from "../processRunner.ts";

const OUTPUT_TAIL_CHARS = 2_000;
const CHECK_TIMEOUT = "5 minutes";

export class DelegatedTaskAcceptance extends Context.Service<
  DelegatedTaskAcceptance,
  {
    /** Remember the check for a task. A repeat registration keeps the first. */
    readonly register: (taskId: string, command: string) => Effect.Effect<void>;
    /**
     * Verdict for a task, running the check in `cwd` the first time. None when the
     * task has no check. Later calls return the stored verdict without a rerun.
     */
    readonly evaluate: (
      taskId: string,
      cwd: string | null,
      checkedAt: string,
    ) => Effect.Effect<Option.Option<OrchestratorMcpAcceptanceResult>>;
    /** The task's check and its verdict so far, without running it. */
    readonly lookup: (taskId: string) => Effect.Effect<
      Option.Option<{
        readonly command: string;
        readonly result: OrchestratorMcpAcceptanceResult | null;
      }>
    >;
  }
>()("t3/mcp/DelegatedTaskAcceptance") {}

// Agents on Windows write PowerShell, which cmd can exit 0 on without running the check. It goes
// in encoded, so no quoting changes it. An error, or a last command that failed, fails the check.
const powershellArgs = (command: string) => [
  "-NoProfile",
  "-NonInteractive",
  "-EncodedCommand",
  Buffer.from(
    `$ErrorActionPreference = 'Stop'\n$ProgressPreference = 'SilentlyContinue'\n${command}\nif (-not $?) { exit 1 }\nexit [int]$LASTEXITCODE`,
    "utf16le",
  ).toString("base64"),
];

const shellInvocations = (command: string) =>
  NodeProcess.platform === "win32"
    ? ["pwsh.exe", "powershell.exe"].map((shell) => ({
        command: shell,
        args: powershellArgs(command),
      }))
    : [{ command: "sh", args: ["-c", command] }];

const tail = (text: string) =>
  text.length > OUTPUT_TAIL_CHARS ? text.slice(text.length - OUTPUT_TAIL_CHARS) : text;

interface AcceptanceRow {
  readonly command: string;
  readonly verdict: "pass" | "fail" | "error" | null;
  readonly exit_code: number | null;
  readonly output_tail: string | null;
}

/** @public Service construction is part of the canonical Effect module API. */
export const make = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const processes = yield* ProcessRunner.ProcessRunner;

  const run = (command: string, cwd: string | null) =>
    cwd === null
      ? Effect.succeed({
          verdict: "error" as const,
          exitCode: null,
          outputTail: "The task has no worktree to run the check in.",
        })
      : Effect.firstSuccessOf(
          // The next shell is tried only when one cannot start.
          shellInvocations(command).map((invocation) =>
            processes.run({
              ...invocation,
              cwd,
              timeout: CHECK_TIMEOUT,
              timeoutBehavior: "timedOutResult",
              outputMode: "truncate",
              maxOutputBytes: 64 * 1024,
            }),
          ),
        ).pipe(
          Effect.map((output) => ({
            verdict: output.timedOut
              ? ("error" as const)
              : output.code === 0
                ? ("pass" as const)
                : ("fail" as const),
            exitCode: output.code === null ? null : Number(output.code),
            outputTail: output.timedOut
              ? `The check timed out after ${CHECK_TIMEOUT}.`
              : tail(`${output.stdout}${output.stderr}`),
          })),
          Effect.catch((error) =>
            Effect.succeed({
              verdict: "error" as const,
              exitCode: null,
              outputTail: tail(error.message),
            }),
          ),
        );

  // The finishing helper and a status read can ask at once; the check still runs once.
  const lock = yield* KeyedLock.make<string>();
  const readRow = (taskId: string) =>
    sql<AcceptanceRow>`
      SELECT command, verdict, exit_code, output_tail
      FROM delegated_task_acceptance WHERE task_id = ${taskId}
    `.pipe(Effect.map((rows) => rows[0]));
  const resultOf = (row: AcceptanceRow): OrchestratorMcpAcceptanceResult | null =>
    row.verdict === null
      ? null
      : {
          command: row.command,
          verdict: row.verdict,
          exitCode: row.exit_code,
          outputTail: row.output_tail ?? "",
        };

  return DelegatedTaskAcceptance.of({
    register: (taskId, command) =>
      sql`
        INSERT INTO delegated_task_acceptance (task_id, command)
        VALUES (${taskId}, ${command})
        ON CONFLICT(task_id) DO NOTHING
      `.pipe(
        Effect.asVoid,
        Effect.catch((error) => Effect.logWarning("acceptance check not saved", error)),
      ),
    lookup: (taskId) =>
      readRow(taskId).pipe(
        Effect.map((row) =>
          row === undefined
            ? Option.none()
            : Option.some({ command: row.command, result: resultOf(row) }),
        ),
        Effect.catch((error) =>
          Effect.logWarning("acceptance check failed to read", error).pipe(
            Effect.as(Option.none()),
          ),
        ),
      ),
    evaluate: (taskId, cwd, checkedAt) =>
      lock.withLock(
        taskId,
        Effect.gen(function* () {
          const row = yield* readRow(taskId);
          if (row === undefined) return Option.none();
          const stored = resultOf(row);
          if (stored !== null) return Option.some(stored);
          const result = yield* run(row.command, cwd);
          yield* sql`
            UPDATE delegated_task_acceptance
            SET verdict = ${result.verdict}, exit_code = ${result.exitCode},
              output_tail = ${result.outputTail}, checked_at = ${checkedAt}
            WHERE task_id = ${taskId}
          `.pipe(
            // The check ran, so its verdict still goes out. The next call runs the check again.
            Effect.catch((error) => Effect.logWarning("acceptance verdict not saved", error)),
          );
          return Option.some({ command: row.command, ...result });
        }).pipe(
          Effect.catch((error) =>
            Effect.logWarning("acceptance check not read", error).pipe(Effect.as(Option.none())),
          ),
        ),
      ),
  });
});

export const layer = Layer.effect(DelegatedTaskAcceptance, make);
