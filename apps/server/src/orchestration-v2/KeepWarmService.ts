import {
  CommandId,
  MessageId,
  resolveProjectProviderInstanceEnabled,
  type RunId,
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
  KEEP_WARM_MESSAGE_PREFIX,
  KEEP_WARM_PING_TEXT,
  keepWarmPingMissed,
  keepWarmWindow,
} from "./KeepWarm.ts";
import * as Orchestrator from "./Orchestrator.ts";
import * as ProjectionStore from "./ProjectionStore.ts";

/**
 * While a thread's keep-warm switch is on, waits until shortly before its
 * prompt cache expires and sends a tiny visible turn so the cache stays warm.
 * A ping that reads little from cache turns the switch off. Timers live in
 * memory, so after a server restart pings resume at the thread's next completed
 * run or when the switch is set again. The end time itself is stored.
 */
export const make = Effect.gen(function* () {
  const orchestrator = yield* Orchestrator.OrchestratorV2;
  const projections = yield* ProjectionStore.ProjectionStoreV2;
  const settings = yield* ServerSettings.ServerSettingsService;

  const pingWhenDue = Effect.fn("KeepWarmService.pingWhenDue")(
    function* (threadId: ThreadId, runId: RunId) {
      // Most runs belong to threads with the switch off: read only the thread row for them.
      const head = yield* projections.getThreadRecords(threadId, []);
      if (head.thread.keepWarmUntil == null) return;
      // Loops once after the wait: the thread may have moved on.
      while (true) {
        const current = yield* settings.getSettings;
        const records = yield* projections.getThreadRecords(
          threadId,
          ["runs", "messages", "providerThreads", "providerTurns", "runtimeRequests", "turnItems"],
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
        const latestRun = records.runs.find((run) => run.id === runId);
        const message = records.messages.find(
          (candidate) => candidate.id === latestRun?.userMessageId,
        );
        // A finished ping that missed the cache means the next one would too.
        if (message?.id.startsWith(KEEP_WARM_MESSAGE_PREFIX) && records.thread.keepWarmUntil) {
          const usage = records.providerTurns
            .filter((turn) => turn.tokenUsage !== undefined)
            .map((turn) => turn.tokenUsage!)
            .toSorted((left, right) => Date.parse(right.updatedAt) - Date.parse(left.updatedAt))[0];
          if (usage !== undefined && keepWarmPingMissed(usage)) {
            yield* orchestrator.dispatch({
              type: "thread.keep-warm.set",
              commandId: CommandId.make(`server:keep-warm-off:${threadId}:${runId}`),
              threadId,
              until: null,
            });
            return;
          }
        }
        const window = keepWarmWindow(records, nowMs);
        if (window?.runId !== runId) return;
        if (nowMs < window.startMs) {
          yield* Effect.sleep(Duration.millis(window.startMs - nowMs));
          continue;
        }
        yield* orchestrator.dispatch({
          type: "message.dispatch",
          // One ping per completed run, even across duplicate events.
          commandId: CommandId.make(`server:keep-warm:${threadId}:${runId}`),
          messageId: MessageId.make(`${KEEP_WARM_MESSAGE_PREFIX}${threadId}:${runId}`),
          threadId,
          text: KEEP_WARM_PING_TEXT,
          attachments: [],
          createdBy: "agent",
          creationSource: "server",
          dispatchMode: { type: "start_immediately" },
        });
        return;
      }
    },
    (effect, threadId) =>
      effect.pipe(
        Effect.catch((cause) => Effect.logWarning("keep-warm skipped", { threadId, cause })),
      ),
  );

  const start = Effect.fn("KeepWarmService.start")(function* () {
    // Keyed by thread: a newer completed run or a new switch setting replaces the waiting timer.
    const timers = yield* FiberMap.make<ThreadId>();
    yield* forkParked(
      Stream.runForEach(orchestrator.streamDomainEvents, (event) => {
        if (event.type === "run.updated" && event.payload.status === "completed")
          return FiberMap.run(
            timers,
            event.threadId,
            pingWhenDue(event.threadId, event.payload.id),
          );
        if (event.type === "thread.keep-warm-set")
          return Effect.gen(function* () {
            const records = yield* projections.getThreadRecords(event.threadId, ["runs"]);
            const latest = records.runs.reduce<(typeof records.runs)[number] | null>(
              (found, run) => (found === null || run.ordinal > found.ordinal ? run : found),
              null,
            );
            if (records.thread.keepWarmUntil == null || latest === null)
              return yield* FiberMap.remove(timers, event.threadId);
            yield* FiberMap.run(timers, event.threadId, pingWhenDue(event.threadId, latest.id));
          }).pipe(
            Effect.catch((cause) =>
              Effect.logWarning("keep-warm start skipped", { threadId: event.threadId, cause }),
            ),
          );
        return Effect.void;
      }),
    );
  });
  return { start };
});
