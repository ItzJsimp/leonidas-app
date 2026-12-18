import {
  CommandId,
  MessageId,
  resolveProjectProviderInstanceEnabled,
  type RunId,
  type ServerSettings as ServerSettingsValue,
  type ThreadId,
} from "@t3tools/contracts";
import * as DateTime from "effect/DateTime";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as FiberMap from "effect/FiberMap";
import * as Stream from "effect/Stream";

import { forkParked } from "../serverActivation.ts";
import * as ServerSettings from "../serverSettings.ts";
import {
  idleCompactionWindow,
  RETRO_COMMAND,
  RETRO_WINDOW,
  type IdleWindowOptions,
} from "./IdleCompaction.ts";
import * as Orchestrator from "./Orchestrator.ts";
import * as ProjectionStore from "./ProjectionStore.ts";

/**
 * Beta: when a Claude run completes, waits until shortly before its prompt
 * cache expires and sends `/compact` as a visible T3 Code turn. A second job
 * sends a retro turn the same way, earlier, for chats over 200K tokens. Timers
 * live in memory, so a server restart skips turns that were still waiting.
 */
interface IdleJob {
  readonly name: string;
  readonly enabled: (current: ServerSettingsValue) => boolean;
  readonly window?: IdleWindowOptions;
  readonly text: string;
  /** One compaction per completed run, but one retro per thread. */
  readonly commandSuffix: (runId: RunId) => string;
}

const COMPACT_JOB: IdleJob = {
  name: "compact",
  enabled: (current) => current.compactIdleThreads,
  text: "/compact",
  commandSuffix: (runId) => `:${runId}`,
};

const RETRO_JOB: IdleJob = {
  name: "retro",
  enabled: (current) => current.retroIdleThreads,
  window: RETRO_WINDOW,
  text: RETRO_COMMAND,
  commandSuffix: () => "",
};

export const make = Effect.gen(function* () {
  const orchestrator = yield* Orchestrator.OrchestratorV2;
  const projections = yield* ProjectionStore.ProjectionStoreV2;
  const settings = yield* ServerSettings.ServerSettingsService;

  const actWhenDue = Effect.fn("IdleCompactionService.actWhenDue")(
    function* (job: IdleJob, threadId: ThreadId, runId: RunId) {
      // Loops once after the wait: the thread may have moved on.
      while (true) {
        const current = yield* settings.getSettings;
        if (!job.enabled(current)) return;
        const records = yield* projections.getThreadRecords(
          threadId,
          [
            "runs",
            "messages",
            "providerThreads",
            "providerTurns",
            "runtimeRequests",
            "turnItems",
            "contextTransfers",
          ],
          { messageRunIds: [runId], turnItemStatuses: ["pending", "running", "waiting"] },
        );
        if (
          !resolveProjectProviderInstanceEnabled(
            current,
            records.thread.projectId,
            records.thread.providerInstanceId,
          )
        )
          return;
        const nowMs = DateTime.toEpochMillis(yield* DateTime.now);
        const window = idleCompactionWindow(records, nowMs, job.window);
        if (window?.runId !== runId) return;
        if (nowMs < window.startMs) {
          yield* Effect.sleep(Duration.millis(window.startMs - nowMs));
          continue;
        }
        yield* orchestrator.dispatch({
          type: "message.dispatch",
          // Even across duplicate events, the suffix sets how often this fires.
          commandId: CommandId.make(
            `server:idle-${job.name}:${threadId}${job.commandSuffix(runId)}`,
          ),
          messageId: MessageId.make(`idle-${job.name}:${threadId}${job.commandSuffix(runId)}`),
          threadId,
          text: job.text,
          attachments: [],
          createdBy: "agent",
          creationSource: "server",
          dispatchMode: { type: "start_immediately" },
        });
        return;
      }
    },
    (effect, job, threadId) =>
      effect.pipe(
        Effect.catch((cause) =>
          Effect.logWarning("idle action skipped", { job: job.name, threadId, cause }),
        ),
      ),
  );

  const start = Effect.fn("IdleCompactionService.start")(function* () {
    // Keyed by job and thread: a newer completed run replaces the waiting timer.
    const timers = yield* FiberMap.make<string>();
    yield* forkParked(
      Stream.runForEach(orchestrator.streamDomainEvents, (event) =>
        event.type === "run.updated" && event.payload.status === "completed"
          ? Effect.forEach(
              [COMPACT_JOB, RETRO_JOB],
              (job) =>
                FiberMap.run(
                  timers,
                  `${job.name}:${event.threadId}`,
                  actWhenDue(job, event.threadId, event.payload.id),
                ),
              { discard: true },
            )
          : Effect.void,
      ),
    );
  });
  return { start };
});
