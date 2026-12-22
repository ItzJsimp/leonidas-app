import { assert, it } from "@effect/vitest";
import {
  CommandId,
  MessageId,
  ProjectId,
  ProviderDriverKind,
  ProviderInstanceId,
  ThreadId,
} from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as SqlitePersistence from "../persistence/Sqlite.ts";
import { CodexProviderCapabilitiesV2 } from "./Adapters/CodexAdapterV2.ts";
import * as Orchestrator from "./Orchestrator.ts";
import * as ProjectionStore from "./ProjectionStore.ts";
import * as ProviderAdapterRegistry from "./ProviderAdapterRegistry.ts";
import * as ThreadForkService from "./ThreadForkService.ts";
import * as ProviderReplayHarness from "./testkit/ProviderReplayHarness.ts";
import type * as ProviderAdapter from "@t3tools/provider-core/server/ProviderAdapter";

const instanceId = ProviderInstanceId.make("codex");
const adapter = {
  instanceId,
  driver: ProviderDriverKind.make("codex"),
  getCapabilities: () => Effect.succeed(CodexProviderCapabilitiesV2),
  planSelectionTransition: () => Effect.succeed({ type: "apply_on_next_turn" as const }),
  openSession: () => Effect.die("The effect worker is off"),
} as ProviderAdapter.ProviderAdapterV2["Service"];

const layer = (projectChatEnabled: boolean) => {
  const database = SqlitePersistence.layerMemory;
  return Layer.mergeAll(
    database,
    ProjectionStore.layer.pipe(Layer.provide(database)),
    ProviderReplayHarness.layerWithRegistry(
      { name: "project-chat" },
      ProviderAdapterRegistry.layerFromAdapters([adapter]),
      { databaseLayer: database, runEffectWorker: false, projectChatEnabled },
    ),
  );
};

const projectId = ProjectId.make("project:chat");

const talk = (threadId: ThreadId) =>
  Effect.gen(function* () {
    const orchestrator = yield* Orchestrator.OrchestratorV2;
    yield* orchestrator.dispatch({
      type: "thread.create",
      commandId: CommandId.make(`create:${threadId}`),
      threadId,
      projectId,
      title: "Chat",
      modelSelection: { instanceId, model: "gpt-5" },
      runtimeMode: "approval-required",
      interactionMode: "default",
      branch: null,
      worktreePath: null,
      createdBy: "user",
      creationSource: "web",
    });
    yield* orchestrator.dispatch({
      type: "message.dispatch",
      commandId: CommandId.make(`send:${threadId}`),
      threadId,
      messageId: MessageId.make(`message:${threadId}`),
      text: "Hello",
      attachments: [],
      dispatchMode: { type: "start_immediately" },
      createdBy: "user",
      creationSource: "web",
    });
    const projections = yield* ProjectionStore.ProjectionStoreV2;
    return yield* projections.getThreadShell(threadId);
  });

it.layer(layer(true))("Project chat on", (it) => {
  it.effect("flags the first chat only and keeps it from settling", () =>
    Effect.gen(function* () {
      const orchestrator = yield* Orchestrator.OrchestratorV2;
      const projections = yield* ProjectionStore.ProjectionStoreV2;
      const first = ThreadId.make("thread:first");
      const second = ThreadId.make("thread:second");
      const firstShell = yield* talk(first);
      assert.equal(firstShell?.projectChat, true);
      assert.ok(firstShell?.autoSettleDisabledAt != null);
      assert.notEqual((yield* talk(second))?.projectChat, true);

      const refused = yield* Effect.flip(
        orchestrator.dispatch({
          type: "thread.metadata.update",
          commandId: CommandId.make("claim:second"),
          threadId: second,
          projectChat: true,
        }),
      );
      assert.equal(refused._tag, "OrchestratorDispatchError");
      assert.equal(yield* projections.getProjectChatId(projectId), first);
    }),
  );
});

it.layer(layer(false))("Project chat off", (it) => {
  it.effect("flags nothing", () =>
    Effect.gen(function* () {
      assert.notEqual((yield* talk(ThreadId.make("thread:off")))?.projectChat, true);
    }),
  );
});

it.effect("a fork of the Project chat does not take the flag", () =>
  Effect.gen(function* () {
    const forks = yield* ThreadForkService.ThreadForkServiceV2;
    const source = {
      id: ThreadId.make("thread:source"),
      title: "Main",
      projectId,
      projectChat: true,
      autoSettleDisabledAt: "2026-01-01",
      lineage: { rootThreadId: ThreadId.make("thread:source") },
    };
    const plan = yield* forks.plan({
      sourceProjection: { thread: source },
      sourceRun: { id: "run:1", status: "completed" },
      targetThreadId: ThreadId.make("thread:fork"),
    } as unknown as Parameters<typeof forks.plan>[0]);
    assert.equal(plan.targetThread.projectChat, undefined);
    assert.equal(plan.targetThread.autoSettleDisabledAt, null);
  }).pipe(Effect.provide(ThreadForkService.layer)),
);
