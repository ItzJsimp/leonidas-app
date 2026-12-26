import { assert, it } from "@effect/vitest";
import { RunId, ThreadId } from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as Layer from "effect/Layer";
import { TestClock } from "effect/testing";

import * as Orchestrator from "./Orchestrator.ts";
import * as ProjectionStore from "./ProjectionStore.ts";
import * as RestartPauseService from "./RestartPauseService.ts";

const one = ThreadId.make("one");
const two = ThreadId.make("two");

const setup = () => {
  const sent: Array<{ readonly threadId: string; readonly createdBy: string }> = [];
  /** Threads that cannot take a message yet. */
  const starting = new Set<ThreadId>();
  const threads = [
    { id: one, title: "One", activeRunId: RunId.make("r1"), activityRunStatus: "running" },
    { id: two, title: "Two", activeRunId: RunId.make("r2"), activityRunStatus: "running" },
    {
      id: "idle",
      title: "Idle",
      activeRunId: null,
      activityRunStatus: null,
      pendingBackgroundTasks: [
        { taskId: "tests", kind: "command", command: "vp test run" },
        { taskId: "dev", kind: "command", command: "vp run dev", service: true },
        { taskId: "watch", kind: "monitor" },
      ],
    },
    { id: "bg", title: "Bg", activeRunId: RunId.make("r3"), activityRunStatus: "waiting" },
  ];
  const layer = RestartPauseService.layer.pipe(
    Layer.provide(
      Layer.mergeAll(
        Layer.mock(Orchestrator.OrchestratorV2)({
          dispatch: (command) =>
            Effect.suspend(() => {
              sent.push(command as never);
              return starting.has((command as { readonly threadId: ThreadId }).threadId)
                ? Effect.fail("no session yet")
                : Effect.void;
            }) as never,
        }),
        Layer.mock(ProjectionStore.ProjectionStoreV2)({
          getShellSnapshot: () => Effect.succeed({ threads } as never),
          // Chat one also runs a command in the background of its active run.
          getThreadRecords: (threadId) =>
            Effect.succeed({
              thread: { activeProviderThreadId: "now" },
              providerThreads: [
                {
                  id: "earlier",
                  pendingBackgroundTasks: [{ taskId: "old", kind: "command", command: "old" }],
                },
                {
                  id: "now",
                  pendingBackgroundTasks:
                    threadId === one
                      ? [{ taskId: "build", kind: "command", command: "pnpm build" }]
                      : [],
                },
              ],
            } as never),
        }),
      ),
    ),
  );
  return { sent, threads, starting, layer };
};

it.effect("asks each running agent once and counts it when it waits at a safe point", () => {
  const { sent, layer } = setup();
  return Effect.gen(function* () {
    const pause = yield* RestartPauseService.RestartPauseService;
    assert.equal(yield* pause.hold(one), "No restart is planned. Continue your work.");
    assert.deepEqual(
      (yield* pause.start).waiting.map((thread) => thread.threadId),
      [one, two],
    );
    yield* Effect.yieldNow;
    yield* pause.start;
    yield* Effect.yieldNow;
    assert.deepEqual(
      sent.map(({ threadId, createdBy }) => [threadId, createdBy]),
      [
        [one, "system"],
        [two, "system"],
      ],
    );
    const held = yield* Effect.forkChild(pause.hold(one));
    yield* Effect.yieldNow;
    const status = yield* pause.status;
    assert.equal(status.readyCount, 1);
    assert.deepEqual(
      status.waiting.map((thread) => thread.title),
      ["Two"],
    );
    yield* pause.cancel;
    assert.equal(yield* Fiber.join(held), "The restart was cancelled. Continue your work.");
    assert.isFalse((yield* pause.status).active);
  }).pipe(Effect.provide(layer));
});

it.effect("lists each background command a restart would stop, before and during a pause", () => {
  const { layer } = setup();
  const commands = [
    { threadId: one, title: "One", label: "Build the app" },
    { threadId: "idle", title: "Idle", label: "Run tests" },
  ];
  return Effect.gen(function* () {
    const pause = yield* RestartPauseService.RestartPauseService;
    assert.deepEqual(yield* pause.status, {
      active: false,
      readyCount: 0,
      waiting: [],
      commands,
    } as never);
    assert.deepEqual((yield* pause.start).commands, commands as never);
  }).pipe(Effect.provide(layer));
});

it.effect("does not wait for a chat that waits for the owner's answer", () => {
  const { sent, threads, layer } = setup();
  Object.assign(threads[1]!, { pendingRuntimeRequest: { kind: "user_input", blocking: true } });
  return Effect.gen(function* () {
    const pause = yield* RestartPauseService.RestartPauseService;
    assert.deepEqual(
      (yield* pause.start).waiting.map((thread) => thread.threadId),
      [one],
    );
    yield* Effect.yieldNow;
    assert.deepEqual(
      sent.map(({ threadId }) => threadId),
      [one],
    );
    // An approval cannot survive the restart, so it still holds the pause.
    Object.assign(threads[1]!, { pendingRuntimeRequest: { kind: "command", blocking: true } });
    assert.lengthOf((yield* pause.status).waiting, 2);
  }).pipe(Effect.provide(layer));
});

it.effect("asks a chat that was still starting again, until the message arrives", () => {
  const { sent, starting, layer } = setup();
  starting.add(two);
  const askedTwo = () => sent.filter(({ threadId }) => threadId === two).length;
  return Effect.gen(function* () {
    const pause = yield* RestartPauseService.RestartPauseService;
    const poll = pause.start.pipe(Effect.andThen(Effect.yieldNow));
    yield* poll;
    yield* poll;
    assert.equal(askedTwo(), 1);
    starting.clear();
    yield* TestClock.adjust("10 seconds");
    yield* poll;
    assert.equal(askedTwo(), 2);
    yield* TestClock.adjust("60 seconds");
    yield* poll;
    assert.equal(askedTwo(), 2);
    assert.lengthOf(
      sent.filter(({ threadId }) => threadId === one),
      1,
    );
  }).pipe(Effect.provide(layer));
});

it.effect("forgets a stopped agent, keeps a long wait ready, and ends an abandoned pause", () => {
  const { layer } = setup();
  return Effect.gen(function* () {
    const pause = yield* RestartPauseService.RestartPauseService;
    yield* pause.start;
    const stopped = yield* Effect.forkChild(pause.hold(one));
    yield* Effect.yieldNow;
    yield* Fiber.interrupt(stopped);
    assert.equal((yield* pause.status).readyCount, 0);

    const long = yield* Effect.forkChild(pause.hold(two));
    yield* Effect.yieldNow;
    yield* TestClock.adjust("151 seconds");
    assert.include(yield* Fiber.join(long), "again now");
    assert.equal((yield* pause.status).readyCount, 1);

    yield* TestClock.adjust("20 minutes");
    assert.isFalse((yield* pause.status).active);
  }).pipe(Effect.provide(layer));
});
