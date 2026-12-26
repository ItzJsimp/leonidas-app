import {
  CommandId,
  MessageId,
  type OrchestrationV2ThreadShell,
  type RunId,
  type ServerRestartPauseStatus,
  type ThreadId,
} from "@t3tools/contracts";
import { backgroundCommandText } from "@t3tools/shared/describeCommand";
import { hasHoldingTaskCommand } from "@t3tools/shared/orchestrationV2PendingBackgroundWork";
import * as Clock from "effect/Clock";
import * as Context from "effect/Context";
import * as Deferred from "effect/Deferred";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Ref from "effect/Ref";

import * as Orchestrator from "./Orchestrator.ts";
import * as ProjectionStore from "./ProjectionStore.ts";

const RESTART_PAUSE_MESSAGE = [
  "Leonidas must restart to apply an update.",
  "Go to the nearest safe point: let a short command finish, and start no new long command, subagent or edit.",
  "Then call `leo_restart_ready`. It waits for the restart. You continue from the same point after it.",
].join(" ");

/** Some harnesses drop a tool call at 3 minutes, so one wait stays shorter. */
const HOLD = Duration.seconds(150);
/** A run that still starts has nothing to receive the message yet, so a failed one goes out again. */
const ASK_AGAIN_MS = 10_000;
/** The app asks its owner at 5 minutes. A pause this old lost its app window. */
const ABANDONED_MS = 20 * 60 * 1_000;

interface Pause {
  readonly startedAtMs: number;
  /** When each run may be asked again. A delivered message sets Infinity, so a run gets it once. */
  readonly asked: ReadonlyMap<RunId, number>;
  readonly ready: ReadonlySet<ThreadId>;
  readonly released: Deferred.Deferred<void>;
}

/**
 * Brings running agents to a safe point before the app restarts. An agent at a safe point waits
 * inside a tool call, so its turn stays open and RestartContinuation resumes it. Ending the turn
 * instead would tell a parent agent that its helper is done.
 */
export class RestartPauseService extends Context.Service<
  RestartPauseService,
  {
    /** Starts a pause or joins the running one. */
    readonly start: Effect.Effect<ServerRestartPauseStatus>;
    readonly status: Effect.Effect<ServerRestartPauseStatus>;
    /** Lets every waiting agent continue with no restart. */
    readonly cancel: Effect.Effect<ServerRestartPauseStatus>;
    readonly hold: (threadId: ThreadId) => Effect.Effect<string>;
  }
>()("t3/orchestration-v2/RestartPauseService") {}

const make = Effect.gen(function* () {
  const orchestrator = yield* Orchestrator.OrchestratorV2;
  const projections = yield* ProjectionStore.ProjectionStoreV2;
  const current = yield* Ref.make<Pause | null>(null);

  const release = Effect.gen(function* () {
    const pause = yield* Ref.getAndSet(current, null);
    if (pause !== null) yield* Deferred.succeed(pause.released, undefined);
  });

  const markAsked = (runIds: ReadonlyArray<RunId>, nextAtMs: number) =>
    Ref.update(current, (pause) =>
      pause === null
        ? null
        : {
            ...pause,
            asked: new Map([...pause.asked, ...runIds.map((id) => [id, nextAtMs] as const)]),
          },
    );

  const ask = (threadId: ThreadId, runId: RunId, nowMs: number) =>
    orchestrator
      .dispatch({
        type: "message.dispatch",
        commandId: CommandId.make(`server:restart-pause:${runId}:${nowMs}`),
        messageId: MessageId.make(`message:restart-pause:${runId}`),
        threadId,
        text: RESTART_PAUSE_MESSAGE,
        attachments: [],
        createdBy: "system",
        creationSource: "server",
        dispatchMode: { type: "steer_active", targetRunId: runId },
      })
      .pipe(
        Effect.andThen(markAsked([runId], Number.POSITIVE_INFINITY)),
        // A run that takes no message stays on the waiting list, and the owner decides.
        Effect.catchCause((cause) =>
          Effect.logWarning("restart pause message not delivered", { threadId, runId, cause }),
        ),
        Effect.forkDetach,
      );

  /**
   * Background commands that a restart would stop. A chat with an active run hides its commands
   * from the shell, so its provider's own list is read. A foreground command is not in that list:
   * its agent lets it finish before the safe point.
   */
  const liveCommands = (
    threads: ReadonlyArray<
      Pick<OrchestrationV2ThreadShell, "id" | "title" | "activeRunId" | "pendingBackgroundTasks">
    >,
  ) =>
    Effect.forEach(threads, (thread) =>
      (thread.activeRunId === null
        ? Effect.succeed(thread.pendingBackgroundTasks ?? [])
        : projections.getThreadRecords(thread.id, ["providerThreads"]).pipe(
            Effect.map(
              (records) =>
                records.providerThreads.find(
                  (candidate) => candidate.id === records.thread.activeProviderThreadId,
                )?.pendingBackgroundTasks ?? [],
            ),
            Effect.orElseSucceed(() => []),
          )
      ).pipe(
        Effect.map((tasks) =>
          tasks.flatMap((task) =>
            task.kind === "command" && hasHoldingTaskCommand([task])
              ? [
                  {
                    threadId: thread.id,
                    title: thread.title,
                    label: backgroundCommandText(task).label,
                  },
                ]
              : [],
          ),
        ),
      ),
    ).pipe(Effect.map((commands) => commands.flat()));

  const status = Effect.gen(function* () {
    const shell = yield* projections
      .getShellSnapshot()
      .pipe(Effect.orElseSucceed(() => ({ threads: [] })));
    const commands = yield* liveCommands(shell.threads);
    const pause = yield* Ref.get(current);
    if (pause === null) return { active: false, readyCount: 0, waiting: [], commands };
    const nowMs = yield* Clock.currentTimeMillis;
    if (nowMs - pause.startedAtMs > ABANDONED_MS) {
      yield* release;
      return { active: false, readyCount: 0, waiting: [], commands };
    }
    // A thread that only waits for background work has no turn to pause. Its agent gets the restart note.
    const running = shell.threads.flatMap((thread) =>
      thread.activeRunId !== null &&
      (thread.activityRunStatus === "running" ||
        thread.activityRunStatus === "starting" ||
        thread.activityRunStatus === "preparing")
        ? [
            {
              threadId: thread.id,
              title: thread.title,
              runId: thread.activeRunId,
              // shortcut: a secret request also counts here, and a restart still closes that one.
              atQuestion:
                thread.pendingRuntimeRequest?.kind === "user_input" &&
                thread.pendingRuntimeRequest.blocking !== false,
            },
          ]
        : [],
    );
    // A chat that waits for the owner's answer does nothing now and cannot read the message. Its question survives.
    const paused = (run: (typeof running)[number]) =>
      run.atQuestion || pause.ready.has(run.threadId);
    const askable = running.filter(
      (run) => !run.atQuestion && (pause.asked.get(run.runId) ?? 0) <= nowMs,
    );
    if (askable.length > 0) {
      yield* markAsked(
        askable.map((run) => run.runId),
        nowMs + ASK_AGAIN_MS,
      );
      yield* Effect.logInfo("restart pause: asked agents to reach a safe point", {
        threads: askable.map((run) => run.title),
      });
      yield* Effect.forEach(askable, (run) => ask(run.threadId, run.runId, nowMs), {
        discard: true,
      });
    }
    const waiting = running.filter((run) => !paused(run));
    return {
      active: true,
      readyCount: running.length - waiting.length,
      waiting: waiting.map(({ threadId, title }) => ({ threadId, title })),
      commands,
    };
  }).pipe(Effect.withSpan("RestartPauseService.status"));

  return RestartPauseService.of({
    status,
    start: Effect.gen(function* () {
      const released = yield* Deferred.make<void>();
      const startedAtMs = yield* Clock.currentTimeMillis;
      yield* Ref.update(
        current,
        (pause): Pause => pause ?? { startedAtMs, asked: new Map(), ready: new Set(), released },
      );
      return yield* status;
    }),
    cancel: release.pipe(Effect.andThen(status)),
    hold: Effect.fn("RestartPauseService.hold")(function* (threadId) {
      const pause = yield* Ref.updateAndGet(current, (latest) =>
        latest === null ? null : { ...latest, ready: new Set([...latest.ready, threadId]) },
      );
      if (pause === null) return "No restart is planned. Continue your work.";
      yield* Effect.logInfo("restart pause: an agent is at a safe point", {
        threadId,
        seconds: Math.round(((yield* Clock.currentTimeMillis) - pause.startedAtMs) / 1_000),
      });
      const forget = Ref.update(current, (latest) =>
        latest === null
          ? null
          : { ...latest, ready: new Set([...latest.ready].filter((id) => id !== threadId)) },
      );
      const done = yield* Deferred.await(pause.released).pipe(
        Effect.as(true),
        Effect.timeoutOrElse({ duration: HOLD, orElse: () => Effect.succeed(false) }),
        // A stopped turn is not at a safe point any more.
        Effect.onInterrupt(() => forget),
      );
      return done
        ? "The restart was cancelled. Continue your work."
        : "The restart has not happened yet. Call `leo_restart_ready` again now.";
    }),
  });
});

export const layer = Layer.effect(RestartPauseService, make);
