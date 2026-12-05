import { derivePendingBackgroundWork } from "@t3tools/shared/orchestrationV2PendingBackgroundWork";
import type { RunId, ThreadId } from "@t3tools/contracts";
import * as DateTime from "effect/DateTime";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as FiberMap from "effect/FiberMap";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";

import { makeFreeChat } from "../automations/freeChat.ts";
import { makeFreeStepsReader } from "../automations/freeSteps.ts";
import * as ServerSettings from "../serverSettings.ts";
import { ThreadDigestRepository } from "../persistence/ThreadDigests.ts";
import { forkParked } from "../serverActivation.ts";
import {
  buildDigestPrompt,
  buildDigestState,
  extractiveDigest,
  makeCallLimiter,
  renderTurns,
} from "./ThreadDigest.ts";
import * as Orchestrator from "./Orchestrator.ts";
import * as ProjectionStore from "./ProjectionStore.ts";

const encodeStateJson = Schema.encodeSync(Schema.fromJsonString(Schema.Unknown));
const IDLE_BEFORE_DIGEST = Duration.minutes(2);
const MIN_CONTEXT_TOKENS = 50_000;

/**
 * Keeps a rolling digest of long threads at zero provider quota. After a run completes and the
 * thread stays idle, it folds the new turns into the stored digest with a free engine, or with
 * a plain extract when no free engine is set up. The row goes when the thread is deleted.
 */
export const make = Effect.gen(function* () {
  const orchestrator = yield* Orchestrator.OrchestratorV2;
  const projections = yield* ProjectionStore.ProjectionStoreV2;
  const digests = yield* ThreadDigestRepository;
  const settings = yield* ServerSettings.ServerSettingsService;
  const readSteps = yield* makeFreeStepsReader;
  const allowCall = makeCallLimiter(3, 40);

  const digestThread = Effect.fn("DigestService.digestThread")(
    function* (threadId: ThreadId, runId: RunId) {
      const mode = (yield* settings.getSettings).threadDigestMode;
      if (mode === "off") return;
      const records = yield* projections.getThreadRecords(threadId, [
        "runs",
        "messages",
        "providerTurns",
        "providerThreads",
        "runtimeRequests",
        "turnItems",
      ]);
      const latest = records.runs.reduce<(typeof records.runs)[number] | null>(
        (found, run) => (found === null || run.ordinal > found.ordinal ? run : found),
        null,
      );
      // The thread moved on while we waited: a newer completed run restarts the timer.
      if (latest?.id !== runId || latest.status !== "completed") return;
      const usedTokens = records.providerTurns
        .filter((turn) => turn.tokenUsage !== undefined)
        .map((turn) => turn.tokenUsage!)
        .toSorted(
          (left, right) => Date.parse(right.updatedAt) - Date.parse(left.updatedAt),
        )[0]?.usedTokens;
      if ((usedTokens ?? 0) < MIN_CONTEXT_TOKENS) return;

      const previous = Option.getOrNull(yield* digests.get(threadId));
      const doneOrdinal = previous?.upToRunOrdinal ?? 0;
      if (latest.ordinal <= doneOrdinal) return;
      const ordinalByRun = new Map(records.runs.map((run) => [run.id, run.ordinal]));
      const fresh = records.messages.filter(
        (message) => message.runId != null && (ordinalByRun.get(message.runId) ?? 0) > doneOrdinal,
      );
      const newTurns = renderTurns(fresh.map((m) => ({ role: m.role, text: m.text })));
      if (newTurns === "") return;

      const steps = mode === "free" ? yield* readSteps : [];
      const nowMs = DateTime.toEpochMillis(yield* DateTime.now);
      const answer =
        steps.length > 0 && allowCall(nowMs)
          ? yield* Effect.promise(() =>
              makeFreeChat(steps)(
                buildDigestPrompt({ previous: previous?.text ?? null, newTurns }),
              ),
            )
          : null;
      const orderOf = (item: { readonly runId: RunId | null; readonly ordinal: number }) =>
        (item.runId ? (ordinalByRun.get(item.runId) ?? 0) : 0) * 1_000_000 + item.ordinal;
      const latestTodos = records.turnItems
        .filter((item) => item.type === "todo_list")
        .toSorted((left, right) => orderOf(left) - orderOf(right))
        .at(-1);
      const state = buildDigestState({
        interactionMode: records.thread.interactionMode,
        runtimeMode: records.thread.runtimeMode,
        todos: latestTodos?.type === "todo_list" ? latestTodos.steps : [],
        pendingRequestKinds: records.runtimeRequests
          .filter((request) => request.status === "pending")
          .map((request) => request.kind),
        backgroundTasks: derivePendingBackgroundWork({
          latestRun: latest,
          runs: records.runs,
          providerThreads: records.providerThreads,
          turnItems: records.turnItems,
          activeProviderThreadId: records.thread.activeProviderThreadId,
        }),
        changedFiles: records.turnItems
          .toSorted((left, right) => orderOf(left) - orderOf(right))
          .flatMap((item) => (item.type === "file_change" ? [item.fileName] : [])),
      });
      yield* digests.put({
        threadId,
        upToRunOrdinal: latest.ordinal,
        text:
          answer?.text.trim() ?? extractiveDigest({ previous: previous?.text ?? null, newTurns }),
        stateJson: encodeStateJson(state),
        engine: answer?.engine ?? "extract",
        model: answer?.model ?? "none",
        updatedAt: DateTime.formatIso(yield* DateTime.now),
      });
    },
    (effect, threadId) =>
      effect.pipe(
        Effect.catch((cause) => Effect.logWarning("digest skipped", { threadId, cause })),
      ),
  );

  const start = Effect.fn("DigestService.start")(function* () {
    // Keyed by thread: a newer completed run replaces the waiting timer.
    const timers = yield* FiberMap.make<ThreadId>();
    yield* forkParked(
      Stream.runForEach(orchestrator.streamDomainEvents, (event) => {
        if (event.type === "run.updated" && event.payload.status === "completed")
          return FiberMap.run(
            timers,
            event.threadId,
            Effect.sleep(IDLE_BEFORE_DIGEST).pipe(
              Effect.flatMap(() => digestThread(event.threadId, event.payload.id)),
            ),
          );
        if (event.type === "thread.deleted")
          return FiberMap.remove(timers, event.threadId).pipe(
            Effect.andThen(digests.remove(event.threadId)),
            Effect.catch((cause) =>
              Effect.logWarning("digest remove skipped", { threadId: event.threadId, cause }),
            ),
          );
        return Effect.void;
      }),
    );
  });
  return { start };
});
