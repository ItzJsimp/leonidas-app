import {
  CommandId,
  HANDOFF_REQUEST_MESSAGE_PREFIX,
  MessageId,
  type OrchestrationV2Run,
  resolveProjectProviderInstanceEnabled,
  type RunId,
  type ServerSettings as ServerSettingsValue,
  type ThreadId,
} from "@t3tools/contracts";
import * as DateTime from "effect/DateTime";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as FiberMap from "effect/FiberMap";
import * as Option from "effect/Option";
import * as Stream from "effect/Stream";

import { EARLY_SAVE_ENGINE, ThreadDigestRepository } from "../persistence/ThreadDigests.ts";
import { forkParked } from "../serverActivation.ts";
import * as ServerSettings from "../serverSettings.ts";
import {
  AUTO_HANDOFF_MIN_CONTEXT_USE,
  contextUse,
  earlySaveWindow,
  idleCompactionWindow,
  RETRO_COMMAND,
  RETRO_WINDOW,
  type IdleWindowOptions,
} from "./IdleCompaction.ts";
import * as Orchestrator from "./Orchestrator.ts";
import {
  finalAssistantText,
  HANDOFF_BRIEF_MESSAGE_PREFIX,
  HANDOFF_BRIEF_PROMPT,
  isHandoffBriefMessageId,
  isHandoffTurnMessageId,
  splitBriefReply,
} from "./ThreadHandoff.ts";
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

const EARLY_SAVE_MESSAGE_PREFIX = `${HANDOFF_BRIEF_MESSAGE_PREFIX}early-save:`;

export const make = Effect.gen(function* () {
  const orchestrator = yield* Orchestrator.OrchestratorV2;
  const digests = yield* Effect.serviceOption(ThreadDigestRepository);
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

  /**
   * Early save: while the prompt cache is still warm, ask the agent for its handoff brief once per
   * run ordinal. A later handoff with a cold cache uses the saved brief instead of the digest.
   */
  const earlySaveWhenDue = Effect.fn("IdleCompactionService.earlySaveWhenDue")(
    function* (threadId: ThreadId, runId: RunId) {
      if (Option.isNone(digests)) return;
      // A hidden brief turn spends quota, so it runs only for users who opted into idle work.
      const opted = yield* settings.getSettings;
      if (!opted.compactIdleThreads && !opted.autoHandoff) return;
      while (true) {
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
        const nowMs = DateTime.toEpochMillis(yield* DateTime.now);
        const window = earlySaveWindow(records, nowMs);
        if (window?.runId !== runId) return;
        if (nowMs < window.startMs) {
          yield* Effect.sleep(Duration.millis(window.startMs - nowMs));
          continue;
        }
        const ordinal = records.runs.find((run) => run.id === runId)?.ordinal ?? 0;
        const saved = Option.getOrNull(yield* digests.value.get(threadId));
        if (saved?.engine === EARLY_SAVE_ENGINE && saved.upToRunOrdinal >= ordinal) return;
        const messageId = MessageId.make(`${EARLY_SAVE_MESSAGE_PREFIX}${threadId}:${ordinal}`);
        yield* orchestrator.dispatch({
          type: "message.dispatch",
          // The id repeats for one ordinal, so a replayed event cannot start a second brief turn.
          commandId: CommandId.make(`server:${messageId}`),
          messageId,
          threadId,
          text: HANDOFF_BRIEF_PROMPT,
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
        Effect.catch((cause) => Effect.logWarning("early save skipped", { threadId, cause })),
      ),
  );

  /** The early-save brief turn finished: keep its brief as the thread's digest, its notes aside. */
  const storeEarlySave = Effect.fn("IdleCompactionService.storeEarlySave")(
    function* (threadId: ThreadId, run: { readonly id: RunId; readonly userMessageId: string }) {
      if (Option.isNone(digests)) return;
      const records = yield* projections.getThreadRecords(threadId, ["runs", "turnItems"], {
        turnItemTypes: ["assistant_message"],
        turnItemRunId: run.id,
      });
      const reply = finalAssistantText(records, run.id);
      const { brief, deepNotes } = splitBriefReply(reply ?? "");
      if (brief === "") return;
      const upToRunOrdinal = Number(
        run.userMessageId.slice(run.userMessageId.lastIndexOf(":") + 1),
      );
      const now = DateTime.formatIso(yield* DateTime.now);
      yield* digests.value.put({
        threadId,
        upToRunOrdinal,
        text: brief,
        stateJson: "{}",
        engine: EARLY_SAVE_ENGINE,
        model: records.thread.modelSelection.model,
        updatedAt: now,
      });
      if (deepNotes !== null) {
        yield* digests.value.putDeepNotes({
          threadId,
          upToRunOrdinal,
          text: deepNotes,
          createdAt: now,
        });
      }
    },
    (effect, threadId) =>
      effect.pipe(
        Effect.catch((cause) => Effect.logWarning("early save not stored", { threadId, cause })),
      ),
  );

  /** Auto handoff: a run just ended with a full context, so move the chat to a fresh session. */
  const handOffWhenFull = Effect.fn("IdleCompactionService.handOffWhenFull")(
    function* (
      threadId: ThreadId,
      run: Pick<OrchestrationV2Run, "id" | "userMessageId" | "restartContinuationOfRunId">,
    ) {
      if (!(yield* settings.getSettings).autoHandoff) return;
      // The brief and first turns of a handoff end runs too, and must not start another one.
      if (isHandoffBriefMessageId(run.userMessageId) || isHandoffTurnMessageId(run.userMessageId))
        return;
      const records = yield* projections.getThreadRecords(threadId, ["runs", "providerTurns"]);
      // The user moves to a new chat, so this one must not go on with the same work. A restart
      // resumes that turn in a second run.
      const wroteHandoff = [
        run,
        ...records.runs.filter((item) => item.id === run.restartContinuationOfRunId),
      ].some((item) => item.userMessageId.startsWith(HANDOFF_REQUEST_MESSAGE_PREFIX));
      if (wroteHandoff) return;
      if (records.thread.lineage.relationshipToParent === "subagent") return;
      if (contextUse(records) < AUTO_HANDOFF_MIN_CONTEXT_USE) return;
      yield* orchestrator.dispatch({
        type: "thread.handoff",
        // One handoff per run, even across duplicate events.
        commandId: CommandId.make(`server:auto-handoff:${run.id}`),
        threadId,
        trigger: "auto",
        createdBy: "agent",
        creationSource: "server",
      });
    },
    (effect, threadId) =>
      effect.pipe(
        Effect.catch((cause) => Effect.logWarning("auto handoff skipped", { threadId, cause })),
      ),
  );

  const start = Effect.fn("IdleCompactionService.start")(function* () {
    // Keyed by job and thread: a newer completed run replaces the waiting timer.
    const timers = yield* FiberMap.make<string>();
    yield* forkParked(
      Stream.runForEach(orchestrator.streamDomainEvents, (event) => {
        if (event.type !== "run.updated" || event.payload.status !== "completed")
          return Effect.void;
        if (event.payload.userMessageId.startsWith(EARLY_SAVE_MESSAGE_PREFIX))
          return storeEarlySave(event.threadId, event.payload);
        return Effect.forEach(
          [COMPACT_JOB, RETRO_JOB],
          (job) =>
            FiberMap.run(
              timers,
              `${job.name}:${event.threadId}`,
              actWhenDue(job, event.threadId, event.payload.id),
            ),
          { discard: true },
        ).pipe(
          Effect.andThen(
            FiberMap.run(
              timers,
              `early-save:${event.threadId}`,
              earlySaveWhenDue(event.threadId, event.payload.id),
            ),
          ),
          Effect.andThen(handOffWhenFull(event.threadId, event.payload)),
        );
      }),
    );
  });
  return { start };
});
