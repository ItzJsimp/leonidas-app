// @effect-diagnostics nodeBuiltinImport:off -- the fake CLI and its leftover child are real processes.
import * as ClaudeSdk from "@anthropic-ai/claude-agent-sdk";
import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, describe, it } from "@effect/vitest";
import { ProviderSessionId, ThreadId } from "@t3tools/contracts";
import * as Cause from "effect/Cause";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Queue from "effect/Queue";
import * as Stream from "effect/Stream";
import * as Path from "effect/Path";
import * as Fiber from "effect/Fiber";
import * as TestClock from "effect/testing/TestClock";
import { vi } from "vite-plus/test";

import * as HostProcess from "@t3tools/shared/HostProcess";
import { makeProviderFailure } from "@t3tools/provider-core/server/failure";
import { ProviderEventLoggers } from "@t3tools/provider-core/server/ProviderEventLoggers";
import * as PortScanner from "../../preview/PortScanner.ts";
import {
  CLAUDE_AGENT_SDK_QUERY_PROTOCOL,
  ClaudeAgentSdkQueryRunner,
  type ClaudeAgentSdkQueryRunnerError,
  layerQueryRunner,
} from "./ClaudeAdapterV2.ts";

vi.mock("@anthropic-ai/claude-agent-sdk", { spy: true });

it.effect("logs successful task stops for replay and omits failed stops", () =>
  Effect.gen(function* () {
    const writes: unknown[] = [];
    const stopTask = vi.fn(async (_taskId: string) => {});
    const query = vi.spyOn(ClaudeSdk, "query").mockReturnValue({
      stopTask,
    } as unknown as ClaudeSdk.Query);
    yield* Effect.addFinalizer(() => Effect.sync(() => query.mockRestore()));
    const threadId = ThreadId.make("thread-stop");
    const providerSessionId = ProviderSessionId.make("session-stop");
    yield* Effect.gen(function* () {
      const runner = yield* ClaudeAgentSdkQueryRunner;
      const session = yield* runner.open({
        threadId,
        providerSessionId,
        options: {
          sessionId: "native-session-stop",
          model: "claude-sonnet-4-6",
          tools: [],
          permissionMode: "default",
        },
      });
      writes.length = 0;
      yield* session.stopTask("workflow-task");
      assert.deepEqual(stopTask.mock.calls, [["workflow-task"]]);
      assert.deepEqual(writes, [
        {
          provider: "claudeAgent",
          protocol: CLAUDE_AGENT_SDK_QUERY_PROTOCOL,
          kind: "protocol",
          providerSessionId,
          event: {
            direction: "outgoing",
            stage: "decoded",
            payload: { type: "query.stop_task", taskId: "workflow-task" },
          },
        },
      ]);
      stopTask.mockRejectedValueOnce(new Error("Stop failed"));
      assert.isTrue(Exit.isFailure(yield* Effect.exit(session.stopTask("failed-task"))));
      assert.equal(writes.length, 1);
    }).pipe(
      Effect.provide(
        layerQueryRunner.pipe(
          Layer.provide(PortScanner.layerTest),
          Layer.provide(
            Layer.succeed(ProviderEventLoggers, {
              native: {
                filePath: "/tmp/events.log",
                write: (event) =>
                  Effect.sync(() => {
                    writes.push(event);
                  }),
                close: () => Effect.void,
              },
              canonical: undefined,
            }),
          ),
        ),
      ),
    );
  }).pipe(Effect.provide(NodeServices.layer)),
);

it.effect("stores how long the CLI took to send its first message", () =>
  Effect.gen(function* () {
    const writes: Array<{
      readonly event?: {
        readonly payload?: { readonly type?: string; readonly elapsedMs?: number };
      };
    }> = [];
    const messages = [
      { type: "system", subtype: "init" },
      { type: "system", subtype: "status" },
    ];
    const query = vi.spyOn(ClaudeSdk, "query").mockReturnValue({
      next: async () => {
        const value = messages.shift();
        return value === undefined ? { done: true, value: undefined } : { done: false, value };
      },
    } as unknown as ClaudeSdk.Query);
    yield* Effect.addFinalizer(() => Effect.sync(() => query.mockRestore()));
    yield* Effect.gen(function* () {
      const runner = yield* ClaudeAgentSdkQueryRunner;
      const session = yield* runner.open({
        threadId: ThreadId.make("thread-first"),
        providerSessionId: ProviderSessionId.make("session-first"),
        options: {
          sessionId: "native-session-first",
          model: "claude-sonnet-4-6",
          tools: [],
          permissionMode: "default",
        },
      });
      yield* Stream.runDrain(session.messages);
      const first = writes
        .map((write) => write.event?.payload)
        .filter((payload) => payload?.type === "query.first_message");
      assert.equal(first.length, 1);
      assert.deepInclude(first[0] as Record<string, unknown>, {
        messageType: "system",
        subtype: "init",
      });
      assert.isAtLeast(first[0]?.elapsedMs ?? -1, 0);
    }).pipe(
      Effect.provide(
        layerQueryRunner.pipe(
          Layer.provide(PortScanner.layerTest),
          Layer.provide(
            Layer.succeed(ProviderEventLoggers, {
              native: {
                filePath: "/tmp/events.log",
                write: (event) => Effect.sync(() => void writes.push(event as never)),
                close: () => Effect.void,
              },
              canonical: undefined,
            }),
          ),
        ),
      ),
    );
  }).pipe(Effect.provide(NodeServices.layer)),
);

/** A CLI that sends only what the test tells it to, and stays silent the rest of the time. */
const withQuietCli = <E>(
  test: (cli: {
    readonly close: ReturnType<typeof vi.fn>;
    readonly prompt: Effect.Effect<void, ClaudeAgentSdkQueryRunnerError>;
    readonly reply: (message: object) => Effect.Effect<void>;
    readonly exit: Fiber.Fiber<Exit.Exit<void, ClaudeAgentSdkQueryRunnerError>>;
  }) => Effect.Effect<void, E>,
) =>
  Effect.gen(function* () {
    const close = vi.fn();
    let sent!: ReadableStreamDefaultController<object>;
    const output = new ReadableStream<object>({ start: (controller) => void (sent = controller) });
    const reader = output.getReader();
    const received = yield* Queue.unbounded<object>();
    const query = vi.spyOn(ClaudeSdk, "query").mockReturnValue({
      next: () => reader.read(),
      close,
    } as unknown as ClaudeSdk.Query);
    yield* Effect.addFinalizer(() => Effect.sync(() => query.mockRestore()));
    yield* Effect.gen(function* () {
      const runner = yield* ClaudeAgentSdkQueryRunner;
      const session = yield* runner.open({
        threadId: ThreadId.make("thread-silent"),
        providerSessionId: ProviderSessionId.make("session-silent"),
        options: {
          sessionId: "native-session-silent",
          model: "claude-sonnet-4-6",
          tools: [],
          permissionMode: "default",
        },
      });
      const exit = yield* session.messages.pipe(
        Stream.runForEach((message) => Queue.offer(received, message)),
        Effect.exit,
        Effect.forkChild,
      );
      yield* test({
        close,
        prompt: session.offer({
          type: "user",
          message: { role: "user", content: "hi" },
          parent_tool_use_id: null,
        }),
        reply: (message) =>
          Effect.sync(() => sent.enqueue(message)).pipe(
            Effect.andThen(Queue.take(received)),
            Effect.asVoid,
          ),
        exit,
      });
    }).pipe(
      Effect.provide(
        layerQueryRunner.pipe(
          Layer.provide(PortScanner.layerTest),
          Layer.provide(
            Layer.succeed(ProviderEventLoggers, { native: undefined, canonical: undefined }),
          ),
        ),
      ),
    );
  }).pipe(Effect.provide(NodeServices.layer));

const failureMessage = (exit: Exit.Exit<void, ClaudeAgentSdkQueryRunnerError>) =>
  Exit.isFailure(exit)
    ? makeProviderFailure({ cause: Cause.squash(exit.cause), class: "transport_error" }).message
    : "";

it.effect("fails and closes a CLI that sends nothing after the first prompt", () =>
  withQuietCli((cli) =>
    Effect.gen(function* () {
      // No prompt yet: a quiet CLI is normal.
      yield* TestClock.adjust("10 minutes");
      assert.equal(cli.close.mock.calls.length, 0);
      yield* cli.prompt;
      yield* TestClock.adjust("5 minutes");
      const message = failureMessage(yield* Fiber.join(cli.exit));
      assert.include(message, "Claude did not respond for 5 minutes");
      assert.include(message, "Start a new thread");
      assert.equal(cli.close.mock.calls.length, 1);
    }),
  ),
);

it.effect("fails and closes a CLI that goes silent after a follow-up prompt", () =>
  withQuietCli((cli) =>
    Effect.gen(function* () {
      yield* cli.prompt;
      yield* cli.reply({ type: "system", subtype: "init" });
      yield* TestClock.adjust("1 minute");
      yield* cli.reply({ type: "result", subtype: "success" });
      yield* cli.prompt;
      // The follow-up gets its own full 5 minutes.
      yield* TestClock.adjust("299 seconds");
      assert.equal(cli.close.mock.calls.length, 0);
      yield* TestClock.adjust("1 second");
      const message = failureMessage(yield* Fiber.join(cli.exit));
      assert.include(message, "Claude did not respond for 5 minutes");
      assert.notInclude(message, "new thread");
      assert.equal(cli.close.mock.calls.length, 1);
    }),
  ),
);

it.effect("keeps a slow turn that already answered, also when a prompt arrives during it", () =>
  withQuietCli((cli) =>
    Effect.gen(function* () {
      yield* cli.prompt;
      yield* TestClock.adjust("299 seconds");
      yield* cli.reply({ type: "system", subtype: "init" });
      // A long tool call sends nothing.
      yield* TestClock.adjust("30 minutes");
      yield* cli.prompt;
      yield* TestClock.adjust("30 minutes");
      yield* cli.reply({ type: "result", subtype: "success" });
      // An idle CLI with no prompt waits as long as the user does.
      yield* TestClock.adjust("30 minutes");
      yield* cli.reply({ type: "system", subtype: "status" });
      assert.equal(cli.close.mock.calls.length, 0);
    }),
  ),
);
