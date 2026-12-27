import { describe, expect, it } from "@effect/vitest";
import {
  DEFAULT_SERVER_SETTINGS,
  EventId,
  MessageId,
  NodeId,
  ProjectId,
  ProviderDriverKind,
  ProviderInstanceId,
  ProviderThreadId,
  ProviderTurnId,
  RunId,
  ThreadId,
  type OrchestrationV2DomainEvent,
  type OrchestrationV2ServerCommand,
} from "@t3tools/contracts";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Queue from "effect/Queue";
import * as Stream from "effect/Stream";
import { TestClock } from "effect/testing";

import * as SqlitePersistence from "../persistence/Sqlite.ts";
import * as ServerSettings from "../serverSettings.ts";
import {
  archiveRetroDue,
  contextUse,
  earlySaveWindow,
  idleCompactionWindow,
  RETRO_COMMAND,
  RETRO_WINDOW,
  type IdleCompactionRecords,
} from "./IdleCompaction.ts";
import { EARLY_SAVE_ENGINE, ThreadDigestRepository } from "../persistence/ThreadDigests.ts";
import { HANDOFF_BRIEF_PROMPT } from "./ThreadHandoff.ts";
import * as ArchiveRetro from "./ArchiveRetro.ts";
import * as IdleCompactionService from "./IdleCompactionService.ts";
import * as Orchestrator from "./Orchestrator.ts";
import * as ProjectionStore from "./ProjectionStore.ts";

const NOW_MS = Date.parse("2026-10-19T12:00:00.000Z");
const MINUTE_MS = 60_000;
const at = (offset = 0) => DateTime.makeUnsafe(NOW_MS + offset);
const threadId = ThreadId.make("idle-thread");
const runId = RunId.make("run-1");
const instanceId = ProviderInstanceId.make("claudeAgent");
const providerThreadId = ProviderThreadId.make("provider-thread");
const modelSelection = { instanceId, model: "claude-opus-5-5" };

function records(
  usage: {
    readonly usedTokens?: number;
    readonly maxTokens?: number;
    readonly cacheExpiresInMs?: number;
  } = {},
): { -readonly [Key in keyof IdleCompactionRecords]: IdleCompactionRecords[Key] } {
  const messageId = MessageId.make("message-1");
  const nodeId = NodeId.make("root-node");
  return {
    thread: {
      id: threadId,
      projectId: ProjectId.make("project"),
      title: "Idle thread",
      createdBy: "user",
      creationSource: "web",
      providerInstanceId: instanceId,
      modelSelection,
      runtimeMode: "full-access",
      interactionMode: "default",
      branch: null,
      worktreePath: null,
      activeProviderThreadId: providerThreadId,
      lineage: { rootThreadId: threadId, parentThreadId: null, relationshipToParent: null },
      forkedFrom: null,
      createdAt: at(-MINUTE_MS),
      updatedAt: at(),
      archivedAt: null,
      settledOverride: null,
      settledAt: null,
      lastVisitedAt: at(),
      deletedAt: null,
    },
    runs: [
      {
        id: runId,
        threadId,
        ordinal: 1,
        providerInstanceId: instanceId,
        modelSelection,
        providerThreadId,
        userMessageId: messageId,
        rootNodeId: nodeId,
        activeAttemptId: null,
        status: "completed",
        requestedAt: at(-MINUTE_MS),
        startedAt: at(-MINUTE_MS),
        completedAt: at(),
        checkpointId: null,
        contextHandoffId: null,
      },
    ],
    messages: [
      {
        id: messageId,
        threadId,
        runId,
        nodeId,
        role: "user",
        text: "Explain this code",
        attachments: [],
        streaming: false,
        createdBy: "user",
        creationSource: "web",
        createdAt: at(-MINUTE_MS),
        updatedAt: at(-MINUTE_MS),
      },
    ],
    providerThreads: [
      {
        id: providerThreadId,
        driver: ProviderDriverKind.make("claudeAgent"),
        providerInstanceId: instanceId,
        providerSessionId: null,
        appThreadId: threadId,
        ownerNodeId: nodeId,
        nativeThreadRef: null,
        nativeConversationHeadRef: null,
        status: "idle",
        firstRunOrdinal: 1,
        lastRunOrdinal: 1,
        handoffIds: [],
        forkedFrom: null,
        pendingBackgroundTasks: [],
        createdAt: at(-MINUTE_MS),
        updatedAt: at(),
      },
    ],
    providerTurns: [
      {
        id: ProviderTurnId.make("provider-turn-1"),
        providerThreadId,
        nodeId,
        runAttemptId: null,
        nativeTurnRef: null,
        ordinal: 1,
        status: "completed",
        startedAt: at(-MINUTE_MS),
        completedAt: at(),
        tokenUsage: {
          usedTokens: usage.usedTokens ?? 250_000,
          ...(usage.maxTokens === undefined ? {} : { maxTokens: usage.maxTokens }),
          ...(usage.cacheExpiresInMs === undefined
            ? {}
            : { promptCacheExpiresAt: DateTime.formatIso(at(usage.cacheExpiresInMs)) }),
          updatedAt: DateTime.formatIso(at()),
        },
      },
    ],
    runtimeRequests: [],
    turnItems: [],
    contextTransfers: [],
  };
}

describe("idleCompactionWindow", () => {
  it("starts two minutes before the cache Claude reported expires", () => {
    expect(idleCompactionWindow(records({ cacheExpiresInMs: 60 * MINUTE_MS }), NOW_MS)).toEqual({
      runId,
      startMs: NOW_MS + 58 * MINUTE_MS,
      endMs: NOW_MS + 60 * MINUTE_MS,
    });
    // A 5m cache whose last request started 3 minutes before the run ended.
    const late = records({ cacheExpiresInMs: 2 * MINUTE_MS });
    expect(idleCompactionWindow(late, NOW_MS)).toMatchObject({ startMs: NOW_MS });
    expect(idleCompactionWindow(late, NOW_MS + 2 * MINUTE_MS)).toBeNull();
  });

  it("skips small contexts, unknown expiry, other providers, switched threads, and compactions", () => {
    const cache = { cacheExpiresInMs: 60 * MINUTE_MS };
    expect(idleCompactionWindow(records({ ...cache, usedTokens: 199_999 }), NOW_MS)).toBeNull();
    expect(idleCompactionWindow(records(), NOW_MS)).toBeNull();
    const codex = records(cache);
    codex.providerThreads = [
      { ...codex.providerThreads[0]!, driver: ProviderDriverKind.make("codex") },
    ];
    expect(idleCompactionWindow(codex, NOW_MS)).toBeNull();
    const switched = records(cache);
    switched.thread = { ...switched.thread, providerInstanceId: ProviderInstanceId.make("codex") };
    expect(idleCompactionWindow(switched, NOW_MS)).toBeNull();
    const compacted = records(cache);
    compacted.messages = [{ ...compacted.messages[0]!, text: "/compact" }];
    expect(idleCompactionWindow(compacted, NOW_MS)).toBeNull();
    const archived = records(cache);
    archived.thread = { ...archived.thread, archivedAt: at() };
    expect(idleCompactionWindow(archived, NOW_MS)).toBeNull();
  });
});

const seed = Effect.fn("seedIdleThread")(function* (value: IdleCompactionRecords) {
  const store = yield* ProjectionStore.ProjectionStoreV2;
  const event = { threadId, occurredAt: at() };
  yield* store.apply({
    ...event,
    id: EventId.make("e1"),
    type: "thread.created",
    payload: value.thread,
  });
  yield* store.apply({
    ...event,
    id: EventId.make("e2"),
    type: "run.created",
    payload: value.runs[0]!,
  });
  yield* store.apply({
    ...event,
    id: EventId.make("e3"),
    type: "message.updated",
    payload: value.messages[0]!,
  });
  yield* store.apply({
    ...event,
    id: EventId.make("e4"),
    type: "provider-thread.updated",
    payload: value.providerThreads[0]!,
  });
  yield* store.apply({
    ...event,
    id: EventId.make("e5"),
    type: "provider-turn.updated",
    payload: value.providerTurns[0]!,
  });
});

it.effect("sends /compact as T3 Code once the cache is about to expire", () =>
  Effect.gen(function* () {
    yield* TestClock.setTime(NOW_MS);
    const value = records({ cacheExpiresInMs: 5 * MINUTE_MS });
    yield* seed(value);
    const events = yield* Queue.unbounded<OrchestrationV2DomainEvent>();
    const commands = yield* Queue.unbounded<OrchestrationV2ServerCommand>();
    const reads = yield* Queue.unbounded<void>();
    const store = yield* ProjectionStore.ProjectionStoreV2;
    const dependencies = Layer.mergeAll(
      Layer.succeed(ProjectionStore.ProjectionStoreV2, {
        ...store,
        getThreadRecords: (...args) =>
          store.getThreadRecords(...args).pipe(Effect.tap(() => Queue.offer(reads, undefined))),
      }),
      Layer.mock(ServerSettings.ServerSettingsService)({
        getSettings: Effect.succeed({ ...DEFAULT_SERVER_SETTINGS, compactIdleThreads: true }),
      }),
      Layer.mock(Orchestrator.OrchestratorV2)({
        streamDomainEvents: Stream.fromQueue(events),
        dispatch: (command) =>
          Queue.offer(commands, command).pipe(Effect.as({ sequence: 1, storedEvents: [] })),
      }),
    );
    yield* Effect.gen(function* () {
      const service = yield* IdleCompactionService.make;
      yield* service.start();
      yield* Queue.offer(events, {
        id: EventId.make("completed"),
        type: "run.updated",
        threadId,
        occurredAt: at(),
        payload: value.runs[0]!,
      });
      yield* Queue.take(reads);
      yield* TestClock.adjust("2 minutes");
      expect(yield* Queue.size(commands)).toBe(0);
      yield* TestClock.adjust("1 minute");
      expect(yield* Queue.take(commands)).toMatchObject({
        type: "message.dispatch",
        threadId,
        text: "/compact",
        createdBy: "agent",
        creationSource: "server",
      });
    }).pipe(Effect.provide(dependencies));
  }).pipe(
    Effect.provide(ProjectionStore.layer.pipe(Layer.provide(SqlitePersistence.layerMemory))),
    Effect.scoped,
  ),
);

describe("idleCompactionWindow for a retro", () => {
  it("starts ten minutes before a long cache expires", () => {
    expect(
      idleCompactionWindow(records({ cacheExpiresInMs: 55 * MINUTE_MS }), NOW_MS, RETRO_WINDOW),
    ).toEqual({ runId, startMs: NOW_MS + 45 * MINUTE_MS, endMs: NOW_MS + 55 * MINUTE_MS });
  });

  it("skips small contexts, short caches, and a thread that just ran a retro", () => {
    const cache = { cacheExpiresInMs: 55 * MINUTE_MS };
    expect(
      idleCompactionWindow(records({ ...cache, usedTokens: 199_999 }), NOW_MS, RETRO_WINDOW),
    ).toBeNull();
    expect(
      idleCompactionWindow(records({ cacheExpiresInMs: 5 * MINUTE_MS }), NOW_MS, RETRO_WINDOW),
    ).toBeNull();
    const retroed = records(cache);
    retroed.messages = [{ ...retroed.messages[0]!, text: RETRO_COMMAND }];
    expect(idleCompactionWindow(retroed, NOW_MS, RETRO_WINDOW)).toBeNull();
  });
});

describe("archiveRetroDue", () => {
  it("is due for a chat of any size with a warm cache, even when it is settled", () => {
    const value = records({ cacheExpiresInMs: 30 * MINUTE_MS });
    expect(
      archiveRetroDue(records({ cacheExpiresInMs: 30 * MINUTE_MS, usedTokens: 1_000 }), NOW_MS),
    ).toBe(true);
    expect(archiveRetroDue(value, NOW_MS)).toBe(true);
    value.thread = { ...value.thread, settledAt: at(-MINUTE_MS), settledOverride: "settled" };
    expect(archiveRetroDue(value, NOW_MS)).toBe(true);
  });

  it("archives at once for a cold or nearly cold cache, or after a retro", () => {
    const cache = { cacheExpiresInMs: 30 * MINUTE_MS };
    expect(archiveRetroDue(records({ cacheExpiresInMs: -MINUTE_MS }), NOW_MS)).toBe(false);
    expect(archiveRetroDue(records({ cacheExpiresInMs: 4 * MINUTE_MS }), NOW_MS)).toBe(false);
    expect(archiveRetroDue(records(), NOW_MS)).toBe(false);
    const retroed = records(cache);
    retroed.messages = [{ ...retroed.messages[0]!, text: RETRO_COMMAND }];
    expect(archiveRetroDue(retroed, NOW_MS)).toBe(false);
  });
});

it.effect("sends the retro turn once, ten minutes before the cache expires", () =>
  Effect.gen(function* () {
    yield* TestClock.setTime(NOW_MS);
    const value = records({ cacheExpiresInMs: 55 * MINUTE_MS });
    yield* seed(value);
    const events = yield* Queue.unbounded<OrchestrationV2DomainEvent>();
    const commands = yield* Queue.unbounded<OrchestrationV2ServerCommand>();
    const reads = yield* Queue.unbounded<void>();
    const store = yield* ProjectionStore.ProjectionStoreV2;
    const dependencies = Layer.mergeAll(
      Layer.succeed(ProjectionStore.ProjectionStoreV2, {
        ...store,
        getThreadRecords: (...args) =>
          store.getThreadRecords(...args).pipe(Effect.tap(() => Queue.offer(reads, undefined))),
      }),
      Layer.mock(ServerSettings.ServerSettingsService)({
        getSettings: Effect.succeed({ ...DEFAULT_SERVER_SETTINGS, retroIdleThreads: true }),
      }),
      Layer.mock(Orchestrator.OrchestratorV2)({
        streamDomainEvents: Stream.fromQueue(events),
        dispatch: (command) =>
          Queue.offer(commands, command).pipe(Effect.as({ sequence: 1, storedEvents: [] })),
      }),
    );
    yield* Effect.gen(function* () {
      const service = yield* IdleCompactionService.make;
      yield* service.start();
      yield* Queue.offer(events, {
        id: EventId.make("completed"),
        type: "run.updated",
        threadId,
        occurredAt: at(),
        payload: value.runs[0]!,
      });
      yield* Queue.take(reads);
      yield* TestClock.adjust("44 minutes");
      expect(yield* Queue.size(commands)).toBe(0);
      yield* TestClock.adjust("1 minute");
      const first = yield* Queue.take(commands);
      expect(first).toMatchObject({
        type: "message.dispatch",
        commandId: `server:idle-retro:${threadId}`,
        threadId,
        text: RETRO_COMMAND,
        createdBy: "agent",
        creationSource: "server",
      });
      // A later run in the same thread asks again. The id stays the same, so the
      // orchestrator's command receipt drops the replay: one retro per thread.
      const secondRunId = RunId.make("run-2");
      const secondMessageId = MessageId.make("message-2");
      const secondAt = (offset: number) => at(45 * MINUTE_MS + offset);
      const secondRun = {
        ...value.runs[0]!,
        id: secondRunId,
        ordinal: 2,
        userMessageId: secondMessageId,
        requestedAt: secondAt(-MINUTE_MS),
        completedAt: secondAt(0),
      };
      const event = { threadId, occurredAt: secondAt(0) };
      yield* store.apply({
        ...event,
        id: EventId.make("e6"),
        type: "run.created",
        payload: secondRun,
      });
      yield* store.apply({
        ...event,
        id: EventId.make("e7"),
        type: "message.updated",
        payload: {
          ...value.messages[0]!,
          id: secondMessageId,
          runId: secondRunId,
          text: "Keep going",
          createdAt: secondAt(-MINUTE_MS),
          updatedAt: secondAt(-MINUTE_MS),
        },
      });
      yield* store.apply({
        ...event,
        id: EventId.make("e8"),
        type: "provider-turn.updated",
        payload: {
          ...value.providerTurns[0]!,
          id: ProviderTurnId.make("provider-turn-2"),
          ordinal: 2,
          startedAt: secondAt(-MINUTE_MS),
          completedAt: secondAt(0),
          tokenUsage: {
            usedTokens: 260_000,
            promptCacheExpiresAt: DateTime.formatIso(secondAt(55 * MINUTE_MS)),
            updatedAt: DateTime.formatIso(secondAt(0)),
          },
        },
      });
      yield* Queue.offer(events, {
        ...event,
        id: EventId.make("completed-2"),
        type: "run.updated",
        payload: secondRun,
      });
      yield* Queue.take(reads);
      yield* TestClock.adjust("44 minutes");
      expect(yield* Queue.size(commands)).toBe(0);
      yield* TestClock.adjust("1 minute");
      expect((yield* Queue.take(commands)).commandId).toBe(first.commandId);
    }).pipe(Effect.provide(dependencies));
  }).pipe(
    Effect.provide(ProjectionStore.layer.pipe(Layer.provide(SqlitePersistence.layerMemory))),
    Effect.scoped,
  ),
);

const archiveRetroLayer = (
  enabled: boolean,
  events: Queue.Queue<OrchestrationV2DomainEvent>,
  commands: Queue.Queue<OrchestrationV2ServerCommand>,
) =>
  Effect.gen(function* () {
    const store = yield* ProjectionStore.ProjectionStoreV2;
    return Layer.mergeAll(
      Layer.mock(ServerSettings.ServerSettingsService)({
        getSettings: Effect.succeed({ ...DEFAULT_SERVER_SETTINGS, retroBeforeArchive: enabled }),
      }),
      Layer.mock(Orchestrator.OrchestratorV2)({
        streamDomainEvents: Stream.fromQueue(events),
        getThreadRecords: store.getThreadRecords as never,
        dispatch: (command) =>
          Queue.offer(commands, command).pipe(Effect.as({ sequence: 7, storedEvents: [] })),
      }),
    );
  });

it.effect.each(["thread.archive", "thread.settle"] as const)(
  "%s with retro run sends a retro, then applies when it ends",
  (type) =>
    Effect.gen(function* () {
      yield* TestClock.setTime(NOW_MS);
      const value = records({ cacheExpiresInMs: 30 * MINUTE_MS });
      yield* seed(value);
      const events = yield* Queue.unbounded<OrchestrationV2DomainEvent>();
      const commands = yield* Queue.unbounded<OrchestrationV2ServerCommand>();
      yield* Effect.gen(function* () {
        const archive = yield* ArchiveRetro.make;
        expect(yield* archive.handle(threadId, type, "run")).toMatchObject({
          sequence: 7,
          retroFirst: true,
        });
        expect(yield* Queue.take(commands)).toMatchObject({
          type: "message.dispatch",
          text: RETRO_COMMAND,
          threadId,
        });
        expect(yield* Queue.size(commands)).toBe(0);
        // Another turn ending does not apply the command.
        yield* Queue.offer(events, {
          id: EventId.make("other"),
          type: "run.updated",
          threadId,
          occurredAt: at(),
          payload: { ...value.runs[0]!, id: RunId.make("run-2") },
        });
        yield* Effect.yieldNow;
        expect(yield* Queue.size(commands)).toBe(0);
        yield* Queue.offer(events, {
          id: EventId.make("retro-ended"),
          type: "run.updated",
          threadId,
          occurredAt: at(),
          payload: {
            ...value.runs[0]!,
            id: RunId.make("retro-run"),
            userMessageId: MessageId.make(`archive-retro:${threadId}:${runId}`),
            status: "completed",
          },
        });
        expect(yield* Queue.take(commands)).toMatchObject({ type, threadId });
      }).pipe(Effect.provide(yield* archiveRetroLayer(true, events, commands)));
    }).pipe(
      Effect.provide(ProjectionStore.layer.pipe(Layer.provide(SqlitePersistence.layerMemory))),
      Effect.scoped,
    ),
);

it.effect.each(["thread.archive", "thread.settle"] as const)(
  "%s with retro ask offers a retro on a warm chat and sends nothing",
  (type) =>
    Effect.gen(function* () {
      yield* TestClock.setTime(NOW_MS);
      yield* seed(records({ cacheExpiresInMs: 30 * MINUTE_MS, usedTokens: 1_000 }));
      const events = yield* Queue.unbounded<OrchestrationV2DomainEvent>();
      const commands = yield* Queue.unbounded<OrchestrationV2ServerCommand>();
      yield* Effect.gen(function* () {
        const archive = yield* ArchiveRetro.make;
        expect(yield* archive.handle(threadId, type, "ask")).toEqual({
          sequence: 0,
          retroOffer: true,
        });
        expect(yield* Queue.size(commands)).toBe(0);
      }).pipe(Effect.provide(yield* archiveRetroLayer(true, events, commands)));
    }).pipe(
      Effect.provide(ProjectionStore.layer.pipe(Layer.provide(SqlitePersistence.layerMemory))),
      Effect.scoped,
    ),
);

it.effect.each(["thread.archive", "thread.settle"] as const)(
  "%s acts at once for skip, no choice, the setting off, or a cold cache",
  (type) =>
    Effect.gen(function* () {
      yield* TestClock.setTime(NOW_MS);
      yield* seed(records({ cacheExpiresInMs: 30 * MINUTE_MS }));
      const events = yield* Queue.unbounded<OrchestrationV2DomainEvent>();
      const commands = yield* Queue.unbounded<OrchestrationV2ServerCommand>();
      yield* Effect.gen(function* () {
        const archive = yield* ArchiveRetro.make;
        expect(yield* archive.handle(threadId, type, "skip")).toBeNull();
        expect(yield* archive.handle(threadId, type, undefined)).toBeNull();
      }).pipe(Effect.provide(yield* archiveRetroLayer(true, events, commands)));
      yield* Effect.gen(function* () {
        expect(yield* (yield* ArchiveRetro.make).handle(threadId, type, "ask")).toBeNull();
      }).pipe(Effect.provide(yield* archiveRetroLayer(false, events, commands)));
      yield* TestClock.setTime(NOW_MS + 31 * MINUTE_MS);
      yield* Effect.gen(function* () {
        expect(yield* (yield* ArchiveRetro.make).handle(threadId, type, "ask")).toBeNull();
      }).pipe(Effect.provide(yield* archiveRetroLayer(true, events, commands)));
      expect(yield* Queue.size(commands)).toBe(0);
    }).pipe(
      Effect.provide(ProjectionStore.layer.pipe(Layer.provide(SqlitePersistence.layerMemory))),
      Effect.scoped,
    ),
);

describe("earlySaveWindow", () => {
  const big = { maxTokens: 200_000, usedTokens: 100_000 };

  it("opens five minutes before the cache expires, for a chat 45% full", () => {
    expect(contextUse(records(big))).toBe(0.5);
    expect(earlySaveWindow(records({ ...big, cacheExpiresInMs: 4 * MINUTE_MS }), NOW_MS)).toEqual({
      runId,
      startMs: NOW_MS - MINUTE_MS,
      endMs: NOW_MS + 4 * MINUTE_MS,
    });
    expect(
      earlySaveWindow(records({ ...big, cacheExpiresInMs: 30 * MINUTE_MS }), NOW_MS),
    ).toMatchObject({
      startMs: NOW_MS + 25 * MINUTE_MS,
    });
  });

  it("skips a chat under 45% full, an unknown window size, and the brief turn itself", () => {
    const cache = { cacheExpiresInMs: 4 * MINUTE_MS };
    expect(earlySaveWindow(records({ ...cache, ...big, usedTokens: 89_000 }), NOW_MS)).toBeNull();
    expect(earlySaveWindow(records({ ...cache, usedTokens: 100_000 }), NOW_MS)).toBeNull();
    const brief = records({ ...cache, ...big });
    brief.runs = [
      { ...brief.runs[0]!, userMessageId: MessageId.make("handoff-brief:early-save:t:1") },
    ];
    expect(earlySaveWindow(brief, NOW_MS)).toBeNull();
  });
});

describe("early save", () => {
  const earlySaveService = (
    saved: unknown,
    options: {
      readonly usedTokens?: number;
      readonly autoHandoff?: boolean;
      readonly projectChat?: boolean;
    } = {},
  ) =>
    Effect.gen(function* () {
      yield* TestClock.setTime(NOW_MS);
      const value = records({
        maxTokens: 200_000,
        usedTokens: options.usedTokens ?? 100_000,
        cacheExpiresInMs: 4 * MINUTE_MS,
      });
      value.thread = { ...value.thread, projectChat: options.projectChat ?? false };
      yield* seed(value);
      const events = yield* Queue.unbounded<OrchestrationV2DomainEvent>();
      const commands = yield* Queue.unbounded<OrchestrationV2ServerCommand>();
      const reads = yield* Queue.unbounded<void>();
      const puts = yield* Queue.unbounded<{ readonly engine: string; readonly text: string }>();
      const notes = yield* Queue.unbounded<string>();
      const store = yield* ProjectionStore.ProjectionStoreV2;
      const brief = {
        ...value.runs[0]!,
        id: RunId.make("brief-run"),
        ordinal: 2,
        userMessageId: MessageId.make(`handoff-brief:early-save:${threadId}:1`),
      };
      const dependencies = Layer.mergeAll(
        Layer.succeed(ProjectionStore.ProjectionStoreV2, {
          ...store,
          getThreadRecords: (id, fields, filter) =>
            filter?.turnItemRunId === brief.id
              ? store.getThreadRecords(id, fields, filter).pipe(
                  Effect.map((found) => ({
                    ...found,
                    turnItems: [
                      {
                        type: "assistant_message",
                        runId: brief.id,
                        ordinal: 1,
                        text: "## Goal\nShip.\n## Deep notes\nDead end: X.",
                      },
                    ] as never,
                  })),
                )
              : store
                  .getThreadRecords(id, fields, filter)
                  .pipe(Effect.tap(() => Queue.offer(reads, undefined))),
        }),
        Layer.mock(ServerSettings.ServerSettingsService)({
          getSettings: Effect.succeed({
            ...DEFAULT_SERVER_SETTINGS,
            // Early save runs only for users who opted into idle work.
            compactIdleThreads: true,
            autoHandoff: options.autoHandoff ?? false,
            projectChatEnabled: true,
          }),
        }),
        Layer.mock(Orchestrator.OrchestratorV2)({
          streamDomainEvents: Stream.fromQueue(events),
          dispatch: (command) =>
            Queue.offer(commands, command).pipe(Effect.as({ sequence: 1, storedEvents: [] })),
        }),
        Layer.succeed(
          ThreadDigestRepository,
          ThreadDigestRepository.of({
            get: () => Effect.succeed(saved as never),
            put: (row) => Queue.offer(puts, row).pipe(Effect.asVoid),
            remove: () => Effect.void,
            putDeepNotes: (row) => Queue.offer(notes, row.text).pipe(Effect.asVoid),
            listDeepNotes: () => Effect.succeed([]),
          }),
        ),
      );
      return { value, events, commands, reads, puts, notes, brief, dependencies };
    });

  it.effect("asks for the brief once the cache is near expiry, then stores it as the digest", () =>
    Effect.gen(function* () {
      const { value, events, commands, reads, puts, notes, brief, dependencies } =
        yield* earlySaveService(Option.none());
      yield* Effect.gen(function* () {
        const service = yield* IdleCompactionService.make;
        yield* service.start();
        yield* Queue.offer(events, {
          id: EventId.make("completed"),
          type: "run.updated",
          threadId,
          occurredAt: at(),
          payload: value.runs[0]!,
        });
        yield* Queue.take(reads);
        expect(yield* Queue.take(commands)).toMatchObject({
          type: "message.dispatch",
          messageId: `handoff-brief:early-save:${threadId}:1`,
          text: HANDOFF_BRIEF_PROMPT,
          createdBy: "agent",
        });
        yield* Queue.offer(events, {
          id: EventId.make("brief-done"),
          type: "run.updated",
          threadId,
          occurredAt: at(),
          payload: brief,
        });
        expect(yield* Queue.take(puts)).toMatchObject({
          engine: EARLY_SAVE_ENGINE,
          text: "## Goal\nShip.",
        });
        expect(yield* Queue.take(notes)).toBe("Dead end: X.");
      }).pipe(Effect.provide(dependencies));
    }).pipe(
      Effect.provide(ProjectionStore.layer.pipe(Layer.provide(SqlitePersistence.layerMemory))),
      Effect.scoped,
    ),
  );

  it.effect("does not ask again for a run ordinal that already has an early save", () =>
    Effect.gen(function* () {
      const saved = Option.some({
        threadId,
        upToRunOrdinal: 1,
        text: "saved",
        stateJson: "{}",
        engine: EARLY_SAVE_ENGINE,
        model: "m",
        updatedAt: "2026-10-19T12:00:00.000Z",
      });
      const { value, events, commands, reads, dependencies } = yield* earlySaveService(saved);
      yield* Effect.gen(function* () {
        const service = yield* IdleCompactionService.make;
        yield* service.start();
        yield* Queue.offer(events, {
          id: EventId.make("completed"),
          type: "run.updated",
          threadId,
          occurredAt: at(),
          payload: value.runs[0]!,
        });
        yield* Queue.take(reads);
        yield* TestClock.adjust("1 minute");
        expect(yield* Queue.size(commands)).toBe(0);
      }).pipe(Effect.provide(dependencies));
    }).pipe(
      Effect.provide(ProjectionStore.layer.pipe(Layer.provide(SqlitePersistence.layerMemory))),
      Effect.scoped,
    ),
  );

  it.effect.each([
    { name: "at 55% with the setting on", usedTokens: 110_000, autoHandoff: true, handoff: true },
    { name: "at 54%", usedTokens: 108_000, autoHandoff: true, handoff: false },
    {
      name: "at 55% with the setting off",
      usedTokens: 110_000,
      autoHandoff: false,
      handoff: false,
    },
    {
      name: "in a chat that can move to a new chat",
      usedTokens: 110_000,
      autoHandoff: true,
      handoff: false,
      projectChat: false,
    },
  ])("auto handoff $name", ({ usedTokens, autoHandoff, handoff, projectChat = true }) =>
    Effect.gen(function* () {
      // 45% to 55% is the early-save band: the brief is also asked for, so skip it with a saved row.
      const saved = Option.some({
        threadId,
        upToRunOrdinal: 1,
        text: "saved",
        stateJson: "{}",
        engine: EARLY_SAVE_ENGINE,
        model: "m",
        updatedAt: "2026-10-19T12:00:00.000Z",
      });
      const { value, events, commands, reads, dependencies } = yield* earlySaveService(saved, {
        usedTokens,
        autoHandoff,
        projectChat,
      });
      yield* Effect.gen(function* () {
        const service = yield* IdleCompactionService.make;
        yield* service.start();
        yield* Queue.offer(events, {
          id: EventId.make("completed"),
          type: "run.updated",
          threadId,
          occurredAt: at(),
          payload: value.runs[0]!,
        });
        yield* Queue.take(reads);
        yield* TestClock.adjust("1 minute");
        if (handoff) {
          expect(yield* Queue.take(commands)).toMatchObject({
            type: "thread.handoff",
            commandId: "server:auto-handoff:run-1",
            threadId,
            trigger: "auto",
          });
        } else {
          expect(yield* Queue.size(commands)).toBe(0);
        }
      }).pipe(Effect.provide(dependencies));
    }).pipe(
      Effect.provide(ProjectionStore.layer.pipe(Layer.provide(SqlitePersistence.layerMemory))),
      Effect.scoped,
    ),
  );
});
