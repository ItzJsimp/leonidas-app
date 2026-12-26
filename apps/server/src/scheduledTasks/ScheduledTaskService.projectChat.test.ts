import * as NodeCrypto from "@effect/platform-node/NodeCrypto";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, it } from "@effect/vitest";
import { ScheduledTaskUpsertInput } from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";
import * as SqlClient from "effect/sql/SqlClient";
import * as TestClock from "effect/testing/TestClock";

import * as ServerConfig from "../config.ts";
import * as ProjectionStore from "../orchestration-v2/ProjectionStore.ts";
import * as ThreadLaunchService from "../orchestration-v2/ThreadLaunchService.ts";
import * as ThreadManagementService from "../orchestration-v2/ThreadManagementService.ts";
import * as SqlitePersistence from "../persistence/Sqlite.ts";
import * as ManagedProjectFolders from "../project/ManagedProjectFolders.ts";
import * as ProjectService from "../project/ProjectService.ts";
import * as ProviderRegistry from "../provider/ProviderRegistry.ts";
import * as Scheduler from "../scheduling/Scheduler.ts";
import * as SecretRequests from "../secrets/SecretRequests.ts";
import * as ServerSettings from "../serverSettings.ts";
import * as SubagentRuns from "../subagents/SubagentRuns.ts";
import { TaskBoardService } from "../taskBoard/TaskBoardService.ts";
import * as UsageService from "../usage/UsageService.ts";
import * as ScheduledTaskGuard from "./ScheduledTaskGuard.ts";
import * as ScheduledTaskService from "./ScheduledTaskService.ts";

const decodeInput = Schema.decodeUnknownEffect(ScheduledTaskUpsertInput);
const input = {
  commandId: "report",
  title: "Nightly review",
  prompt: "Review the open pull requests.",
  enabled: true,
  schedule: { type: "interval", everyMs: 60_000 },
  projectId: "project-report",
  workspaceStrategy: { type: "root" },
  modelSelection: { instanceId: "codex", model: "gpt-5.4" },
  runtimeMode: "auto",
  interactionMode: "default",
};

interface World {
  chat: string | null;
  chatArchived: boolean;
  /** The runtime mode of every existing chat a run can continue. */
  chatMode: string;
  /** Make the start of a helper run fail. */
  refuseHelper: boolean;
  readonly helpers: Array<Record<string, any>>;
  readonly launches: Array<Record<string, any>>;
  readonly sends: Array<Record<string, any>>;
}

const harness = <A, E>(
  body: (h: {
    readonly service: ScheduledTaskService.ScheduledTaskService["Service"];
    readonly world: World;
    readonly sql: SqlClient.SqlClient;
    readonly minute: Effect.Effect<void>;
  }) => Effect.Effect<A, E>,
  options: { readonly projectChatEnabled?: boolean } = {},
) =>
  Effect.gen(function* () {
    const world: World = {
      chat: "thread-project-chat",
      chatArchived: false,
      chatMode: "auto",
      refuseHelper: false,
      helpers: [],
      launches: [],
      sends: [],
    };
    const workers = new Map<string, Effect.Effect<void>>();
    const config = ServerConfig.layerTest(process.cwd(), { prefix: "automation-report-" }).pipe(
      Layer.provide(NodeServices.layer),
    );
    const threads = Layer.mock(ThreadManagementService.ThreadManagementService)({
      getThreadShell: ((threadId: string) =>
        Effect.sync(() => ({
          runtimeMode: world.chatMode,
          archivedAt: threadId === world.chat && world.chatArchived ? "archived" : null,
        }))) as never,
      getThreadRecords: (() => Effect.succeed({ runs: [] })) as never,
      sendToThread: ((send: Record<string, any>) =>
        Effect.sync(() => void world.sends.push(send))) as never,
      dispatch: ((command: Record<string, any>) =>
        Effect.suspend(() => {
          world.helpers.push(command);
          return world.refuseHelper && command.failure === undefined
            ? Effect.fail("That provider is not set up.")
            : Effect.succeed({ sequence: 1, storedEvents: [] });
        })) as never,
    });
    const guard = ScheduledTaskGuard.layer.pipe(
      Layer.provide(
        Layer.mergeAll(
          config,
          threads,
          ServerSettings.layerTest({
            projectChatEnabled: options.projectChatEnabled ?? true,
          }),
          Layer.mock(ProjectionStore.ProjectionStoreV2)({
            getProjectChatId: (() => Effect.sync(() => world.chat)) as never,
          }),
          Layer.mock(ProviderRegistry.ProviderRegistry)({ getProviders: Effect.succeed([]) }),
          Layer.mock(SubagentRuns.SubagentRuns)({}),
          Layer.mock(UsageService.UsageService)({}),
          Layer.mock(ProjectService.ProjectService)({}),
          Layer.mock(TaskBoardService)({}),
        ),
      ),
    );
    const dependencies = Layer.mergeAll(
      guard,
      threads,
      NodeCrypto.layer,
      Layer.succeed(Scheduler.Scheduler, {
        register: <E2, R>(name: string, work: Effect.Effect<void, E2, R>) =>
          Effect.gen(function* () {
            const context = yield* Effect.context<R>();
            workers.set(name, work.pipe(Effect.provideContext(context), Effect.orDie));
          }),
      }),
      Layer.mock(ThreadLaunchService.ThreadLaunchService)({
        launch: ((launch: Record<string, any>) =>
          Effect.sync(() => {
            world.launches.push(launch);
            return { threadId: `thread-${world.launches.length}` };
          })) as never,
      }),
      Layer.mock(ManagedProjectFolders.ManagedProjectFolders)({
        namedProjectsRoot: "/projects",
        isScratchProject: () => Effect.succeed(false),
      }),
      Layer.mock(SecretRequests.SecretRequests)({}),
    );
    return yield* Effect.gen(function* () {
      const service = yield* ScheduledTaskService.ScheduledTaskService;
      const tick = Effect.suspend(() => workers.get("scheduled-tasks")!);
      return yield* body({
        service,
        world,
        sql: yield* SqlClient.SqlClient,
        minute: TestClock.adjust("61 seconds").pipe(Effect.andThen(tick)),
      });
    }).pipe(
      Effect.provide(
        Layer.fresh(
          Layer.merge(ScheduledTaskService.layer.pipe(Layer.provide(dependencies)), config),
        ),
      ),
    );
  }).pipe(Effect.provide(SqlitePersistence.layerMemory));

const create = (
  service: ScheduledTaskService.ScheduledTaskService["Service"],
  patch: Record<string, unknown> = {},
) =>
  decodeInput({ ...input, ...patch }).pipe(
    Effect.flatMap(service.upsert),
    Effect.map(({ task }) => task),
  );

it.effect("a new automation runs as a helper of the Project chat", () =>
  harness(({ service, world, minute }) =>
    Effect.gen(function* () {
      const task = yield* create(service);
      yield* minute;

      assert.lengthOf(world.launches, 0);
      assert.lengthOf(world.helpers, 1);
      const [helper] = world.helpers;
      assert.equal(helper!.type, "automation_run.request");
      assert.equal(helper!.parentThreadId, "thread-project-chat");
      assert.equal(helper!.scheduledTaskId, task.id);
      assert.equal(helper!.title, "Nightly review");
      assert.equal(helper!.task, "Review the open pull requests.");
      assert.equal(helper!.runtimeMode, "auto");
      const { tasks } = yield* service.list();
      assert.equal(tasks[0]!.lastRunStatus, "succeeded");

      // The next run is a fresh helper.
      yield* minute;
      assert.lengthOf(world.helpers, 2);
      assert.notEqual(world.helpers[1]!.commandId, helper!.commandId);
    }),
  ),
);

it.effect.each([
  { when: "the project has no Project chat", arrange: (world: World) => (world.chat = null) },
  { when: "the Project chat is archived", arrange: (world: World) => (world.chatArchived = true) },
])("a run works as before when $when", ({ arrange }) =>
  harness(({ service, world }) =>
    Effect.gen(function* () {
      const task = yield* create(service);
      arrange(world);
      yield* service.runNow({ id: task.id });
      assert.lengthOf(world.helpers, 0);
      assert.lengthOf(world.launches, 1);
    }),
  ),
);

it.effect("a run works as before while the Project chat switch is off", () =>
  harness(
    ({ service, world }) =>
      Effect.gen(function* () {
        const task = yield* create(service);
        yield* service.runNow({ id: task.id });
        assert.lengthOf(world.helpers, 0);
        assert.lengthOf(world.launches, 1);
      }),
    { projectChatEnabled: false },
  ),
);

it.effect("an automation saved before this change keeps its behavior after an edit", () =>
  harness(({ service, world, sql }) =>
    Effect.gen(function* () {
      const task = yield* create(service, { threadId: "thread-old" });
      // Rows from before migration 77 hold the column default.
      yield* sql`UPDATE scheduled_tasks SET reports_to_project = 0`;
      yield* create(service, { id: task.id, title: "Renamed", threadId: null });
      yield* service.runNow({ id: task.id });
      assert.lengthOf(world.helpers, 0);
      assert.lengthOf(world.launches, 1);
    }),
  ),
);

it.effect("a prompt the user queued for later opens its own chat", () =>
  harness(({ service, world }) =>
    Effect.gen(function* () {
      const task = yield* create(service, { id: "saved-item:later" });
      yield* service.runNow({ id: task.id });
      assert.lengthOf(world.helpers, 0);
      assert.lengthOf(world.launches, 1);
    }),
  ),
);

it.effect("continues another chat, and replaces a message into the Project chat", () =>
  harness(({ service, world }) =>
    Effect.gen(function* () {
      const bound = yield* create(service, { commandId: "bound", threadId: "thread-other" });
      yield* service.runNow({ id: bound.id });
      assert.lengthOf(world.sends, 1);
      assert.lengthOf(world.helpers, 0);

      const inChat = yield* create(service, {
        commandId: "in-chat",
        threadId: "thread-project-chat",
      });
      // The chat allows everything; the helper gets only what the automation saved.
      world.chatMode = "full-access";
      yield* service.runNow({ id: inChat.id });
      assert.lengthOf(world.sends, 1);
      assert.lengthOf(world.helpers, 1);
      assert.equal(world.helpers[0]!.runtimeMode, "auto");
    }),
  ),
);

it.effect("a webhook run does not give its helper full access", () =>
  harness(({ service, world }) =>
    Effect.gen(function* () {
      const task = yield* create(service, {
        schedule: { type: "webhook" },
        runtimeMode: "full-access",
      });
      yield* service.triggerWebhook({
        hookId: task.id,
        token: task.webhook?.path.split("/").at(-1) ?? "",
        method: "POST",
        path: `/api/hooks/${task.id}`,
        query: "",
        headers: {},
        body: new TextEncoder().encode("{}"),
        bodyText: "{}",
      });
      yield* Effect.yieldNow.pipe(
        Effect.repeat({ until: () => world.helpers.length > 0, times: 1_000 }),
      );
      assert.lengthOf(world.launches, 0);
      assert.equal(world.helpers[0]?.runtimeMode, "approval-required");
    }),
  ),
);

it.effect("records a run that could not start as one failed result", () =>
  harness(({ service, world }) =>
    Effect.gen(function* () {
      const task = yield* create(service);
      world.refuseHelper = true;
      yield* service.runNow({ id: task.id });

      assert.lengthOf(world.helpers, 2);
      assert.include(world.helpers[1]!.failure, "That provider is not set up.");
      assert.notEqual(world.helpers[1]!.commandId, world.helpers[0]!.commandId);
      const { tasks } = yield* service.list();
      assert.equal(tasks[0]!.lastRunStatus, "failed");
    }),
  ),
);
