import { assert, it } from "@effect/vitest";
import {
  CommandId,
  MessageId,
  ProjectId,
  ProviderDriverKind,
  ProviderInstanceId,
  ProviderTurnId,
  ScheduledTaskId,
  ThreadId,
  TurnItemId,
} from "@t3tools/contracts";
import { makeProviderFailure } from "@t3tools/provider-core/server/failure";
import * as IdAllocator from "@t3tools/provider-core/server/IdAllocator";
import { checkpointWorkspace } from "@t3tools/provider-testing/replayWorkspace";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Queue from "effect/Queue";
import * as Stream from "effect/Stream";
import * as TestClock from "effect/testing/TestClock";
import * as SqlitePersistence from "../persistence/Sqlite.ts";
import { CodexProviderCapabilitiesV2 } from "./Adapters/CodexAdapterV2.ts";
import * as EffectWorker from "./EffectWorker.ts";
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

const driver = ProviderDriverKind.make("codex");
const chatId = ThreadId.make("thread:main");
const scheduledTaskId = ScheduledTaskId.make("scheduled-task:nightly");

/** A provider that ends every turn at once, with the reply the test chose for automation runs. */
const answeringProvider = (cwd: string) =>
  Effect.gen(function* () {
    const events = yield* Queue.unbounded<ProviderAdapter.ProviderAdapterV2Event>();
    const turns: Array<ProviderAdapter.ProviderAdapterV2TurnInput> = [];
    const world: { reply: string; fail: boolean } = { reply: "", fail: false };
    const answer = (turn: ProviderAdapter.ProviderAdapterV2TurnInput) =>
      Effect.gen(function* () {
        turns.push(turn);
        const now = yield* DateTime.now;
        const automation = turn.threadId !== chatId;
        const providerTurnId = ProviderTurnId.make(`provider-turn:${turn.attemptId}`);
        const providerTurn = {
          id: providerTurnId,
          providerThreadId: turn.providerThread.id,
          nodeId: turn.rootNodeId,
          runAttemptId: turn.attemptId,
          nativeTurnRef: { driver, nativeId: `native:${turn.attemptId}`, strength: "strong" },
          ordinal: turn.providerTurnOrdinal,
          status: "running",
          startedAt: now,
          completedAt: null,
        } as const;
        yield* Queue.offer(events, { type: "provider_turn.updated", driver, providerTurn });
        const terminal = {
          type: "turn.terminal",
          driver,
          providerThreadId: turn.providerThread.id,
          providerTurnId,
          runOrdinal: turn.runOrdinal,
          threadDisposition: "reusable",
        } as const;
        if (automation && world.fail) {
          return yield* Queue.offer(events, {
            ...terminal,
            status: "failed",
            failureItemOrdinal: turn.runOrdinal * 100 + 2,
            failure: makeProviderFailure({ message: "The model is not available." }),
          });
        }
        yield* Queue.offer(events, {
          type: "turn_item.updated",
          driver,
          turnItem: {
            id: TurnItemId.make(`reply:${turn.attemptId}`),
            threadId: turn.threadId,
            runId: turn.runId,
            nodeId: turn.rootNodeId,
            providerThreadId: turn.providerThread.id,
            providerTurnId,
            nativeItemRef: null,
            parentItemId: null,
            ordinal: turn.runOrdinal * 100 + 1,
            status: "completed",
            title: null,
            startedAt: now,
            completedAt: now,
            updatedAt: now,
            type: "assistant_message",
            messageId: MessageId.make(`reply:${turn.attemptId}`),
            text: automation ? world.reply : "Hi",
            streaming: false,
          },
        });
        yield* Queue.offer(events, { ...terminal, status: "completed", failure: null });
      });
    const provider: ProviderAdapter.ProviderAdapterV2["Service"] = {
      ...adapter,
      openSession: (input) =>
        Effect.gen(function* () {
          const now = yield* DateTime.now;
          return {
            instanceId,
            driver,
            providerSessionId: input.providerSessionId,
            providerSession: {
              id: input.providerSessionId,
              driver,
              providerInstanceId: instanceId,
              status: "ready",
              cwd,
              model: "gpt-5",
              capabilities: CodexProviderCapabilitiesV2,
              createdAt: now,
              updatedAt: now,
              lastError: null,
            },
            events: Stream.fromQueue(events),
            ensureThread: ({ threadId }) =>
              Effect.succeed({
                id: `provider-thread:${threadId}` as never,
                driver,
                providerInstanceId: instanceId,
                providerSessionId: input.providerSessionId,
                appThreadId: threadId,
                ownerNodeId: null,
                nativeThreadRef: { driver, nativeId: `native:${threadId}`, strength: "strong" },
                nativeConversationHeadRef: null,
                status: "idle",
                firstRunOrdinal: null,
                lastRunOrdinal: null,
                handoffIds: [],
                forkedFrom: null,
                createdAt: now,
                updatedAt: now,
              }),
            resumeThread: ({ providerThread }) => Effect.succeed(providerThread),
            startTurn: (turn) => answer(turn).pipe(Effect.asVoid),
            steerTurn: () => Effect.die("unused"),
            interruptTurn: () => Effect.die("unused"),
            respondToRuntimeRequest: () => Effect.die("unused"),
            readThreadSnapshot: () => Effect.die("unused"),
            rollbackThread: () => Effect.die("unused"),
            forkThread: () => Effect.die("unused"),
          };
        }),
    };
    return { provider, turns, world };
  });

const withProjectChat = <A, E, R>(
  body: (input: {
    readonly turns: ReadonlyArray<ProviderAdapter.ProviderAdapterV2TurnInput>;
    readonly world: { reply: string; fail: boolean };
    /** Sends a message to the Project chat and lets the turn end. */
    readonly say: (text: string) => Effect.Effect<void, never, Orchestrator.OrchestratorV2>;
    /** Dispatches one automation run and waits until it ends. */
    readonly run: (
      name: string,
      failure?: string,
    ) => Effect.Effect<void, never, Orchestrator.OrchestratorV2>;
  }) => Effect.Effect<A, E, R>,
) =>
  Effect.scoped(
    Effect.gen(function* () {
      const cwd = yield* checkpointWorkspace("automation-results");
      const { provider, turns, world } = yield* answeringProvider(cwd);
      return yield* Effect.gen(function* () {
        const orchestrator = yield* Orchestrator.OrchestratorV2;
        const worker = yield* EffectWorker.OrchestrationEffectWorkerV2;
        const until = <E>(done: () => Effect.Effect<boolean, E>) =>
          Effect.gen(function* () {
            for (let attempt = 0; attempt < 2_000; attempt++) {
              yield* worker.drain();
              if (yield* done()) return;
              yield* Effect.yieldNow;
            }
            assert.fail("The turn did not end");
          });
        const idle = (threadId: ThreadId) =>
          orchestrator
            .getThreadRecords(threadId, ["runs"])
            .pipe(
              Effect.map(
                ({ runs }) => runs.length > 0 && runs.every((run) => run.status === "completed"),
              ),
            );
        yield* orchestrator.dispatch({
          type: "thread.create",
          commandId: CommandId.make("create:main"),
          threadId: chatId,
          projectId,
          title: "Project chat",
          modelSelection: { instanceId, model: "gpt-5" },
          runtimeMode: "approval-required",
          interactionMode: "default",
          branch: "main",
          worktreePath: cwd,
          createdBy: "user",
          creationSource: "web",
        });
        let sent = 0;
        const say = (text: string) =>
          Effect.gen(function* () {
            const id = ++sent;
            yield* TestClock.adjust("1 second");
            yield* orchestrator.dispatch({
              type: "message.dispatch",
              commandId: CommandId.make(`say:${id}`),
              threadId: chatId,
              messageId: MessageId.make(`said:${id}`),
              text,
              attachments: [],
              dispatchMode: { type: "start_immediately" },
              createdBy: "user",
              creationSource: "web",
            });
            yield* until(() => idle(chatId));
          }).pipe(Effect.orDie);
        yield* say("Hello");
        const run = (name: string, failure?: string) =>
          Effect.gen(function* () {
            const commandId = CommandId.make(`run:${name}`);
            yield* TestClock.adjust("1 second");
            yield* orchestrator.dispatch({
              type: "automation_run.request",
              commandId,
              parentThreadId: chatId,
              scheduledTaskId,
              messageId: MessageId.make(`scheduled-task-message:${name}`),
              title: "Nightly review",
              task: "Look for stale branches.",
              modelSelection: { instanceId, model: "gpt-5" },
              runtimeMode: "approval-required",
              interactionMode: "default",
              workspaceStrategy: { type: "existing_worktree", worktreePath: cwd, branch: "main" },
              createdBy: "user",
              creationSource: "web",
              ...(failure === undefined ? {} : { failure }),
            });
            if (failure !== undefined) return;
            yield* until(() =>
              orchestrator
                .getThreadRecords(chatId, ["subagents"])
                .pipe(
                  Effect.map(({ subagents }) =>
                    subagents.some(
                      (task) =>
                        task.id === IdAllocator.derive.delegatedTaskNode({ commandId }) &&
                        (task.status === "completed" || task.status === "failed"),
                    ),
                  ),
                ),
            );
          }).pipe(Effect.orDie);
        return yield* body({ turns, world, say, run });
      }).pipe(
        Effect.provide(
          Layer.fresh(
            ProviderReplayHarness.layerWithRegistry(
              { name: "automation-results" },
              ProviderAdapterRegistry.layerSingle(provider),
              { runEffectWorker: false, projectChatEnabled: true },
            ),
          ),
        ),
      );
    }),
  );

const chat = Effect.gen(function* () {
  const orchestrator = yield* Orchestrator.OrchestratorV2;
  const records = yield* orchestrator.getThreadRecords(
    chatId,
    ["runs", "messages", "subagents", "turnItems"],
    { turnItemTypes: ["subagent"] },
  );
  return {
    runs: records.runs.length,
    messages: records.messages.length,
    tasks: records.subagents,
    results: records.turnItems.flatMap((item) => (item.type === "subagent" ? [item] : [])),
  };
});

it.effect("posts one result of an automation run and starts no turn in the Project chat", () =>
  withProjectChat(({ world, turns, run }) =>
    Effect.gen(function* () {
      const orchestrator = yield* Orchestrator.OrchestratorV2;
      const before = yield* chat;
      assert.lengthOf(before.results, 0);

      world.reply = "Two branches are stale.";
      yield* run("first");
      yield* run("first");

      const after = yield* chat;
      assert.lengthOf(after.results, 1);
      const [result] = after.results;
      assert.equal(result!.title, "Nightly review");
      assert.equal(result!.result, "Two branches are stale.");
      assert.equal(result!.status, "completed");
      assert.equal(result!.scheduledTaskId, scheduledTaskId);
      assert.equal(result!.runId, null);
      assert.equal(after.runs, before.runs);
      assert.equal(after.messages, before.messages);
      assert.deepEqual(
        turns.map((turn) => turn.threadId === chatId),
        [true, false],
      );

      const child = (yield* orchestrator.getThreadProjection(result!.childThreadId!)).thread;
      assert.equal(child.lineage.parentThreadId, chatId);
      assert.equal(child.lineage.relationshipToParent, "subagent");
      assert.equal(child.automationRun, true);
      assert.equal(child.runtimeMode, "approval-required");
      assert.include(turns[1]!.message.text, "Look for stale branches.");
      assert.include(turns[1]!.message.text, "NO_CHANGE");
    }),
  ),
);

it.effect("places a result after what the chat already held, and before what comes next", () =>
  withProjectChat(({ world, run, say }) =>
    Effect.gen(function* () {
      const orchestrator = yield* Orchestrator.OrchestratorV2;
      world.reply = "Two branches are stale.";
      yield* run("first");
      yield* say("Thanks");
      const { turnItems } = yield* orchestrator.getThreadRecords(chatId, ["turnItems"]);
      assert.deepEqual(
        turnItems
          .toSorted((a, b) => a.ordinal - b.ordinal)
          .flatMap((item) =>
            item.type === "user_message" || item.type === "subagent" ? [item.type] : [],
          ),
        ["user_message", "subagent", "user_message"],
      );
    }),
  ),
);

it.effect("posts nothing for a run that found no change", () =>
  withProjectChat(({ world, turns, run }) =>
    Effect.gen(function* () {
      world.reply = "Two branches are stale.";
      yield* run("first");
      world.reply = "NO_CHANGE";
      yield* run("second");

      // The next run knows what the chat already heard.
      assert.include(turns.at(-1)!.message.text, "Two branches are stale.");
      const after = yield* chat;
      assert.lengthOf(after.results, 1);
      assert.lengthOf(after.tasks, 2);
    }),
  ),
);

it.effect("posts one failed result for a run that failed or could not start", () =>
  withProjectChat(({ world, turns, run }) =>
    Effect.gen(function* () {
      world.fail = true;
      yield* run("broken");
      yield* run("unstartable", "That provider is not set up.");
      yield* run("unstartable", "That provider is not set up.");

      const after = yield* chat;
      assert.deepEqual(
        after.results.map((item) => item.status),
        ["failed", "failed"],
      );
      assert.equal(after.results[1]!.childThreadId, null);
      assert.equal(after.runs, 1);
      assert.equal(turns.filter((turn) => turn.threadId === chatId).length, 1);
    }),
  ),
);

it.effect("gives the Project chat the results with the next message, once", () =>
  withProjectChat(({ world, turns, run, say }) =>
    Effect.gen(function* () {
      world.reply = "Two branches are stale.";
      yield* run("first");
      world.reply = "NO_CHANGE";
      yield* run("quiet");
      yield* run("unstartable", "That provider is not set up.");

      yield* say("What happened?");
      const heard = turns.at(-1)!.message.text;
      assert.include(heard, "Two branches are stale.");
      assert.include(heard, "That provider is not set up.");
      assert.notInclude(heard, "NO_CHANGE");
      assert.isTrue(heard.endsWith("What happened?"));

      yield* say("Thanks");
      assert.equal(turns.at(-1)!.message.text, "Thanks");
    }),
  ),
);
