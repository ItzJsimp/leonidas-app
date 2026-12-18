// @effect-diagnostics nodeBuiltinImport:off - the state files are small JSON files in the state folder.
// @effect-diagnostics globalDate:off - the runner compares stored ISO times with wall-clock time.
// @effect-diagnostics globalDateInEffect:off - the runner compares stored ISO times with wall-clock time.
import {
  CommandId,
  MessageId,
  ModelSelection,
  ProviderInstanceId,
  ThreadId,
  type DutiesStatusResult,
  type FeedEventDraft,
  type ProjectId,
} from "@t3tools/contracts";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Schedule from "effect/Schedule";
import * as Semaphore from "effect/Semaphore";
import * as Stream from "effect/Stream";
import * as NodePath from "node:path";

import * as ServerConfig from "../config.ts";
import { appendDraft } from "../events/eventsRpc.ts";
import * as Orchestrator from "../orchestration-v2/Orchestrator.ts";
import * as ThreadLaunch from "../orchestration-v2/ThreadLaunchService.ts";
import * as ThreadManagement from "../orchestration-v2/ThreadManagementService.ts";
import * as ProcessRunner from "../processRunner.ts";
import * as ProjectService from "../project/ProjectService.ts";
import { forkParked } from "../serverActivation.ts";
import { TaskBoardService } from "../taskBoard/TaskBoardService.ts";
import {
  dutyStateFile,
  dutyTick,
  readDutyState,
  type ActiveRun,
  type DutyPorts,
  type LoopCard,
  type PollResult,
} from "./dutyLoop.ts";

const TICK = "1 minute";
const STEP_COUNT = 5;
const MAX_STEP = 120;
const ACTOR = "Duty runner";

export class DutyService extends Context.Service<
  DutyService,
  {
    readonly status: Effect.Effect<DutiesStatusResult>;
  }
>()("t3/duties/DutyService") {}

const clip = (text: string) => (text.length <= MAX_STEP ? text : `${text.slice(0, MAX_STEP - 1)}…`);

/** A Duty engine id is `<providerInstanceId>/<model>`. */
const modelOf = (engine: string) => {
  const at = engine.indexOf("/");
  return at < 1
    ? null
    : ModelSelection.make({
        instanceId: ProviderInstanceId.make(engine.slice(0, at)),
        model: engine.slice(at + 1),
      });
};

/** The commands a card's Done when claims name in backticks. Only `vp` commands rerun. */
const gateCommand = (text: string) => {
  const found = /`(vp [^`]+)`/.exec(text)?.[1];
  return found === undefined ? null : found.split(/\s+/).filter((part) => part !== "");
};

const make = Effect.gen(function* () {
  const config = yield* ServerConfig.ServerConfig;
  const projectService = yield* ProjectService.ProjectService;
  const taskBoard = yield* TaskBoardService;
  const launch = yield* ThreadLaunch.ThreadLaunchService;
  const threads = yield* ThreadManagement.ThreadManagementService;
  const orchestrator = yield* Orchestrator.OrchestratorV2;
  const runner = yield* ProcessRunner.ProcessRunner;
  const stateFile = dutyStateFile(config.stateDir);
  const heartbeatFile = NodePath.join(config.stateDir, "duties-heartbeat.txt");

  const projects = projectService.snapshot.pipe(
    Effect.map((snapshot) => snapshot.projects),
    Effect.orElseSucceed(() => []),
  );
  const board = Effect.gen(function* () {
    const list = yield* projects;
    return { list, snapshot: yield* taskBoard.workspace(list) };
  });
  const aiosRoot = projects.pipe(Effect.flatMap((list) => taskBoard.aiosRoot(list)));
  const projectOf = (list: ReadonlyArray<{ id: ProjectId; slug?: string }>, taskProject: string) =>
    list.find((project) => project.id === taskProject || project.slug === taskProject);

  const cards = board.pipe(
    Effect.map(({ snapshot }) => {
      const created = readDutyState(stateFile).created;
      return snapshot.tasks.map((task): LoopCard => ({
        slug: task.id,
        title: task.title,
        createdBy: created[task.id]?.by ?? null,
        createdAt: new Date(task.createdAt).toISOString(),
        parent: task.parent ?? null,
        status: task.status,
        runStartedAt: null,
        stage: task.status,
        assignee: task.assignee ?? null,
        forceReview: task.labels.includes("force-review"),
      }));
    }),
    Effect.orElseSucceed((): ReadonlyArray<LoopCard> => []),
  );

  const taskOf = (slug: string) =>
    board.pipe(Effect.map(({ snapshot }) => snapshot.tasks.find((task) => task.id === slug)));

  const steps = (threadId: string) =>
    threads.getThreadProjection(ThreadId.make(threadId)).pipe(
      Effect.map((projection) =>
        projection.turnItems
          .flatMap((item) => {
            switch (item.type) {
              case "command_execution":
                return [clip(item.description ?? item.input)];
              case "file_change":
                return [`Edited ${item.fileName}`];
              case "file_search":
                return ["Searched the files"];
              case "web_search":
                return ["Searched the web"];
              default:
                return [];
            }
          })
          .slice(-STEP_COUNT),
      ),
      Effect.orElseSucceed((): string[] => []),
    );

  const poll = (run: ActiveRun): Effect.Effect<PollResult> =>
    threads.getThreadProjection(ThreadId.make(run.threadId)).pipe(
      Effect.flatMap((projection) => {
        const latest = projection.runs.at(-1);
        if (latest === undefined)
          return Effect.succeed<PollResult>({ state: "running", steps: [] });
        switch (latest.status) {
          case "completed":
            return Effect.succeed<PollResult>({ state: "succeeded" });
          case "failed":
            return Effect.succeed<PollResult>({
              state: "failed",
              error:
                projection.turnItems.findLast((item) => item.type === "error")?.failure.message ??
                "The run failed.",
            });
          case "cancelled":
          case "interrupted":
            return Effect.succeed<PollResult>({ state: "failed", error: "The run was stopped." });
          default:
            return steps(run.threadId).pipe(
              Effect.map((list): PollResult => ({ state: "running", steps: list })),
            );
        }
      }),
      Effect.catch(() =>
        Effect.succeed<PollResult>({ state: "failed", error: "The run thread is gone." }),
      ),
    );

  const ports: DutyPorts = {
    now: () => new Date(),
    // Duties read the board from the AIOS folder; with none they show a disabled state.
    enabled: aiosRoot.pipe(
      Effect.map((root) =>
        root === null
          ? ({ ok: false, reason: "Duties need an AIOS folder for their board." } as const)
          : ({ ok: true } as const),
      ),
      Effect.orElseSucceed(() => ({ ok: false, reason: "The board could not be read." }) as const),
    ),
    stateFile,
    heartbeatFile,
    cards,
    // shortcut: no quota, spend or CPU feed here yet, so the brakes see a full quota, no spend and
    // an idle machine; wire the usage service in when the Duty editor sets a brake.
    conditions: Effect.succeed({
      quotaLeft: 1,
      dollarsToday: 0,
      paidEngine: false,
      hour: new Date().getHours(),
      cpuBusy: false,
      rateLimited: false,
    }),
    // shortcut: no usage windows yet, so an `auto` engine finds none and starts nothing.
    windows: Effect.succeed([]),
    start: Effect.fn("DutyService.start")(function* ({ duty, card, engine, error }) {
      const { list } = yield* board;
      const task = yield* taskOf(card.slug);
      const model = modelOf(engine);
      const project = projectOf(list, task?.projectId ?? task?.projectSlug ?? task?.project ?? "");
      if (task === undefined || model === null || project === undefined) {
        return yield* Effect.die(new Error(`No run target for card ${card.slug}.`));
      }
      const threadId = ThreadId.make(`duty:${card.slug}:${Date.now()}`);
      yield* launch.launch({
        commandId: CommandId.make(`duty:${card.slug}:${Date.now()}`),
        threadId,
        projectId: project.id,
        title: `${duty.agentId}: ${task.title}`,
        modelSelection: model,
        runtimeMode: "auto",
        interactionMode: "default",
        workspaceStrategy: { type: "worktree", baseRef: "main", startFromOrigin: true },
        createdBy: "agent",
        creationSource: "mcp",
        initialMessage: {
          messageId: MessageId.make(`duty:${card.slug}:${Date.now()}`),
          text: [
            `You are the ${duty.agentId} agent on duty for stage "${duty.stage}".`,
            `Do task card ${card.slug}: read it with leo_board_task_get, work to each Done when item, and tick each one you prove with leo_board_task_update.`,
            ...(error === undefined ? [] : [`The last run failed with: ${error}. Fix that first.`]),
          ].join("\n"),
          attachments: [],
        },
      });
      yield* taskBoard.cardUpdate(
        {
          taskId: card.slug,
          actor: ACTOR,
          status: "in_progress",
          agent: { threadId, model: model.model },
          note: `${duty.agentId} started a run on ${engine}.`,
        },
        list,
      );
      return { threadId };
    }, Effect.orDie),
    poll,
    gates: Effect.fn("DutyService.gates")(
      function* (card: LoopCard) {
        const { list } = yield* board;
        const task = yield* taskOf(card.slug);
        const project = projectOf(
          list,
          task?.projectId ?? task?.projectSlug ?? task?.project ?? "",
        ) as { workspaceRoot?: string } | undefined;
        return yield* Effect.forEach(task?.gates ?? [], (gate) => {
          const command = gateCommand(gate.text);
          // A gate with no runnable command counts as not passed, so a person checks it.
          if (command === null || project?.workspaceRoot === undefined) {
            return Effect.succeed({ gate: gate.text, passed: false });
          }
          return runner
            .run({
              command: command[0]!,
              args: command.slice(1),
              cwd: project.workspaceRoot,
              timeout: "5 minutes",
              maxOutputBytes: 64 * 1024,
            })
            .pipe(
              Effect.map((out) => ({ gate: gate.text, passed: out.code === 0 })),
              Effect.orElseSucceed(() => ({ gate: gate.text, passed: false })),
            );
        });
      },
      Effect.orElseSucceed(() => []),
    ),
    settle: (card, to, note) =>
      projects.pipe(
        Effect.flatMap((list) =>
          taskBoard.cardUpdate(
            { taskId: card.slug, actor: ACTOR, status: to, note, claimedBy: null },
            list,
          ),
        ),
        Effect.asVoid,
        Effect.catchCause((cause) => Effect.logWarning("duty settle failed", { cause })),
      ),
    alertBlocked: (card, error) =>
      aiosRoot.pipe(
        Effect.flatMap((root) =>
          appendDraft(root, {
            level: "needs_you",
            type: "task.blocked",
            title: clip(`Blocked: ${card.title}`),
            body: clip(error),
            actor: { kind: "agent", name: ACTOR },
            target: { task: card.slug },
            actions: [{ label: "Open card", kind: "open_task", ref: card.slug }],
            dedupe: `task.blocked:${card.slug}:${error.length}`,
          } satisfies FeedEventDraft),
        ),
        Effect.asVoid,
        Effect.catchCause((cause) => Effect.logWarning("duty alert failed", { cause })),
      ),
  };

  const tick = dutyTick(ports).pipe(
    Effect.catchCause((cause) => Effect.logWarning("duty tick failed", { cause })),
  );
  // A second wake while one runs would race the state file, so wakes queue.
  const wake = yield* Semaphore.make(1);
  const run = wake.withPermits(1)(tick);

  yield* forkParked(run.pipe(Effect.repeat(Schedule.spaced(TICK))));
  // Board events: a finished checkpoint means a run moved, so settle it now, not in a minute.
  yield* forkParked(
    Stream.runForEach(orchestrator.streamDomainEvents, (event) =>
      event.type === "checkpoint.captured" ? run : Effect.void,
    ),
  );

  return DutyService.of({
    status: Effect.gen(function* () {
      const state = readDutyState(stateFile);
      const gate = yield* ports.enabled;
      return {
        enabled: gate.ok,
        reason: gate.ok ? null : gate.reason,
        paused: state.pausedAll,
        runs: Object.values(state.active).map((active) => ({
          taskId: active.slug,
          threadId: active.threadId,
          agentId: active.agentId,
          startedAt: active.startedAt,
          steps: active.steps,
        })),
        idle: Object.entries(state.idle)
          .filter(([, reason]) => reason !== "")
          .map(([agentId, reason]) => ({ agentId, reason })),
      };
    }),
  });
});

export const layer = Layer.effect(DutyService, make);
