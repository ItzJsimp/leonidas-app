import { expect, it, vi } from "@effect/vitest";
import {
  DEFAULT_SERVER_SETTINGS,
  OPENROUTER_DRIVER_KIND,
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
} from "@t3tools/contracts";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Queue from "effect/Queue";
import * as Stream from "effect/Stream";
import { TestClock } from "effect/testing";

import * as SqlitePersistence from "../persistence/Sqlite.ts";
import { ThreadDigestRepository, type ThreadDigestRow } from "../persistence/ThreadDigests.ts";
import * as ServerSettings from "../serverSettings.ts";
import { type IdleCompactionRecords as Records } from "./IdleCompaction.ts";
import * as DigestService from "./DigestService.ts";
import * as Orchestrator from "./Orchestrator.ts";
import * as ProjectionStore from "./ProjectionStore.ts";

const NOW_MS = Date.parse("2026-10-19T12:00:00.000Z");
const MINUTE_MS = 60_000;
const at = (offset = 0) => DateTime.makeUnsafe(NOW_MS + offset);
const threadId = ThreadId.make("digest-thread");
const runId = RunId.make("run-1");
const instanceId = ProviderInstanceId.make("claudeAgent");
const providerThreadId = ProviderThreadId.make("provider-thread");
const modelSelection = { instanceId, model: "claude-opus-5-5" };

function records(
  usage: { readonly usedTokens?: number; readonly cacheExpiresInMs?: number } = {},
): { -readonly [Key in keyof Records]: Records[Key] } {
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

const seed = Effect.fn("seedDigestThread")(function* (value: Records) {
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

const run = (usedTokens: number, overrides: Record<string, unknown> = {}) =>
  Effect.gen(function* () {
    yield* TestClock.setTime(NOW_MS);
    const value = records({ usedTokens });
    yield* seed(value);
    const events = yield* Queue.unbounded<OrchestrationV2DomainEvent>();
    const puts = yield* Queue.unbounded<ThreadDigestRow>();
    const dependencies = Layer.mergeAll(
      Layer.mock(ServerSettings.ServerSettingsService)({
        getSettings: Effect.succeed({ ...DEFAULT_SERVER_SETTINGS, ...overrides }),
      }),
      Layer.mock(Orchestrator.OrchestratorV2)({ streamDomainEvents: Stream.fromQueue(events) }),
      Layer.succeed(
        ThreadDigestRepository,
        ThreadDigestRepository.of({
          get: () => Effect.succeed(Option.none()),
          put: (row) => Queue.offer(puts, row).pipe(Effect.asVoid),
          remove: () => Effect.void,
          putDeepNotes: () => Effect.void,
          listDeepNotes: () => Effect.succeed([]),
        }),
      ),
    );
    return yield* Effect.gen(function* () {
      const service = yield* DigestService.make;
      yield* service.start();
      yield* Queue.offer(events, {
        id: EventId.make("completed"),
        type: "run.updated",
        threadId,
        occurredAt: at(),
        payload: value.runs[0]!,
      });
      for (let turn = 0; turn < 20; turn++) yield* Effect.yieldNow;
      yield* TestClock.adjust("1 minute");
      const early = yield* Queue.size(puts);
      yield* TestClock.adjust("1 minute");
      for (let turn = 0; turn < 50; turn++) yield* Effect.yieldNow;
      return { early, rows: yield* Queue.clear(puts) };
    }).pipe(Effect.provide(dependencies));
  }).pipe(
    Effect.provide(ProjectionStore.layer.pipe(Layer.provide(SqlitePersistence.layerMemory))),
    Effect.scoped,
  );

it.effect("stores an extract digest with the thread state two minutes after a long run", () =>
  Effect.gen(function* () {
    const { early, rows } = yield* run(80_000);
    expect(early).toBe(0);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ threadId, upToRunOrdinal: 1, engine: "extract" });
    expect(rows[0]!.text).toContain("Explain this code");
    expect(JSON.parse(rows[0]!.stateJson)).toMatchObject({
      interactionMode: "default",
      runtimeMode: "full-access",
    });
  }),
);

it.effect("skips threads under 50K tokens", () =>
  Effect.gen(function* () {
    expect((yield* run(10_000)).rows).toHaveLength(0);
  }),
);

// A saved OpenRouter key turns on the free engine. The orchestrator mock has no dispatch, so any
// provider turn (Claude, Codex, Gemini) would crash the test: only the free host may be called.
const freeSettings = {
  threadDigestMode: "free",
  providerInstances: { free: { driver: OPENROUTER_DRIVER_KIND, config: { apiKey: "test-key" } } },
};

const withFetch = <A, E>(
  respond: () => Response,
  body: (urls: string[]) => Effect.Effect<A, E, never>,
) =>
  Effect.gen(function* () {
    const urls: string[] = [];
    vi.stubGlobal("fetch", async (url: string) => {
      urls.push(url);
      return respond();
    });
    return yield* body(urls).pipe(Effect.ensuring(Effect.sync(() => vi.unstubAllGlobals())));
  });

it.effect("falls back to an extract on a 429 and calls only the free host", () =>
  withFetch(
    () => new Response("", { status: 429 }),
    (urls) =>
      Effect.gen(function* () {
        const { rows } = yield* run(80_000, freeSettings);
        expect(rows[0]).toMatchObject({ engine: "extract" });
        expect(urls).toEqual(["https://openrouter.ai/api/v1/chat/completions"]);
      }),
  ),
);

it.effect("stores the free engine answer when it succeeds", () =>
  withFetch(
    () => Response.json({ choices: [{ message: { content: "FREE DIGEST" } }] }),
    () =>
      Effect.gen(function* () {
        const { rows } = yield* run(80_000, freeSettings);
        expect(rows[0]).toMatchObject({ engine: "openrouter", text: "FREE DIGEST" });
      }),
  ),
);

it.effect("makes no call and stores no row when the digest is off", () =>
  withFetch(
    () => new Response("", { status: 500 }),
    (urls) =>
      Effect.gen(function* () {
        const { rows } = yield* run(80_000, { ...freeSettings, threadDigestMode: "off" });
        expect(rows).toHaveLength(0);
        expect(urls).toHaveLength(0);
      }),
  ),
);

it.effect("never calls the free engine in extract mode", () =>
  withFetch(
    () => new Response("", { status: 500 }),
    (urls) =>
      Effect.gen(function* () {
        const { rows } = yield* run(80_000, { ...freeSettings, threadDigestMode: "extract" });
        expect(rows[0]).toMatchObject({ engine: "extract" });
        expect(urls).toHaveLength(0);
      }),
  ),
);
