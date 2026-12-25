import { FeedEventError } from "@t3tools/contracts";
import type {
  FeedEventDraft,
  OrchestrationV2ConversationMessage,
  OrchestrationV2Run,
  OrchestrationV2Subagent,
  Project,
  TaskBoardTask,
  ThreadId,
} from "@t3tools/contracts";
import * as Cause from "effect/Cause";
import * as Clock from "effect/Clock";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Schedule from "effect/Schedule";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";

import * as Orchestrator from "../orchestration-v2/Orchestrator.ts";
import * as ProjectionStore from "../orchestration-v2/ProjectionStore.ts";
import { isTerminalRunStatus } from "../orchestration-v2/ThreadManagementService.ts";
import * as ProjectService from "../project/ProjectService.ts";
import { forkParked } from "../serverActivation.ts";
import { appendDraft } from "../events/eventsRpc.ts";
import * as ProcessRunner from "../processRunner.ts";
import { PROOF_CLOSE_MARK, gitRunLanded, proofComplete } from "./proofClose.ts";
import { stoppingPointFromReply, stoppingPointSetSince } from "./stoppingPointFill.ts";
import { TaskBoardService } from "./TaskBoardService.ts";
import {
  gitRunCommits,
  gitRunSummary,
  replyHeadOf,
  taskMoveDraft,
  workedDraft,
} from "./TaskLedger.ts";

const ACTOR = "Leonidas";
const MIN_REQUEST_LENGTH = 12;
const TITLE_LENGTH = 80;
// Fallback when the workspace has no AIOS limits file; the AIOS key is task_idle_days.
const IDLE_DAYS_DEFAULT = 7;
const DAY_MS = 24 * 60 * 60 * 1000;
const SWEEP_EVERY = "5 minutes";
const IDLE_MARKER = "[idle]";
// Older unmarked runs predate the log (a claim made by hand), so replaying them would flood the ledger.
const REPLAY_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;

/** A request is real work when a person typed it; relays, schedules and one-word replies are not. */
export function isLoggableRequest(message: OrchestrationV2ConversationMessage): boolean {
  return (
    message.role === "user" &&
    !message.streaming &&
    message.delegatedCompletion === undefined &&
    message.notification === undefined &&
    message.senderThreadId === undefined &&
    message.scheduledTaskId === undefined &&
    message.text.trim().length >= MIN_REQUEST_LENGTH
  );
}

/** The first line of the request, trimmed to a card title. */
export function titleFromRequest(text: string): string {
  const line = text.trim().split(/\r?\n/, 1)[0]!.replace(/\s+/g, " ");
  if (line.length <= TITLE_LENGTH) return line;
  const cut = line.slice(0, TITLE_LENGTH - 1);
  return `${cut.slice(0, cut.lastIndexOf(" ") > 40 ? cut.lastIndexOf(" ") : cut.length)}…`;
}

/**
 * The task id an explicit "Send to agent" prompt names (`buildTaskPrompt` in the web client).
 * It lets the server link the thread to that card even when the client never recorded the link.
 */
export function explicitTaskId(text: string): string | undefined {
  return /^You are picking up task (\S+?):\s/.exec(text)?.[1];
}

/** Notes carry the message or run id so a replayed event is recognized from the card itself. */
const messageMarker = (id: string) => `[message ${id}]`;
const runMarker = (id: string) => `[run ${id}]`;

/** A card lists every chat that worked on it; older records name only the newest one. */
const isLinked = (task: TaskBoardTask, threadId: string): boolean =>
  task.threadIds?.includes(threadId) === true || task.claimedAgent?.threadId === threadId;

/** The run fields the ledger reads; a bare id and status still log the outcome note. */
export type AutoLogRun = Pick<OrchestrationV2Run, "id" | "status"> &
  Partial<Pick<OrchestrationV2Run, "modelSelection" | "startedAt" | "completedAt">>;

export type AutoLogEvent =
  | { readonly type: "message.updated"; readonly payload: OrchestrationV2ConversationMessage }
  | {
      readonly type: "run.updated";
      readonly threadId: ThreadId;
      readonly payload: AutoLogRun;
    }
  | { readonly type: "subagent.updated"; readonly payload: OrchestrationV2Subagent };

/**
 * Keeps the cards a chat already works on current: later messages and each run outcome go to the
 * card's activity log. It never files a card for a chat; a person or an agent does that on purpose.
 *
 * The thread-to-card link is the card's own `thread_id`, never process memory, so a restart,
 * a replayed event or a client that failed to claim the card all resolve to the same card.
 */
export const makeAutoLog = (deps: {
  readonly taskBoard: TaskBoardService["Service"];
  readonly allProjects: Effect.Effect<ReadonlyArray<Project>, ProjectService.ProjectOperationError>;
  /** Writes the ledger entry for one linked card. A failure leaves the card unmarked, so a replay retries. */
  readonly worked?: (input: {
    readonly task: TaskBoardTask;
    readonly threadId: ThreadId;
    readonly run: AutoLogRun;
  }) => Effect.Effect<void, FeedEventError>;
  /** Writes a notice to the event feed. A failure is logged, never retried. */
  readonly notify?: (draft: FeedEventDraft) => Effect.Effect<void>;
  /** The text of the run's last assistant reply. It feeds the stopping point the agent did not write. */
  readonly lastReplyOf?: (input: {
    readonly threadId: ThreadId;
    readonly run: AutoLogRun;
  }) => Effect.Effect<string | null | undefined>;
  /**
   * Short SHA and subject of the commits made during a run, newest first. `shared` means the folder
   * is the project root, where other sessions also commit. Absent or failing adds nothing.
   */
  readonly commitsOf?: (input: {
    readonly threadId: ThreadId;
    readonly run: AutoLogRun;
  }) => Effect.Effect<
    { readonly commits: ReadonlyArray<string>; readonly shared: boolean } | undefined
  >;
  /**
   * True when every commit the run made is on main (a run with no commits counts). Absent or
   * failing means no proof, so the card goes to review.
   */
  readonly landedOf?: (input: {
    readonly threadId: ThreadId;
    readonly run: AutoLogRun;
  }) => Effect.Effect<boolean>;
  /** True while a helper of this chat still works on its cards, so a finished turn moves none. */
  readonly helpersWorking?: (threadId: ThreadId) => Effect.Effect<boolean>;
}) => {
  const { taskBoard } = deps;

  const tasks = (projects: ReadonlyArray<Project>) =>
    taskBoard.workspace(projects).pipe(Effect.map((snapshot) => snapshot.tasks));

  const hasMarker = (task: TaskBoardTask, marker: string) =>
    task.history.some((entry) => entry.note?.includes(marker));

  const logRequest = (message: OrchestrationV2ConversationMessage) =>
    Effect.gen(function* () {
      const projects = yield* deps.allProjects;
      const all = yield* tasks(projects);
      const marker = messageMarker(message.id);
      const named = explicitTaskId(message.text);
      const linked = all.find((task) => isLinked(task, message.threadId));
      const target =
        linked ?? (named === undefined ? undefined : all.find((task) => task.id === named));

      if (target !== undefined) {
        if (hasMarker(target, marker)) return;
        const starting = named === target.id;
        // An explicit card takes every new chat that starts on it. The card records each chat.
        const adopt = starting && !isLinked(target, message.threadId);
        yield* taskBoard.cardUpdate(
          {
            taskId: target.id,
            actor: ACTOR,
            ...(adopt
              ? {
                  agent: { threadId: message.threadId },
                  ...(target.status === "todo" ? { status: "in_progress" as const } : {}),
                }
              : {}),
            note: starting
              ? `Agent started on this task. ${marker}`
              : `Follow-up: ${titleFromRequest(message.text)} ${marker}`,
          },
          projects,
        );
        return;
      }

      // No card: a chat is not a task. A card is for work another thread or agent picks up, or
      // for facts that must not get lost, so a person or an agent files it on purpose.
    });

  // Every card sharing the thread (a batch sends several to one agent) gets the outcome. A run
  // that finished while a card is still in progress means the agent did not close it itself, so
  // the card moves to review: an honest "ready to check" rather than a guess that it is done.
  // Failed and cancelled runs stay visible as such; the agent or a person moves a card to done.
  // `ledgerAfter` (replay only) names, per card, the time its last edit happened. A run that ended
  // before that was already known when the card was linked, so it gets its marker but no entry.
  const logOutcome = (
    threadId: ThreadId,
    run: AutoLogRun,
    ledgerAfter?: ReadonlyMap<string, number>,
  ) =>
    Effect.gen(function* () {
      const projects = yield* deps.allProjects;
      const marker = runMarker(run.id);
      const all = yield* tasks(projects);
      const linked = all.filter((item) => isLinked(item, threadId) && !hasMarker(item, marker));
      // One git call per run, shared by every linked card; a failure only drops the list.
      const found =
        linked.length === 0 || !deps.commitsOf
          ? undefined
          : yield* deps
              .commitsOf({ threadId, run })
              .pipe(Effect.catchCause(() => Effect.succeed(undefined)));
      // A shared folder also holds other sessions' commits, so the label must not claim them.
      const listed =
        found === undefined || found.commits.length === 0
          ? ""
          : ` ${found.shared ? "Commits in this folder during the run" : "Commits"}: ${found.commits.join("; ")}`;
      // A real open card whose agent wrote no stopping point in this run gets one from the reply.
      const runStart = run.startedAt ? DateTime.toEpochMillis(run.startedAt) : null;
      const needsPoint = (task: TaskBoardTask) =>
        runStart !== null &&
        task.kind !== "agent_run" &&
        task.status !== "done" &&
        !stoppingPointSetSince(task, runStart);
      const reply =
        deps.lastReplyOf && linked.some(needsPoint)
          ? yield* deps
              .lastReplyOf({ threadId, run })
              .pipe(Effect.catchCause(() => Effect.succeed(undefined)))
          : undefined;
      const point = stoppingPointFromReply(reply, run.status);
      // A parent with open child cards is not ready to check, whatever the run did.
      const hasOpenChild = (task: TaskBoardTask) =>
        all.some(
          (child) =>
            child.parent === task.id && child.status !== "done" && child.status !== "retired",
        );
      const waiting =
        linked.length > 0 && deps.helpersWorking ? yield* deps.helpersWorking(threadId) : false;
      // Proof closes a finished card with no human look. Gates and the agent's verified flag are
      // checked first, so Git runs only when a card could close.
      const finishes = (task: TaskBoardTask) =>
        !waiting &&
        run.status === "completed" &&
        task.status === "in_progress" &&
        !hasOpenChild(task);
      const landed =
        deps.landedOf && linked.some((task) => finishes(task) && proofComplete(task, true))
          ? yield* deps
              .landedOf({ threadId, run })
              .pipe(Effect.catchCause(() => Effect.succeed(false)))
          : false;
      for (const task of linked) {
        const after = ledgerAfter?.get(task.id);
        const endedBeforeLink =
          after !== undefined &&
          run.completedAt !== null &&
          run.completedAt !== undefined &&
          DateTime.toEpochMillis(run.completedAt) < after;
        if (deps.worked && !endedBeforeLink) yield* deps.worked({ task, threadId, run });
        const finishing = finishes(task);
        const closing = finishing && proofComplete(task, landed);
        const updated = yield* taskBoard.cardUpdate(
          {
            taskId: task.id,
            actor: ACTOR,
            ...(finishing ? { status: closing ? ("done" as const) : ("review" as const) } : {}),
            ...(point !== null && needsPoint(task) ? { stoppingPoint: point } : {}),
            note: closing
              ? `${PROOF_CLOSE_MARK} Every gate is ticked, verified is set and the code is on main.${listed} ${marker}`
              : finishing
                ? `Run completed. Moved to review because the agent did not mark it done.${listed} ${marker}`
                : `Run ${run.status}.${listed} ${marker}`,
          },
          projects,
        );
        // A card made from the request itself ends with every chat, so it would only repeat the
        // chat-finished notice. A real card in review needs the person.
        const draft =
          finishing && !closing && task.kind !== "agent_run" && deps.notify
            ? taskMoveDraft({
                task: updated,
                from: task.status,
                to: updated.status,
                agent: ACTOR,
                threadId,
                note: "The run ended before the agent marked the card done.",
                at: updated.updatedAt,
              })
            : null;
        if (draft !== null && deps.notify) yield* deps.notify(draft);
      }
    });

  // A helper working on a card claims it for the Project chat, and a passed check ticks the one
  // item it proves. Nothing here closes a card: that still needs proof for every item.
  const logHelper = Effect.fn("TaskAutoLog.logHelper")(function* (helper: OrchestrationV2Subagent) {
    const card = helper.card;
    if (card === undefined) return;
    const passed =
      helper.status === "completed" && helper.checkPassed === true && card.gate !== undefined;
    if (helper.status !== "running" && !passed) return;
    const projects = yield* deps.allProjects;
    const task = (yield* tasks(projects)).find((candidate) => candidate.id === card.id);
    const marker = `[${passed ? "check" : "helper"} ${helper.id}]`;
    if (task === undefined || hasMarker(task, marker)) return;
    yield* taskBoard.cardUpdate(
      {
        taskId: task.id,
        actor: ACTOR,
        ...(task.status === "todo" ? { status: "in_progress" as const } : {}),
        ...(isLinked(task, helper.threadId) || task.claimedAgent?.threadId !== undefined
          ? {}
          : { agent: { threadId: helper.threadId } }),
        ...(passed ? { check: [{ item: card.gate!, done: true }] } : {}),
        note: passed
          ? `The helper's check passed. ${marker}`
          : `A helper started on this task. ${marker}`,
      },
      projects,
    );
  });

  const skip = (what: string) => (cause: Cause.Cause<unknown>) =>
    Effect.logWarning(`task auto-log skipped: ${what}`, { cause: Cause.pretty(cause) });

  const handle = (event: AutoLogEvent) => {
    if (event.type === "message.updated" && isLoggableRequest(event.payload)) {
      return logRequest(event.payload).pipe(Effect.catchCause(skip("request")));
    }
    if (event.type === "subagent.updated") {
      return logHelper(event.payload).pipe(Effect.catchCause(skip("helper")));
    }
    if (event.type === "run.updated" && isTerminalRunStatus(event.payload.status)) {
      return logOutcome(event.threadId, event.payload).pipe(Effect.catchCause(skip("outcome")));
    }
    return Effect.void;
  };

  // A card a chat worked on, with no run for task_idle_days, is not being worked: park it as Dormant.
  // A card with no linked chat is a person's; the AIOS archive script owns it. The status change is the dedupe.
  const sweep = (now: number, isLive: (threadId: string) => boolean) =>
    Effect.gen(function* () {
      const projects = yield* deps.allProjects;
      const idleDays = yield* taskBoard.aiosLimits(projects).pipe(
        Effect.map((limits) => limits.find((limit) => limit.id === "task_idle_days")?.value),
        Effect.catchCause(() => Effect.succeed(undefined)),
      );
      const idleMs = (idleDays ?? IDLE_DAYS_DEFAULT) * DAY_MS;
      const idle = (yield* tasks(projects)).filter(
        (task) =>
          task.status === "in_progress" &&
          (task.threadIds?.length || task.claimedAgent?.threadId) &&
          now - task.updatedAt >= idleMs &&
          !(task.threadIds ?? []).some(isLive) &&
          !(task.claimedAgent?.threadId !== undefined && isLive(task.claimedAgent.threadId)),
      );
      for (const task of idle) {
        const last = task.claimedAgent?.threadId ?? task.threadIds?.at(-1);
        yield* taskBoard
          .cardUpdate(
            {
              taskId: task.id,
              actor: ACTOR,
              status: "parked",
              note: `No chat has run on this for ${idleDays ?? IDLE_DAYS_DEFAULT} days. Moved to Dormant.${last ? ` Last chat: ${last}.` : ""} ${IDLE_MARKER}`,
            },
            projects,
          )
          .pipe(Effect.catchCause(skip("sweep")));
      }
    }).pipe(Effect.catchCause(skip("sweep")));

  // Runs that ended while the server was off never reached the stream. Each goes through the same
  // outcome path, so the [run <id>] marker keeps a repeat from logging twice.
  const replay = (
    finishedRuns: (threadId: string) => Effect.Effect<ReadonlyArray<AutoLogRun>>,
    now: number,
  ) =>
    Effect.gen(function* () {
      const projects = yield* deps.allProjects;
      const all = yield* tasks(projects);
      const open = all.filter((task) => task.status !== "done");
      const ledgerAfter = new Map(open.map((task) => [task.id, task.updatedAt]));
      const threads = new Set(
        open.flatMap((task) => [
          ...(task.threadIds ?? []),
          ...(task.claimedAgent?.threadId ? [task.claimedAgent.threadId] : []),
        ]),
      );
      for (const id of threads) {
        const threadId = id as ThreadId;
        const linked = all.filter((task) => isLinked(task, threadId));
        for (const run of yield* finishedRuns(id)) {
          const recent =
            run.completedAt === null ||
            run.completedAt === undefined ||
            now - DateTime.toEpochMillis(run.completedAt) <= REPLAY_WINDOW_MS;
          // logOutcome reads the whole board, so a run that every card already records skips it.
          const unrecorded = linked.some((task) => !hasMarker(task, runMarker(run.id)));
          if (recent && isTerminalRunStatus(run.status) && unrecorded) {
            yield* logOutcome(threadId, run, ledgerAfter).pipe(Effect.catchCause(skip("replay")));
          }
        }
      }
    }).pipe(Effect.catchCause(skip("replay")));

  return { handle, sweep, replay };
};

/**
 * A Project chat hands its card's work to helpers and ends its turn while they run. True until
 * every helper has finished and its report has started on its way back.
 */
export const helpersStillWorking =
  (projections: ProjectionStore.ProjectionStoreV2["Service"]) => (threadId: ThreadId) =>
    Effect.gen(function* () {
      if ((yield* projections.getThread(threadId)).projectChat !== true) return false;
      const { subagents } = yield* projections.getThreadRecords(threadId, ["subagents"]);
      return subagents.some(
        (task) =>
          task.origin === "app_owned" &&
          (!["completed", "failed", "cancelled", "interrupted"].includes(task.status) ||
            task.completionDelivery?.state === "pending"),
      );
    }).pipe(Effect.catchCause(() => Effect.succeed(false)));

export const make = Effect.gen(function* () {
  const orchestrator = yield* Orchestrator.OrchestratorV2;
  const projections = yield* ProjectionStore.ProjectionStoreV2;
  const projectService = yield* ProjectService.ProjectService;
  const taskBoard = yield* TaskBoardService;
  const runner = yield* ProcessRunner.ProcessRunner;
  const iso = (value: DateTime.Utc | null | undefined) =>
    value === null || value === undefined ? null : DateTime.formatIso(value);

  const log = makeAutoLog({
    taskBoard,
    helpersWorking: helpersStillWorking(projections),
    notify: (draft) =>
      projectService.snapshot.pipe(
        Effect.flatMap(({ projects }) => taskBoard.aiosRoot(projects)),
        Effect.flatMap((root) => appendDraft(root, draft)),
        Effect.asVoid,
        Effect.catchCause((cause) =>
          Effect.logWarning("task review notice skipped", { cause: Cause.pretty(cause) }),
        ),
      ),
    lastReplyOf: ({ threadId, run }) =>
      projections.getThreadRecords(threadId, ["messages"]).pipe(
        Effect.map(
          (records) =>
            records.messages.findLast((m) => m.role === "assistant" && m.runId === run.id)?.text,
        ),
        Effect.catchCause(() => Effect.succeed(undefined)),
      ),
    commitsOf: Effect.fn("TaskAutoLog.commitsOf")(
      function* ({ threadId, run }) {
        const shell = yield* projections.getThreadShell(threadId);
        const projects = (yield* projectService.snapshot).projects;
        const cwd =
          shell?.worktreePath ??
          projects.find((item) => item.id === shell?.projectId)?.workspaceRoot;
        const startedAt = iso(run.startedAt);
        if (cwd === undefined || startedAt === null) return undefined;
        const commits = yield* gitRunCommits(runner, cwd, startedAt, iso(run.completedAt));
        return { commits, shared: !shell?.worktreePath };
      },
      Effect.catchCause(() => Effect.succeed(undefined)),
    ),
    landedOf: Effect.fn("TaskAutoLog.landedOf")(
      function* ({ threadId, run }) {
        const shell = yield* projections.getThreadShell(threadId);
        const projects = (yield* projectService.snapshot).projects;
        const cwd =
          shell?.worktreePath ??
          projects.find((item) => item.id === shell?.projectId)?.workspaceRoot;
        const startedAt = iso(run.startedAt);
        if (cwd === undefined || startedAt === null) return false;
        return yield* gitRunLanded(runner, cwd, startedAt, iso(run.completedAt));
      },
      Effect.catchCause(() => Effect.succeed(false)),
    ),
    worked: ({ task, threadId, run }) =>
      Effect.gen(function* () {
        const shell = yield* projections.getThreadShell(threadId);
        const projects = (yield* projectService.snapshot).projects;
        const aiosRoot = yield* taskBoard.aiosRoot(projects);
        if (!shell || aiosRoot === null) return;
        const cwd =
          shell.worktreePath ?? projects.find((item) => item.id === shell.projectId)?.workspaceRoot;
        const startedAt = iso(run.startedAt);
        const git =
          cwd === undefined
            ? { files: [], commits: [] }
            : yield* gitRunSummary(runner, cwd, startedAt);
        const selection = run.modelSelection ?? shell.modelSelection;
        yield* appendDraft(
          aiosRoot,
          workedDraft({
            task,
            threadId,
            runId: run.id,
            status: run.status,
            chatTitle: shell.title,
            agent: selection.instanceId,
            model: selection.model,
            startedAt,
            endedAt: iso(run.completedAt),
            git,
            replyHead:
              shell.latestVisibleMessage?.role === "assistant"
                ? replyHeadOf(shell.latestVisibleMessage.text)
                : null,
          }),
        );
      }).pipe(
        Effect.mapError((error) =>
          Schema.is(FeedEventError)(error) ? error : new FeedEventError({ message: String(error) }),
        ),
      ),
    allProjects: projectService.snapshot.pipe(Effect.map((snapshot) => snapshot.projects)),
  });

  const liveThreads = projections
    .getShellSnapshot({ unsettledOnly: true })
    .pipe(
      Effect.map(
        (snapshot) =>
          new Set(
            snapshot.threads
              .filter((t) => t.activityRunStatus === "running" || t.activityRunStatus === "waiting")
              .map((t) => t.id as string),
          ),
      ),
    );

  const start = Effect.fn("TaskAutoLog.start")(function* () {
    // Replay once, then sweep on a timer. A failed pass is logged by the pass itself and the
    // timer keeps going.
    yield* forkParked(
      Clock.currentTimeMillis
        .pipe(
          Effect.flatMap((now) =>
            log.replay(
              (id) =>
                projections.getThreadRecords(id as ThreadId, ["runs"]).pipe(
                  Effect.map((records) => records.runs),
                  Effect.catchCause(() => Effect.succeed([])),
                ),
              now,
            ),
          ),
        )
        .pipe(
          Effect.andThen(
            liveThreads.pipe(
              Effect.zip(Clock.currentTimeMillis),
              Effect.flatMap(([live, now]) => log.sweep(now, (id) => live.has(id))),
              Effect.catchCause(() => Effect.void),
              Effect.repeat(Schedule.spaced(SWEEP_EVERY)),
            ),
          ),
        ),
    );
    yield* forkParked(
      Stream.runForEach(orchestrator.streamDomainEvents, (event) =>
        event.type === "message.updated"
          ? log.handle({ type: event.type, payload: event.payload })
          : event.type === "run.updated"
            ? log.handle({ type: event.type, threadId: event.threadId, payload: event.payload })
            : event.type === "subagent.updated"
              ? log.handle({ type: event.type, payload: event.payload })
              : Effect.void,
      ),
    );
  });

  return { start };
});
