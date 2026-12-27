// @effect-diagnostics nodeBuiltinImport:off - the test writes duties.json and reads the event feed.
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";

import * as NodeCrypto from "@effect/platform-node/NodeCrypto";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, it } from "@effect/vitest";
import { ScheduledTaskUpsertInput, type ServerProvider } from "@t3tools/contracts";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";
import * as TestClock from "effect/testing/TestClock";

import * as ServerConfig from "../config.ts";
import { writeDutyState, dutyStateFile, readDutyState } from "../duties/dutyLoop.ts";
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
  commandId: "limits",
  title: "Nightly review",
  prompt: "Review the open pull requests.",
  enabled: true,
  schedule: { type: "interval", everyMs: 60_000 },
  projectId: "project-limits",
  workspaceStrategy: { type: "root" },
  modelSelection: { instanceId: "codex", model: "gpt-5.4" },
  runtimeMode: "auto",
  interactionMode: "default",
};

const account = (usedPercent?: number) =>
  ({
    instanceId: "codex",
    driver: "codex",
    enabled: true,
    installed: true,
    auth: {},
    models: [],
    ...(usedPercent === undefined
      ? {}
      : { usageLimits: { windows: [{ label: "weekly", usedPercent }] } }),
  }) as unknown as ServerProvider;

interface World {
  provider: ServerProvider;
  spendUsd: number;
  /** How each new run ends, in order; "throw" makes the start itself fail. */
  endings: Array<string>;
  readonly runs: Map<string, { userMessageId: string; status: string }>;
  launches: number;
}

const harness = <A, E>(
  body: (h: {
    readonly service: ScheduledTaskService.ScheduledTaskService["Service"];
    readonly world: World;
    readonly stateDir: string;
    readonly tick: Effect.Effect<void>;
    readonly minute: Effect.Effect<void>;
    readonly notices: () => ReadonlyArray<{ type: string; target: { automation: string } }>;
  }) => Effect.Effect<A, E>,
  settings: Parameters<typeof ServerSettings.layerTest>[0] = {},
) =>
  Effect.gen(function* () {
    const world: World = {
      provider: account(10),
      spendUsd: 0,
      endings: [],
      runs: new Map(),
      launches: 0,
    };
    const aiosRoot = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "automation-aios-"));
    const workers = new Map<string, Effect.Effect<void>>();
    const config = ServerConfig.layerTest(process.cwd(), { prefix: "automation-limits-" }).pipe(
      Layer.provide(NodeServices.layer),
    );
    const threads = Layer.mock(ThreadManagementService.ThreadManagementService)({
      getThreadShell: () => Effect.succeed(null),
      getThreadRecords: ((threadId: string) =>
        Effect.sync(() => ({ runs: [world.runs.get(threadId)] }))) as never,
    });
    const guard = ScheduledTaskGuard.layer.pipe(
      Layer.provide(
        Layer.mergeAll(
          config,
          threads,
          ServerSettings.layerTest(settings),
          Layer.mock(ProviderRegistry.ProviderRegistry)({
            getProviders: Effect.sync(() => [world.provider]),
          }),
          Layer.mock(SubagentRuns.SubagentRuns)({
            spawnContext: () => Effect.sync(() => ({ spendUsd: world.spendUsd }) as never),
          }),
          Layer.mock(UsageService.UsageService)({ rateFor: () => Effect.succeed(null) }),
          Layer.mock(ProjectService.ProjectService)({
            snapshot: Effect.succeed({ projects: [] } as never),
          }),
          Layer.mock(TaskBoardService)({ aiosRoot: () => Effect.succeed(aiosRoot) }),
          Layer.mock(ProjectionStore.ProjectionStoreV2)({}),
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
        launch: (launch) =>
          Effect.suspend(() => {
            const ending = world.endings[world.launches] ?? "completed";
            const threadId = `thread-${++world.launches}`;
            if (ending === "throw") return Effect.die(new Error("injected start failure"));
            world.runs.set(threadId, {
              userMessageId: String(launch.initialMessage?.messageId),
              status: ending,
            });
            return Effect.succeed({ threadId } as never);
          }),
      }),
      Layer.mock(ManagedProjectFolders.ManagedProjectFolders)({
        namedProjectsRoot: "/projects",
        isScratchProject: () => Effect.succeed(false),
      }),
      Layer.mock(SecretRequests.SecretRequests)({}),
    );
    return yield* Effect.gen(function* () {
      const service = yield* ScheduledTaskService.ScheduledTaskService;
      const { stateDir } = yield* ServerConfig.ServerConfig;
      const tick = Effect.suspend(() => workers.get("scheduled-tasks")!);
      return yield* body({
        service,
        world,
        stateDir,
        tick,
        minute: TestClock.adjust("61 seconds").pipe(Effect.andThen(tick)),
        notices: () => {
          const folder = NodePath.join(aiosRoot, "events");
          if (!NodeFS.existsSync(folder)) return [];
          return NodeFS.readdirSync(folder)
            .flatMap((file) => NodeFS.readFileSync(NodePath.join(folder, file), "utf8").split("\n"))
            .filter((line) => line !== "")
            .map((line) => JSON.parse(line));
        },
      });
    }).pipe(
      Effect.provide(
        Layer.fresh(
          Layer.merge(ScheduledTaskService.layer.pipe(Layer.provide(dependencies)), config),
        ),
      ),
    );
  }).pipe(Effect.provide(SqlitePersistence.layerMemory));

const only = (service: ScheduledTaskService.ScheduledTaskService["Service"]) =>
  service.list().pipe(Effect.map(({ tasks }) => tasks[0]!));

const duties = (stateDir: string, patch: object) => {
  const file = dutyStateFile(stateDir);
  writeDutyState(file, { ...readDutyState(file), ...patch });
};

// The test clock starts at the epoch.
const hour = DateTime.toParts(
  DateTime.makeZonedUnsafe(0, { timeZone: DateTime.zoneMakeLocal() }),
).hour;

it.effect.each([
  {
    limit: "Pause all",
    arrange: (_: World, stateDir: string) => duties(stateDir, { pausedAll: true }),
    reason: "Skipped because all automatic work is paused.",
  },
  {
    limit: "allowed hours",
    arrange: (_: World, stateDir: string) =>
      duties(stateDir, {
        brakes: {
          quotaReserve: null,
          dailyDollarCap: null,
          awayHours: { from: (hour + 2) % 24, to: (hour + 3) % 24 },
        },
      }),
    reason: "Skipped because this is outside the hours you allow for automatic work.",
  },
  {
    limit: "the plan limit",
    arrange: (world: World) => {
      world.provider = account(90);
    },
    reason: "Skipped because this account has reached 90% of its plan limit.",
  },
  {
    limit: "the dollar limit",
    arrange: (world: World) => {
      world.provider = account();
      world.spendUsd = 5;
    },
    reason: "Skipped because today's spending on this account reached your $5 daily limit.",
  },
])("skips a run at $limit with a reason and a next time", ({ arrange, reason }) =>
  harness(
    ({ service, world, stateDir, minute }) =>
      Effect.gen(function* () {
        yield* service.upsert(yield* decodeInput(input));
        arrange(world, stateDir);
        yield* minute;

        const task = yield* only(service);
        assert.equal(world.launches, 0);
        assert.equal(task.lastRunError, reason);
        assert.isTrue(task.enabled);
        const now = DateTime.toEpochMillis(yield* DateTime.now);
        assert.isAbove(Date.parse(task.nextRunAt!), now);
      }),
    { subagentDailyCapUsd: 5 },
  ),
);

it.effect("stops an agent's Run now at a limit, but not a person's", () =>
  harness(({ service, world, stateDir }) =>
    Effect.gen(function* () {
      const { task } = yield* service.upsert(yield* decodeInput(input));
      duties(stateDir, { pausedAll: true });

      const byAgent = yield* service.runNow({ id: task.id }, { byAgent: true });
      assert.equal(byAgent.skipped, "Skipped because all automatic work is paused.");
      assert.equal(world.launches, 0);
      // The run was not due, so its time stays.
      assert.equal(byAgent.task.nextRunAt, task.nextRunAt);

      yield* service.runNow({ id: task.id });
      assert.equal(world.launches, 1);
    }),
  ),
);

it.effect("records a webhook message that a limit stops as skipped", () =>
  harness(({ service, world, stateDir }) =>
    Effect.gen(function* () {
      const { task } = yield* service.upsert(
        yield* decodeInput({ ...input, schedule: { type: "webhook" } }),
      );
      duties(stateDir, { pausedAll: true });
      const bodyText = "{}";
      yield* service.triggerWebhook({
        hookId: task.id,
        token: task.webhook!.path.split("/").at(-1)!,
        method: "POST",
        path: task.webhook!.path,
        query: "",
        headers: {},
        body: new TextEncoder().encode(bodyText),
        bodyText,
      });
      const delivery = () =>
        service
          .listWebhookDeliveries({ id: task.id })
          .pipe(Effect.map(({ deliveries }) => deliveries[0]!));
      let logged = yield* delivery();
      for (let turn = 0; logged.outcome === "accepted" && turn < 500; turn++) {
        yield* Effect.yieldNow;
        logged = yield* delivery();
      }

      assert.equal(logged.error, "Skipped because all automatic work is paused.");
      assert.isFalse(logged.pendingWindow);
      assert.equal(world.launches, 0);
    }),
  ),
);

it.effect.each(["failed", "throw"])(
  "turns an automation off after 3 runs that end as %s, and says so once",
  (ending) =>
    harness(({ service, world, tick, minute, notices }) =>
      Effect.gen(function* () {
        const { task } = yield* service.upsert(yield* decodeInput(input));
        world.endings = [ending, ending, ending];
        yield* minute;
        yield* minute;
        yield* minute;
        yield* tick;
        yield* minute;

        const stopped = yield* only(service);
        assert.equal(world.launches, 3);
        assert.isFalse(stopped.enabled);
        assert.isNull(stopped.nextRunAt);
        assert.equal(stopped.lastRunError, "Turned off because the last 3 runs failed.");
        assert.deepEqual(
          notices().map((event) => [event.type, event.target.automation]),
          [["automation.stopped", task.id]],
        );

        // Turning it on again starts a fresh count.
        world.endings[3] = "failed";
        yield* service.setEnabled({ id: task.id, enabled: true });
        yield* minute;
        yield* tick;
        assert.isTrue((yield* only(service)).enabled);
      }),
    ),
);

it.effect.each([
  {
    name: "a success starts the count again",
    endings: ["failed", "failed", "completed", "failed"],
  },
  { name: "a run the user stopped is not counted", endings: ["failed", "failed", "interrupted"] },
])("stays on when $name", ({ endings }) =>
  harness(({ service, world, tick, minute }) =>
    Effect.gen(function* () {
      yield* service.upsert(yield* decodeInput(input));
      world.endings = [...endings];
      for (const _ of endings) yield* minute;
      yield* tick;

      assert.isTrue((yield* only(service)).enabled);
      assert.equal(world.launches, endings.length);
    }),
  ),
);

it.effect("counts a failure that follows a run which waits for a person", () =>
  harness(({ service, world, tick, minute }) =>
    Effect.gen(function* () {
      yield* service.upsert(yield* decodeInput(input));
      world.endings = ["waiting", "failed", "failed", "failed"];
      for (const _ of world.endings) yield* minute;
      yield* tick;

      assert.isFalse((yield* only(service)).enabled);
    }),
  ),
);
