// @effect-diagnostics nodeBuiltinImport:off - the state files are small JSON files in the state folder.
// @effect-diagnostics globalDate:off - the runner compares stored ISO times with wall-clock time.
// @effect-diagnostics globalDateInEffect:off - the runner compares stored ISO times with wall-clock time.
import {
  CommandId,
  MessageId,
  ModelSelection,
  ProviderInstanceId,
  ThreadId,
  type DutiesConfigureInput,
  type DutiesDryRunInput,
  type DutiesDryRunResult,
  type DutiesRemoveLessonInput,
  type DutiesStatusResult,
  type FeedEventDraft,
  type ProjectId,
} from "@t3tools/contracts";
import * as Clock from "effect/Clock";
import * as Context from "effect/Context";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Schedule from "effect/Schedule";
import * as Semaphore from "effect/Semaphore";
import * as Stream from "effect/Stream";
import * as NodePath from "node:path";
import * as NodeProcess from "node:process";

import * as ServerConfig from "../config.ts";
import { appendDraft } from "../events/eventsRpc.ts";
import * as Orchestrator from "../orchestration-v2/Orchestrator.ts";
import * as ThreadLaunch from "../orchestration-v2/ThreadLaunchService.ts";
import * as ThreadManagement from "../orchestration-v2/ThreadManagementService.ts";
import * as ProcessRunner from "../processRunner.ts";
import * as ProjectService from "../project/ProjectService.ts";
import * as ProviderRegistry from "../provider/ProviderRegistry.ts";
import { forkParked } from "../serverActivation.ts";
import * as SubagentRuns from "../subagents/SubagentRuns.ts";
import { TaskBoardService } from "../taskBoard/TaskBoardService.ts";
import * as UsageService from "../usage/UsageService.ts";
import { dutyPrompt, notesFileOf, readNotes, removeLesson } from "./agentNotes.ts";
import { applyConfigure, brakeProblem } from "./configure.ts";
import { trayBadge } from "./duty.ts";
import { dryRun } from "./dryRun.ts";
import {
  dutyStateFile,
  dutyTick,
  readDutyState,
  writeDutyState,
  type ActiveRun,
  type DutyPorts,
  type LoopCard,
  type PollResult,
} from "./dutyLoop.ts";
import { syncHeartbeatTask } from "./heartbeat.ts";
import { autoWindows, cpuBusyNow, enginePaid, engineConditions } from "./liveConditions.ts";

const TICK = "1 minute";
const STEP_COUNT = 5;
const MAX_STEP = 120;
const ACTOR = "Duty runner";

export class DutyService extends Context.Service<
  DutyService,
  {
    readonly status: Effect.Effect<DutiesStatusResult>;
    /** Saves one Duty and the brakes. Dies with the reason when a brake setting is not allowed; the editor checks first. */
    readonly configure: (input: DutiesConfigureInput) => Effect.Effect<DutiesStatusResult>;
    /** Pauses or resumes every Duty. The next tick starts nothing while paused. */
    readonly setPaused: (paused: boolean) => Effect.Effect<DutiesStatusResult>;
    /** Deletes one lesson, so the agent's next run does not read it. */
    readonly removeLesson: (input: DutiesRemoveLessonInput) => Effect.Effect<DutiesStatusResult>;
    readonly dryRun: (input: DutiesDryRunInput) => Effect.Effect<DutiesDryRunResult>;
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
  const registry = yield* ProviderRegistry.ProviderRegistry;
  const subagentRuns = yield* SubagentRuns.SubagentRuns;
  const usageService = yield* UsageService.UsageService;
  const stateFile = dutyStateFile(config.stateDir);
  const notesFile = notesFileOf(stateFile);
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

  const reply = (run: ActiveRun) =>
    threads.getThreadProjection(ThreadId.make(run.threadId)).pipe(
      Effect.map((projection) => {
        const last = projection.turnItems.findLast((item) => item.type === "assistant_message");
        return last?.type === "assistant_message" ? last.text : "";
      }),
      Effect.orElseSucceed(() => ""),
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
    // Quota and rate limits come from the engine's own account, spend from the same feed the spawn
    // gate reads, and CPU from the machine. A Duty run's own paid spend is added by the loop.
    conditions: Effect.fn("DutyService.conditions")(function* (engine) {
      const providers = yield* registry.getProviders;
      const nowMs = yield* Clock.currentTimeMillis;
      const account = engine === null ? "" : engine.slice(0, Math.max(0, engine.indexOf("/")));
      // Spend matters only to a paid engine, so a plan or local engine skips the read.
      const dollarsToday =
        enginePaid(providers, engine, nowMs) && account !== ""
          ? yield* subagentRuns
              .spawnContext(
                {
                  threadId: "duty-runner",
                  account: ProviderInstanceId.make(account),
                  sinceIso: DateTime.formatIso(
                    DateTime.toUtc(
                      DateTime.startOf(
                        DateTime.makeZonedUnsafe(nowMs, { timeZone: DateTime.zoneMakeLocal() }),
                        "day",
                      ),
                    ),
                  ),
                },
                usageService.rateFor,
              )
              .pipe(
                Effect.map((facts) => facts.spendUsd),
                // A spend read that fails counts as at the cap, so a paid run never starts blind.
                Effect.orElseSucceed(() => Number.POSITIVE_INFINITY),
              )
          : 0;
      return engineConditions({ providers, engine, nowMs, dollarsToday, cpuBusy: cpuBusyNow() });
    }, Effect.orDie),
    windows: registry.getProviders.pipe(
      Effect.flatMap((providers) =>
        Clock.currentTimeMillis.pipe(Effect.map((nowMs) => autoWindows(providers, nowMs))),
      ),
      Effect.orDie,
    ),
    start: Effect.fn("DutyService.start")(function* ({ duty, card, engine, lessons, error }) {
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
          text: dutyPrompt({
            agentId: duty.agentId,
            stage: duty.stage,
            slug: card.slug,
            lessons,
            ...(error === undefined ? {} : { error }),
          }),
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
    reply,
    // A plan or local run costs nothing per token. A paid run with no price counts as the spawn
    // gate's flat guess, so an unpriced run never slips under the cap.
    cost: Effect.fn("DutyService.cost")(
      function* (run: ActiveRun) {
        const providers = yield* registry.getProviders;
        const nowMs = yield* Clock.currentTimeMillis;
        if (!enginePaid(providers, run.engine, nowMs)) return 0;
        const priced = yield* subagentRuns.threadCost(
          run.threadId,
          run.engine.slice(run.engine.indexOf("/") + 1),
          usageService.rateFor,
        );
        return priced ?? SubagentRuns.UNPRICED_RUN_USD;
      },
      Effect.orElseSucceed(() => SubagentRuns.UNPRICED_RUN_USD),
    ),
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

  // Only the installed Windows app owns the alarm task; a dev server would point it at a dev state folder.
  const ownsAlarm =
    NodeProcess.platform === "win32" && config.mode === "desktop" && config.devUrl === undefined;
  const alarmLock = yield* Semaphore.make(1);
  let alarmOn = false;
  // The state is read inside the lock, so after quick changes the last one wins.
  const syncAlarm = alarmLock.withPermits(1)(
    Effect.gen(function* () {
      const state = readDutyState(stateFile);
      const wanted =
        !state.pausedAll && state.duties.some((duty) => duty.onDuty) && (yield* ports.enabled).ok;
      if (wanted === alarmOn) return;
      yield* syncHeartbeatTask(runner, heartbeatFile, wanted);
      alarmOn = wanted;
    }),
  );
  const scope = yield* Effect.scope;
  // In the background: PowerShell needs a second or more, and the editor must not wait for it.
  const alarmSoon = ownsAlarm ? syncAlarm.pipe(Effect.forkIn(scope), Effect.asVoid) : Effect.void;
  if (ownsAlarm) yield* forkParked(syncAlarm);
  // Board events: a finished checkpoint means a run moved, so settle it now, not in a minute.
  yield* forkParked(
    Stream.runForEach(orchestrator.streamDomainEvents, (event) =>
      event.type === "checkpoint.captured" ? run : Effect.void,
    ),
  );

  const status = Effect.gen(function* () {
    const state = readDutyState(stateFile);
    const gate = yield* ports.enabled;
    // Blocked cards an on-duty agent owns or filed: the other blocked cards are not the runner's.
    const agents = new Set(state.duties.filter((duty) => duty.onDuty).map((duty) => duty.agentId));
    const blocked =
      agents.size === 0
        ? 0
        : trayBadge(
            (yield* cards)
              .filter(
                (card) =>
                  (card.assignee !== null && agents.has(card.assignee)) ||
                  agents.has(state.created[card.slug]?.by ?? ""),
              )
              .map((card) => ({ status: card.status === "blocked" ? "blocked" : "open" }) as const),
          ).blocked;
    return {
      enabled: gate.ok,
      reason: gate.ok ? null : gate.reason,
      paused: state.pausedAll,
      blocked,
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
      duties: state.duties,
      lessons: Object.entries(readNotes(notesFile)).map(([agentId, lines]) => ({ agentId, lines })),
      brakes: state.brakes,
      parallelCap: state.userCap ?? null,
    };
  });

  const configure = (input: DutiesConfigureInput) => {
    const problem = brakeProblem(input.brakes);
    if (problem !== null) return Effect.die(new Error(problem));
    // The runner reads the file each wake, so the wake semaphore also guards this write.
    return wake
      .withPermits(1)(
        Effect.sync(() =>
          writeDutyState(stateFile, applyConfigure(readDutyState(stateFile), input)),
        ),
      )
      .pipe(Effect.andThen(alarmSoon), Effect.andThen(status));
  };

  // Same wake semaphore as configure: a running tick finishes first, then no later tick starts a run.
  const setPaused = (paused: boolean) =>
    wake
      .withPermits(1)(
        Effect.sync(() =>
          writeDutyState(stateFile, { ...readDutyState(stateFile), pausedAll: paused }),
        ),
      )
      .pipe(Effect.andThen(alarmSoon), Effect.andThen(status));

  // No wake permit: the write is synchronous, so it cannot interleave with a tick's write.
  const removeOne = ({ agentId, lesson }: DutiesRemoveLessonInput) =>
    Effect.sync(() => removeLesson(notesFile, agentId, lesson)).pipe(Effect.andThen(status));

  const dryRunOf = Effect.fn("DutyService.dryRun")(
    function* ({ duty }: DutiesDryRunInput) {
      const { snapshot } = yield* board;
      const nowMs = yield* Clock.currentTimeMillis;
      // Median cost of one run on the Duty's model; plans and local models report none, so they cost 0.
      const model = duty.engine.slice(duty.engine.indexOf("/") + 1);
      const measured = yield* subagentRuns
        .measuredCosts(
          DateTime.formatIso(DateTime.makeUnsafe(nowMs - 30 * 86_400_000)),
          usageService.rateFor,
        )
        .pipe(Effect.orElseSucceed(() => []));
      const cost = measured.find((item) => item.model === model)?.medianCostUsdPerRun ?? 0;
      const finished = snapshot.tasks
        .filter((task) => task.status === "done")
        .toSorted((a, b) => (a.completedAt ?? a.updatedAt) - (b.completedAt ?? b.updatedAt))
        .map((task) => ({
          slug: task.id,
          // Cards keep no Stage history, so each counts as if it waited in the Duty's Stage.
          stage: duty.stage,
          assignee: task.assignee ?? null,
          status: "done" as const,
          forceReview: task.labels.includes("force-review"),
          attempts: 0,
          passedGates: (task.gates ?? []).every((gate) => gate.done),
          cost,
        }));
      return dryRun(duty, finished);
    },
    Effect.orElseSucceed(() => ({ sampled: 0, wouldTake: 0, passRate: null, estimatedCost: 0 })),
  );

  return DutyService.of({
    status,
    configure,
    setPaused,
    removeLesson: removeOne,
    dryRun: dryRunOf,
  });
});

export const layer = Layer.effect(DutyService, make);
