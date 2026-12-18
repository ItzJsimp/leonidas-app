import { CommandId, MessageId, type ThreadId } from "@t3tools/contracts";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as Stream from "effect/Stream";

import * as ServerSettings from "../serverSettings.ts";
import { archiveRetroDue, RETRO_COMMAND } from "./IdleCompaction.ts";
import * as Orchestrator from "./Orchestrator.ts";

const RETRO_MESSAGE_PREFIX = "archive-retro:";
const RETRO_ENDED = new Set(["completed", "interrupted", "failed", "cancelled", "rolled_back"]);

/**
 * Archive with a retro first. `start` returns the retro turn's sequence when it
 * sent a retro, and the thread archives itself when that run ends. It returns
 * null when the caller should archive at once: setting off, chat too small, or
 * cache cold. A second call while a retro runs (the Skip button) interrupts the
 * retro and returns the interrupt's sequence, so the thread archives at once.
 */
export const make = Effect.gen(function* () {
  const orchestrator = yield* Orchestrator.OrchestratorV2;
  const settings = yield* ServerSettings.ServerSettingsService;
  // Detached: the waiting fiber must outlive the archive request that started it.
  const waiting = new Map<ThreadId, Fiber.Fiber<unknown, unknown>>();

  const drop = (threadId: ThreadId) => {
    const fiber = waiting.get(threadId);
    waiting.delete(threadId);
    return fiber === undefined ? Effect.void : Fiber.interrupt(fiber);
  };

  const start = Effect.fn("ArchiveRetro.start")(function* (threadId: ThreadId) {
    if (waiting.has(threadId)) {
      // Skip: stop the retro. The waiting fiber archives the thread when its run ends.
      const { runs } = yield* orchestrator.getThreadRecords(threadId, ["runs"]);
      const retroRun = runs.find((run) => run.userMessageId.startsWith(RETRO_MESSAGE_PREFIX));
      if (retroRun !== undefined && !RETRO_ENDED.has(retroRun.status))
        return yield* orchestrator.dispatch({
          type: "run.interrupt",
          commandId: CommandId.make(`server:archive-retro-skip:${threadId}:${retroRun.id}`),
          threadId,
          runId: retroRun.id,
        });
      yield* drop(threadId);
      return null;
    }
    if (!(yield* settings.getSettings).retroBeforeArchive) return null;
    const { runs } = yield* orchestrator.getThreadRecords(threadId, ["runs"]);
    const latestRun = runs.reduce<(typeof runs)[number] | null>(
      (latest, run) => (latest === null || run.ordinal > latest.ordinal ? run : latest),
      null,
    );
    if (latestRun === null) return null;
    const records = yield* orchestrator.getThreadRecords(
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
      { messageRunIds: [latestRun.id], turnItemStatuses: ["pending", "running", "waiting"] },
    );
    if (!archiveRetroDue(records, DateTime.toEpochMillis(yield* DateTime.now))) return null;
    const messageId = MessageId.make(`${RETRO_MESSAGE_PREFIX}${threadId}:${latestRun.id}`);
    // Wait on the retro's own run, so a later turn never archives the thread.
    const fiber = yield* orchestrator.streamDomainEvents.pipe(
      Stream.filter(
        (event) =>
          event.type === "run.updated" &&
          event.threadId === threadId &&
          event.payload.userMessageId === messageId &&
          RETRO_ENDED.has(event.payload.status),
      ),
      Stream.take(1),
      Stream.runDrain,
      Effect.andThen(
        orchestrator.dispatch({
          type: "thread.archive",
          commandId: CommandId.make(`server:archive-retro:${threadId}:${latestRun.id}`),
          threadId,
        }),
      ),
      Effect.catch((cause) => Effect.logWarning("archive after retro failed", { threadId, cause })),
      Effect.ensuring(Effect.sync(() => waiting.delete(threadId))),
      Effect.forkDetach,
    );
    waiting.set(threadId, fiber);
    return yield* orchestrator.dispatch({
      type: "message.dispatch",
      commandId: CommandId.make(`server:archive-retro:${threadId}:${latestRun.id}:retro`),
      messageId,
      threadId,
      text: RETRO_COMMAND,
      attachments: [],
      createdBy: "agent",
      creationSource: "server",
      dispatchMode: { type: "start_immediately" },
    });
  });

  // A failed check or send must never block the archive the user asked for.
  return {
    start: (threadId: ThreadId) =>
      start(threadId).pipe(
        Effect.catch((cause) =>
          drop(threadId).pipe(
            Effect.andThen(Effect.logWarning("retro before archive skipped", { threadId, cause })),
            Effect.as(null),
          ),
        ),
      ),
  };
});
