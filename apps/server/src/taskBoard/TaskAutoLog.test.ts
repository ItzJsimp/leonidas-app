// @effect-diagnostics nodeBuiltinImport:off - temp AIOS folders are plain Node fixtures.
import { FeedEventError } from "@t3tools/contracts";
import { TaskBoardProofReopenInput } from "@t3tools/contracts";
import type {
  OrchestrationV2ConversationMessage,
  Project,
  TaskBoardTask,
} from "@t3tools/contracts";
import { readStoppingPoint } from "@t3tools/shared/stoppingPoint";
import { ThreadId } from "@t3tools/contracts";
import { describe, expect, it } from "@effect/vitest";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";

import * as ProjectionStore from "../orchestration-v2/ProjectionStore.ts";
import * as ProcessRunner from "../processRunner.ts";
import { appendDraft } from "../events/eventsRpc.ts";
import { PROOF_CLOSE_MARK, proofComplete } from "./proofClose.ts";
import { readDailyReview, reopenProofClose } from "./dailyReview.ts";
import * as TaskBoardServiceModule from "./TaskBoardService.ts";
import {
  explicitTaskId,
  helpersStillWorking,
  isLoggableRequest,
  makeAutoLog,
  titleFromRequest,
  type AutoLogEvent,
  type AutoLogRun,
} from "./TaskAutoLog.ts";

const message = (patch: Record<string, unknown>) =>
  ({
    role: "user",
    streaming: false,
    text: "Fix the login redirect bug",
    ...patch,
  }) as unknown as OrchestrationV2ConversationMessage;

describe("isLoggableRequest", () => {
  it("logs a typed user request", () => {
    expect(isLoggableRequest(message({}))).toBe(true);
  });

  it("skips replies, relays, schedules and still-streaming text", () => {
    expect(isLoggableRequest(message({ text: "ok thanks" }))).toBe(false);
    expect(isLoggableRequest(message({ role: "assistant" }))).toBe(false);
    expect(isLoggableRequest(message({ streaming: true }))).toBe(false);
    expect(isLoggableRequest(message({ senderThreadId: "t1" }))).toBe(false);
    expect(isLoggableRequest(message({ scheduledTaskId: "s1" }))).toBe(false);
    expect(isLoggableRequest(message({ delegatedCompletion: {} }))).toBe(false);
  });
});

describe("titleFromRequest", () => {
  it("uses the first line", () => {
    expect(titleFromRequest("Add dark mode\nand also fix the sidebar")).toBe("Add dark mode");
  });

  it("shortens a long line at a word boundary", () => {
    const title = titleFromRequest(`${"word ".repeat(40)}end`);
    expect(title.length).toBeLessThanOrEqual(80);
    expect(title.endsWith("…")).toBe(true);
  });
});

describe("explicitTaskId", () => {
  it("reads the card id out of a Send to agent prompt", () => {
    expect(explicitTaskId("You are picking up task task-abc-123: Do it.\nPriority: high.")).toBe(
      "task-abc-123",
    );
    expect(explicitTaskId("Please fix the login redirect bug")).toBeUndefined();
  });
});

// Integration: the real card store in a throwaway AIOS, driven through the same handler the
// orchestrator stream feeds. "Restart" is a second handler over the same files.
const boardProject = {
  id: "project-board",
  title: "Leonidas",
  workspaceRoot: "D:/leonidas-code",
} as Project;

const withBoard = <A, E, R>(
  use: (input: {
    readonly root: string;
    readonly project: Project;
    readonly board: TaskBoardServiceModule.TaskBoardService["Service"];
    readonly newLog: (
      worked?: Parameters<typeof makeAutoLog>[0]["worked"],
      notify?: Parameters<typeof makeAutoLog>[0]["notify"],
      commitsOf?: Parameters<typeof makeAutoLog>[0]["commitsOf"],
      helpersWorking?: Parameters<typeof makeAutoLog>[0]["helpersWorking"],
    ) => ReturnType<typeof makeAutoLog>;
  }) => Effect.Effect<A, E, R>,
) =>
  Effect.acquireUseRelease(
    Effect.sync(() => {
      const root = NodeFS.realpathSync(
        NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "aios-autolog-")),
      );
      NodeFS.mkdirSync(NodePath.join(root, "tasks"), { recursive: true });
      NodeFS.mkdirSync(NodePath.join(root, "projects", "leonidas-code"), { recursive: true });
      const previous = process.env.LEONIDAS_AIOS_ROOT;
      process.env.LEONIDAS_AIOS_ROOT = root;
      return { root, previous };
    }),
    ({ root }) =>
      Effect.gen(function* () {
        const board = yield* TaskBoardServiceModule.TaskBoardService;
        const project = {
          ...boardProject,
          workspaceRoot: NodePath.join(root, "projects", "leonidas-code"),
        } as Project;
        return yield* use({
          root,
          project,
          board,
          newLog: (worked, notify, commitsOf, helpersWorking) =>
            makeAutoLog({
              taskBoard: board,
              allProjects: Effect.succeed([project]),
              ...(worked ? { worked } : {}),
              ...(notify ? { notify } : {}),
              ...(commitsOf ? { commitsOf } : {}),
              ...(helpersWorking ? { helpersWorking } : {}),
            }),
        });
      }).pipe(
        Effect.provide(
          TaskBoardServiceModule.layer.pipe(
            Layer.provide(
              Layer.succeed(
                ProcessRunner.ProcessRunner,
                ProcessRunner.ProcessRunner.of({ run: () => Effect.die("no GitHub in this test") }),
              ),
            ),
          ),
        ),
      ),
    ({ root, previous }) =>
      Effect.sync(() => {
        if (previous === undefined) delete process.env.LEONIDAS_AIOS_ROOT;
        else process.env.LEONIDAS_AIOS_ROOT = previous;
        NodeFS.rmSync(root, { recursive: true, force: true });
      }),
  );

const request = (id: string, threadId: string, text = "Fix the login redirect bug") =>
  ({
    type: "message.updated",
    payload: message({ id, threadId, text }),
  }) as unknown as AutoLogEvent;

const runEvent = (threadId: string, id: string, status: string) =>
  ({ type: "run.updated", threadId, payload: { id, status } }) as unknown as AutoLogEvent;

const notes = (task: TaskBoardTask) => task.history.map((entry) => entry.note ?? "");

const sendPrompt = (card: TaskBoardTask) =>
  `You are picking up task ${card.id}: ${card.title}.\nPriority: high.`;

const newCard = (board: TaskBoardServiceModule.TaskBoardService["Service"], project: Project) =>
  board.cardCreate({ title: "Persist task identity", actor: "Mob", projectSlug: "leonidas-code" }, [
    project,
  ]);

/** A real card a chat already works on, as one that an agent or a person claimed. */
const linkedCard = (
  board: TaskBoardServiceModule.TaskBoardService["Service"],
  project: Project,
  threadId: string,
) =>
  Effect.gen(function* () {
    const card = yield* newCard(board, project);
    return yield* board.cardUpdate(
      { taskId: card.id, actor: "Mob", agent: { threadId }, status: "in_progress" },
      [project],
    );
  });

describe("TaskAutoLog persistence", () => {
  it.effect("files no card for a typed request", () =>
    withBoard(({ board, project, newLog }) =>
      Effect.gen(function* () {
        const log = newLog();
        yield* log.handle(request("m1", "thread-1"));
        yield* log.handle(request("m2", "thread-1", "Also update the sidebar copy"));
        yield* log.handle(runEvent("thread-1", "run-1", "completed"));
        expect((yield* board.workspace([project])).tasks).toHaveLength(0);
      }),
    ),
  );

  it.effect("ignores a replayed request for an explicit card", () =>
    withBoard(({ board, project, newLog }) =>
      Effect.gen(function* () {
        const card = yield* newCard(board, project);
        const log = newLog();
        yield* log.handle(request("m1", "thread-1", sendPrompt(card)));
        yield* log.handle(request("m1", "thread-1", sendPrompt(card)));
        const { tasks } = yield* board.workspace([project]);
        expect(tasks).toHaveLength(1);
        expect(tasks[0]!.claimedAgent?.threadId).toBe("thread-1");
        expect(tasks[0]!.status).toBe("in_progress");
        expect(notes(tasks[0]!).filter((note) => note.includes("[message m1]"))).toHaveLength(1);
      }),
    ),
  );

  it.effect("keeps appending to the same card after a restart", () =>
    withBoard(({ board, project, newLog }) =>
      Effect.gen(function* () {
        yield* linkedCard(board, project, "thread-1");
        const restarted = newLog();
        const followUp = request("m2", "thread-1", "Also update the sidebar copy");
        yield* restarted.handle(followUp);
        yield* restarted.handle(followUp);
        yield* restarted.handle(runEvent("thread-1", "run-1", "completed"));
        const { tasks } = yield* board.workspace([project]);
        expect(tasks).toHaveLength(1);
        const history = notes(tasks[0]!);
        expect(history.filter((note) => note.includes("Follow-up"))).toHaveLength(1);
        expect(history.filter((note) => note.includes("[run run-1]"))).toHaveLength(1);
      }),
    ),
  );

  it.effect("reuses an explicitly sent card when the client never recorded the link", () =>
    withBoard(({ board, project, newLog }) =>
      Effect.gen(function* () {
        const card = yield* newCard(board, project);
        yield* newLog().handle(request("m1", "thread-9", sendPrompt(card)));
        const { tasks } = yield* board.workspace([project]);
        expect(tasks).toHaveLength(1);
        expect(tasks[0]!.id).toBe(card.id);
        expect(tasks[0]!.claimedAgent?.threadId).toBe("thread-9");
        expect(tasks[0]!.status).toBe("in_progress");
      }),
    ),
  );

  it.effect("links a second chat to the same card and logs its run", () =>
    withBoard(({ board, project, newLog }) =>
      Effect.gen(function* () {
        const card = yield* newCard(board, project);
        const log = newLog();
        yield* log.handle(request("m1", "thread-a", sendPrompt(card)));
        yield* log.handle(request("m2", "thread-b", sendPrompt(card)));
        yield* log.handle(runEvent("thread-b", "run-b", "failed"));
        yield* log.handle(runEvent("thread-a", "run-a", "completed"));
        const { tasks } = yield* board.workspace([project]);
        expect(tasks).toHaveLength(1);
        expect(tasks[0]!.threadIds).toEqual(["thread-a", "thread-b"]);
        expect(notes(tasks[0]!).some((note) => note.includes("[run run-b]"))).toBe(true);
        expect(notes(tasks[0]!).some((note) => note.includes("[run run-a]"))).toBe(true);
      }),
    ),
  );

  it.effect("does not link the same chat twice", () =>
    withBoard(({ board, project, newLog }) =>
      Effect.gen(function* () {
        const card = yield* newCard(board, project);
        const log = newLog();
        yield* log.handle(request("m1", "thread-a", sendPrompt(card)));
        yield* log.handle(request("m2", "thread-a", sendPrompt(card)));
        const { tasks } = yield* board.workspace([project]);
        expect(tasks[0]!.threadIds).toEqual(["thread-a"]);
      }),
    ),
  );

  it.effect("moves a still-in-progress card to review when its run completes", () =>
    withBoard(({ board, project, newLog }) =>
      Effect.gen(function* () {
        const log = newLog();
        yield* linkedCard(board, project, "thread-1");
        yield* log.handle(runEvent("thread-1", "run-1", "completed"));
        yield* log.handle(runEvent("thread-1", "run-1", "completed"));
        const [task] = (yield* board.workspace([project])).tasks;
        expect(task!.status).toBe("review");
        expect(notes(task!).filter((note) => note.includes("[run run-1]"))).toHaveLength(1);
      }),
    ),
  );

  it.effect("keeps a Project chat's card in progress until its helper finishes", () =>
    withBoard(({ board, project, newLog }) =>
      Effect.gen(function* () {
        const projections = yield* ProjectionStore.ProjectionStoreV2;
        const threadId = ThreadId.make("thread-1");
        const at = yield* DateTime.now;
        const helper = (status: string) =>
          projections.apply({
            id: `event:helper:${status}`,
            type: "subagent.updated",
            threadId,
            occurredAt: at,
            payload: { id: "node:helper", origin: "app_owned", status, threadId },
          } as never);
        yield* projections.apply({
          id: "event:thread",
          type: "thread.created",
          threadId,
          occurredAt: at,
          payload: { id: threadId, projectChat: true, lineage: {}, deletedAt: null },
        } as never);
        yield* helper("running");
        const log = newLog(undefined, undefined, undefined, helpersStillWorking(projections));
        yield* linkedCard(board, project, "thread-1");
        yield* log.handle(runEvent("thread-1", "run-1", "completed"));
        expect((yield* board.workspace([project])).tasks[0]!.status).toBe("in_progress");
        yield* helper("completed");
        yield* log.handle(runEvent("thread-1", "run-2", "completed"));
        expect((yield* board.workspace([project])).tasks[0]!.status).toBe("review");
      }),
    ).pipe(Effect.provide(ProjectionStore.layerMemory)),
  );

  it.effect("claims the card a helper works on and ticks only the item its check proves", () =>
    withBoard(({ board, project, newLog }) =>
      Effect.gen(function* () {
        const card = yield* board.cardCreate(
          {
            title: "Fix the typo in the readme",
            actor: "Mob",
            projectSlug: "leonidas-code",
            gates: ["The readme reads right", "The docs build passes"],
            overrideCheck: true,
          },
          [project],
        );
        const log = newLog();
        const helper = (patch: Record<string, unknown>) =>
          log.handle({
            type: "subagent.updated",
            payload: {
              id: "node:helper",
              threadId: "thread-1",
              card: { id: card.id, gate: 1 },
              ...patch,
            },
          } as unknown as AutoLogEvent);
        const current = () =>
          board.workspace([project]).pipe(Effect.map((workspace) => workspace.tasks[0]!));
        yield* helper({ status: "running" });
        expect((yield* current()).status).toBe("in_progress");
        expect((yield* current()).claimedAgent?.threadId).toBe("thread-1");
        yield* helper({ status: "completed", checkPassed: false });
        expect((yield* current()).checklist?.done).toBe(0);
        yield* helper({ status: "completed", checkPassed: true });
        yield* helper({ status: "completed", checkPassed: true });
        const done = yield* current();
        expect(done.gates?.map((gate) => gate.done)).toEqual([true, false]);
        expect(done.status).toBe("in_progress");
      }),
    ),
  );

  it.effect("keeps a parent with an open child in progress after a note and a finished run", () =>
    withBoard(({ board, project, newLog }) =>
      Effect.gen(function* () {
        const parent = yield* linkedCard(board, project, "thread-1");
        yield* board.cardCreate(
          { title: "Child work", actor: "Mob", projectSlug: "leonidas-code", parent: parent.id },
          [project],
        );
        yield* board.cardUpdate({ taskId: parent.id, actor: "Mob", note: "Child filed." }, [
          project,
        ]);
        yield* newLog().handle(runEvent("thread-1", "run-1", "completed"));
        const tasks = (yield* board.workspace([project])).tasks;
        expect(tasks.find((task) => task.id === parent.id)!.status).toBe("in_progress");
      }),
    ),
  );

  it.effect("notifies when a run moves a real card to review, never for an old request card", () =>
    withBoard(({ board, project, newLog }) =>
      Effect.gen(function* () {
        const notices: string[] = [];
        const log = newLog(undefined, (draft) => Effect.sync(() => void notices.push(draft.type)));
        // A request card from an older version still ends quietly with its chat.
        const legacy = yield* board.cardCreate(
          { kind: "agent_run", title: "Fix the login redirect bug", actor: "Leonidas" },
          [project],
        );
        yield* board.cardUpdate(
          {
            taskId: legacy.id,
            actor: "Leonidas",
            agent: { threadId: "thread-auto" },
            status: "in_progress",
          },
          [project],
        );
        yield* log.handle(runEvent("thread-auto", "run-a", "completed"));
        expect(notices).toEqual([]);

        const card = yield* newCard(board, project);
        yield* board.cardUpdate(
          {
            taskId: card.id,
            actor: "Mob",
            agent: { threadId: "thread-real" },
            status: "in_progress",
          },
          [project],
        );
        yield* log.handle(runEvent("thread-real", "run-r", "completed"));
        expect(notices).toEqual(["task.review"]);
      }),
    ),
  );

  it.effect("writes a review event to the feed when a run ends", () =>
    withBoard(({ board, project, root, newLog }) =>
      Effect.gen(function* () {
        const log = newLog(undefined, (draft) =>
          appendDraft(root, draft).pipe(Effect.asVoid, Effect.orDie),
        );
        const card = yield* newCard(board, project);
        yield* board.cardUpdate(
          {
            taskId: card.id,
            actor: "Mob",
            agent: { threadId: "thread-feed" },
            status: "in_progress",
          },
          [project],
        );
        yield* log.handle(runEvent("thread-feed", "run-feed", "completed"));
        const files = NodeFS.readdirSync(NodePath.join(root, "events"));
        const lines = files.flatMap((file) =>
          NodeFS.readFileSync(NodePath.join(root, "events", file), "utf8")
            .trim()
            .split("\n"),
        );
        const events = lines.map((line) => JSON.parse(line));
        expect(events).toHaveLength(1);
        expect(events[0]).toMatchObject({ type: "task.review", level: "needs_you" });
      }),
    ),
  );

  it.effect("updates every card a batch shares one thread with, leaving closed ones alone", () =>
    withBoard(({ board, project, newLog }) =>
      Effect.gen(function* () {
        const first = yield* newCard(board, project);
        const second = yield* newCard(board, project);
        const agent = { threadId: "thread-batch" };
        yield* board.cardUpdate({ taskId: first.id, actor: "Mob", agent, status: "in_progress" }, [
          project,
        ]);
        yield* board.cardUpdate({ taskId: second.id, actor: "Mob", agent, status: "in_progress" }, [
          project,
        ]);
        yield* board.cardUpdate({ taskId: first.id, actor: "Agent", status: "done" }, [project]);
        yield* newLog().handle(runEvent("thread-batch", "run-b", "completed"));
        const byId = new Map((yield* board.workspace([project])).tasks.map((t) => [t.id, t]));
        expect(byId.get(first.id)!.status).toBe("done");
        expect(byId.get(second.id)!.status).toBe("review");
      }),
    ),
  );

  it.effect("writes one ledger entry per linked card and none for a replayed run", () =>
    withBoard(({ board, project, newLog }) =>
      Effect.gen(function* () {
        const first = yield* newCard(board, project);
        const second = yield* newCard(board, project);
        const agent = { threadId: "thread-batch" };
        for (const card of [first, second]) {
          yield* board.cardUpdate({ taskId: card.id, actor: "Mob", agent, status: "in_progress" }, [
            project,
          ]);
        }
        const written: Array<string> = [];
        const log = newLog(({ task, run }) =>
          Effect.sync(() => void written.push(`${task.id}:${run.id}`)),
        );
        yield* log.handle(runEvent("thread-batch", "run-1", "completed"));
        yield* log.handle(runEvent("thread-batch", "run-1", "completed"));
        expect(written.toSorted()).toEqual([`${first.id}:run-1`, `${second.id}:run-1`].toSorted());
      }),
    ),
  );

  it.effect("retries a failed ledger write on the next event for the same run", () =>
    withBoard(({ board, project, newLog }) =>
      Effect.gen(function* () {
        yield* linkedCard(board, project, "thread-1");
        let attempts = 0;
        const log = newLog(() =>
          ++attempts === 1
            ? Effect.fail(new FeedEventError({ message: "feed is locked" }))
            : Effect.void,
        );
        yield* log.handle(runEvent("thread-1", "run-1", "completed"));
        const [afterFail] = (yield* board.workspace([project])).tasks;
        expect(notes(afterFail!).some((note) => note.includes("[run run-1]"))).toBe(false);
        yield* log.handle(runEvent("thread-1", "run-1", "completed"));
        const [afterRetry] = (yield* board.workspace([project])).tasks;
        expect(notes(afterRetry!).some((note) => note.includes("[run run-1]"))).toBe(true);
        expect(attempts).toBe(2);
      }),
    ),
  );

  it.effect("records failed and cancelled runs once each without completing the card", () =>
    withBoard(({ board, project, newLog }) =>
      Effect.gen(function* () {
        const log = newLog();
        yield* linkedCard(board, project, "thread-1");
        yield* log.handle(runEvent("thread-1", "run-1", "failed"));
        yield* log.handle(runEvent("thread-1", "run-2", "cancelled"));
        yield* log.handle(runEvent("thread-1", "run-1", "failed"));
        const [task] = (yield* board.workspace([project])).tasks;
        const history = notes(task!);
        expect(history.filter((note) => note.includes("Run failed."))).toHaveLength(1);
        expect(history.filter((note) => note.includes("Run cancelled."))).toHaveLength(1);
        expect(task!.status).toBe("in_progress");
      }),
    ),
  );
});

const HOUR = 3_600_000;
// The test runner clock starts at 0; cards carry wall-clock times.
// @effect-diagnostics-next-line globalDate:off
const wallNow = Date.now();

describe("TaskAutoLog sweeper", () => {
  it.effect("parks an idle linked card as Dormant and names the last chat, once", () =>
    withBoard(({ board, project, newLog }) =>
      Effect.gen(function* () {
        const log = newLog();
        yield* linkedCard(board, project, "thread-1");
        const now = wallNow + 8 * 24 * HOUR;
        yield* log.sweep(now, () => false);
        yield* log.sweep(now, () => false);
        const { tasks } = yield* board.workspace([project]);
        expect(tasks[0]!.status).toBe("parked");
        const idle = notes(tasks[0]!).filter((note) => note.includes("[idle]"));
        expect(idle).toHaveLength(1);
        expect(idle[0]).toContain("thread-1");
      }),
    ),
  );

  it.effect("leaves a recent card and a card with a live run alone", () =>
    withBoard(({ board, project, newLog }) =>
      Effect.gen(function* () {
        const log = newLog();
        yield* linkedCard(board, project, "thread-1");
        yield* log.sweep(wallNow + 5 * 24 * HOUR, () => false);
        yield* log.sweep(wallNow + 99 * 24 * HOUR, (id) => id === "thread-1");
        const { tasks } = yield* board.workspace([project]);
        expect(tasks[0]!.status).toBe("in_progress");
      }),
    ),
  );

  it.effect("leaves an in-progress card with no linked chat alone", () =>
    withBoard(({ board, project, newLog }) =>
      Effect.gen(function* () {
        const log = newLog();
        const card = yield* newCard(board, project);
        yield* board.cardUpdate({ taskId: card.id, actor: "Mob", status: "in_progress" }, [
          project,
        ]);
        yield* log.sweep(wallNow + 99 * 24 * HOUR, () => false);
        const { tasks } = yield* board.workspace([project]);
        expect(tasks[0]!.status).toBe("in_progress");
      }),
    ),
  );

  it.effect("records a run that ended while the server was off, once", () =>
    withBoard(({ board, project, newLog }) =>
      Effect.gen(function* () {
        yield* linkedCard(board, project, "thread-1");
        const restarted = newLog();
        const runs = (id: string) =>
          Effect.succeed(
            (id === "thread-1"
              ? [{ id: "run-9", status: "completed" }]
              : []) as unknown as ReadonlyArray<AutoLogRun>,
          );
        yield* restarted.replay(runs, wallNow);
        yield* restarted.replay(runs, wallNow);
        const { tasks } = yield* board.workspace([project]);
        expect(notes(tasks[0]!).filter((note) => note.includes("[run run-9]"))).toHaveLength(1);
        expect(tasks[0]!.status).toBe("review");
      }),
    ),
  );

  it.effect("reads the board once when every run is already recorded", () =>
    withBoard(({ board, project, newLog }) =>
      Effect.gen(function* () {
        yield* linkedCard(board, project, "thread-1");
        const runs = Array.from({ length: 5 }, (_, i) => ({
          id: `run-${i}`,
          status: "completed",
        })) as unknown as ReadonlyArray<AutoLogRun>;
        yield* newLog().replay(() => Effect.succeed(runs), wallNow);
        let reads = 0;
        const counted = {
          ...board,
          workspace: (...input: Parameters<typeof board.workspace>) => {
            reads += 1;
            return board.workspace(...input);
          },
        };
        const restarted = makeAutoLog({
          taskBoard: counted,
          allProjects: Effect.succeed([project]),
        });
        yield* restarted.replay(() => Effect.succeed(runs), wallNow);
        expect(reads).toBe(1);
        const { tasks } = yield* board.workspace([project]);
        for (const run of runs) {
          expect(notes(tasks[0]!).filter((note) => note.includes(`[run ${run.id}]`))).toHaveLength(
            1,
          );
        }
      }),
    ),
  );

  it.effect("backfills no ledger entry for a run that ended before the card was last edited", () =>
    withBoard(({ board, project, newLog }) =>
      Effect.gen(function* () {
        yield* linkedCard(board, project, "thread-1");
        const written: Array<string> = [];
        const restarted = newLog(({ run }) => Effect.sync(() => void written.push(run.id)));
        const runs = [
          { id: "run-old", status: "completed", completedAt: DateTime.makeUnsafe(wallNow - HOUR) },
          { id: "run-new", status: "completed", completedAt: DateTime.makeUnsafe(wallNow + HOUR) },
        ] as unknown as ReadonlyArray<AutoLogRun>;
        yield* restarted.replay(() => Effect.succeed(runs), wallNow);
        expect(written).toEqual(["run-new"]);
        const { tasks } = yield* board.workspace([project]);
        expect(notes(tasks[0]!).some((note) => note.includes("[run run-old]"))).toBe(true);
      }),
    ),
  );

  it.effect("does not replay a run older than a week", () =>
    withBoard(({ board, project, newLog }) =>
      Effect.gen(function* () {
        const log = newLog();
        yield* linkedCard(board, project, "thread-1");
        const old = [
          {
            id: "run-old",
            status: "completed",
            completedAt: DateTime.makeUnsafe(wallNow - 8 * 24 * HOUR),
          },
        ] as unknown as ReadonlyArray<AutoLogRun>;
        yield* log.replay(() => Effect.succeed(old), wallNow);
        const { tasks } = yield* board.workspace([project]);
        expect(notes(tasks[0]!).some((note) => note.includes("[run run-old]"))).toBe(false);
      }),
    ),
  );
});

describe("TaskAutoLog run commits", () => {
  const commitNote = (commitsOf: Parameters<typeof makeAutoLog>[0]["commitsOf"]) =>
    withBoard(({ board, project, newLog }) =>
      Effect.gen(function* () {
        const log = newLog(undefined, undefined, commitsOf);
        yield* linkedCard(board, project, "thread-1");
        yield* log.handle(runEvent("thread-1", "run-1", "completed"));
        const [task] = (yield* board.workspace([project])).tasks;
        return notes(task!).find((note) => note.includes("[run run-1]"))!;
      }),
    );

  it.effect("lists the run's commits on the note", () =>
    Effect.gen(function* () {
      const note = yield* commitNote(() =>
        Effect.succeed({ commits: ["abc1234 Fix login", "def5678 Add test"], shared: false }),
      );
      expect(note).toContain("Commits: abc1234 Fix login; def5678 Add test");
      expect(note.endsWith("[run run-1]")).toBe(true);
    }),
  );

  it.effect("adds nothing when the run made no commits", () =>
    Effect.gen(function* () {
      const note = yield* commitNote(() => Effect.succeed({ commits: [], shared: false }));
      expect(note).not.toContain("Commits:");
    }),
  );

  it.effect("still updates the card when git fails", () =>
    Effect.gen(function* () {
      const note = yield* commitNote(() => Effect.die("git exploded"));
      expect(note).toContain("Run completed.");
      expect(note).not.toContain("Commits:");
    }),
  );
});

describe("TaskAutoLog shared folder commits", () => {
  it.effect("labels commits from a shared project folder as not owned by the run", () =>
    withBoard(({ board, project, newLog }) =>
      Effect.gen(function* () {
        const log = newLog(undefined, undefined, () =>
          Effect.succeed({ commits: ["abc1234 Fix login"], shared: true }),
        );
        yield* linkedCard(board, project, "thread-1");
        yield* log.handle(runEvent("thread-1", "run-1", "completed"));
        const [task] = (yield* board.workspace([project])).tasks;
        const note = notes(task!).find((entry) => entry.includes("[run run-1]"))!;
        expect(note).toContain("Commits in this folder during the run: abc1234 Fix login");
        expect(note).not.toMatch(/ Commits: /);
      }),
    ),
  );
});

describe("TaskAutoLog stopping point", () => {
  const started = (threadId: string, id: string) =>
    ({
      type: "run.updated",
      threadId,
      payload: { id, status: "completed", startedAt: DateTime.makeUnsafe(0) },
    }) as unknown as AutoLogEvent;

  it.effect("fills the card from the run's last reply when the agent wrote none", () =>
    withBoard(({ board, project }) =>
      Effect.gen(function* () {
        const log = makeAutoLog({
          taskBoard: board,
          allProjects: Effect.succeed([project]),
          lastReplyOf: () => Effect.succeed("Built the helper. Next: wire the sidebar row."),
        });
        yield* linkedCard(board, project, "thread-1");
        yield* log.handle(started("thread-1", "run-1"));
        const [task] = (yield* board.workspace([project])).tasks;
        expect(readStoppingPoint(task!.description)).toBe(
          "Built the helper. Next: wire the sidebar row.",
        );
      }),
    ),
  );

  it.effect("leaves a card alone when the agent set the stopping point in the run", () =>
    withBoard(({ board, project }) =>
      Effect.gen(function* () {
        const log = makeAutoLog({
          taskBoard: board,
          allProjects: Effect.succeed([project]),
          lastReplyOf: () => Effect.succeed("App text."),
        });
        const card = yield* linkedCard(board, project, "thread-1");
        yield* board.cardUpdate({ taskId: card.id, actor: "agent", stoppingPoint: "Agent text." }, [
          project,
        ]);
        yield* log.handle(started("thread-1", "run-1"));
        const [task] = (yield* board.workspace([project])).tasks;
        expect(readStoppingPoint(task!.description)).toBe("Agent text.");
      }),
    ),
  );
});

describe("TaskAutoLog proof close", () => {
  /** A card a chat works on, with two gates. `ticked` gates are ticked and `verified` is set. */
  const gated = (
    board: TaskBoardServiceModule.TaskBoardService["Service"],
    project: Project,
    options: { ticked: number; verified: boolean },
  ) =>
    Effect.gen(function* () {
      const card = yield* board.cardCreate(
        {
          title: "Proof card",
          actor: "Mob",
          projectSlug: "leonidas-code",
          description: "Do it.\n\n## Done when\n\n- [ ] one\n- [ ] two\n",
        },
        [project],
      );
      return yield* board.cardUpdate(
        {
          taskId: card.id,
          actor: "Mob",
          agent: { threadId: "thread-1" },
          status: "in_progress",
          ...(options.ticked > 0
            ? { check: [1, 2].slice(0, options.ticked).map((item) => ({ item, done: true })) }
            : {}),
          ...(options.verified ? { verified: true } : {}),
        },
        [project],
      );
    });

  const outcome = (landed: boolean, options: { ticked: number; verified: boolean }) =>
    withBoard(({ board, project }) =>
      Effect.gen(function* () {
        const log = makeAutoLog({
          taskBoard: board,
          allProjects: Effect.succeed([project]),
          landedOf: () => Effect.succeed(landed),
        });
        yield* gated(board, project, options);
        yield* log.handle(runEvent("thread-1", "run-1", "completed"));
        const [task] = (yield* board.workspace([project])).tasks;
        return task!;
      }),
    );

  it.effect("closes a card when every gate is ticked, verified is set and the code landed", () =>
    Effect.gen(function* () {
      const task = yield* outcome(true, { ticked: 2, verified: true });
      expect(task.status).toBe("done");
      expect(notes(task).some((note) => note.startsWith(PROOF_CLOSE_MARK))).toBe(true);
    }),
  );

  it.effect("lists a proof close in the Daily review and reopens it for good", () =>
    withBoard(({ board, project }) =>
      Effect.gen(function* () {
        const log = makeAutoLog({
          taskBoard: board,
          allProjects: Effect.succeed([project]),
          landedOf: () => Effect.succeed(true),
        });
        const card = yield* gated(board, project, { ticked: 2, verified: true });
        const done = runEvent("thread-1", "run-1", "completed");
        yield* log.handle(done);
        const day = { today: "1970-01-02", lastReviewDay: "1969-12-31" };
        const review = yield* readDailyReview(board, day, [project]);
        expect(review.closedByProof.map((task) => task.id)).toEqual([card.id]);
        expect(review.needsEyes).toEqual([]);

        const input = { taskId: card.id, actor: "Mob" };
        const reopened = yield* reopenProofClose(board, input, [project]);
        expect(reopened.status).toBe("review");
        expect(reopened.verified).not.toBe(true);
        expect(notes(reopened)).toContain("Reopened from the Daily review.");
        yield* log.handle(done);
        const after = yield* readDailyReview(board, day, [project]);
        expect(after.needsEyes.map((task) => task.id)).toEqual([card.id]);
        expect(after.closedByProof).toEqual([]);

        const open = yield* reopenProofClose(board, input, [project]).pipe(Effect.flip);
        expect(open.message).toBe("Proof did not close this card.");
      }),
    ),
  );

  it("rejects a reopen with no card id or actor", () => {
    const decode = Schema.decodeUnknownSync(TaskBoardProofReopenInput);
    expect(() => decode({ taskId: " ", actor: "Mob" })).toThrow();
    expect(() => decode({ taskId: "a" })).toThrow();
  });

  it.effect("keeps a card in review when any one proof item is missing", () =>
    Effect.gen(function* () {
      for (const [landed, options] of [
        [false, { ticked: 2, verified: true }],
        [true, { ticked: 2, verified: false }],
        [true, { ticked: 1, verified: true }],
      ] as const) {
        expect((yield* outcome(landed, options)).status).toBe("review");
      }
    }),
  );

  it.effect("never closes a card on the agent's claim alone", () =>
    Effect.gen(function* () {
      const task = yield* outcome(true, { ticked: 0, verified: true });
      expect(task.status).toBe("review");
      expect(task.verified).toBe(true);
    }),
  );

  it.effect("sends a card with no landed check to review", () =>
    withBoard(({ board, project, newLog }) =>
      Effect.gen(function* () {
        yield* gated(board, project, { ticked: 2, verified: true });
        yield* newLog().handle(runEvent("thread-1", "run-1", "completed"));
        const [task] = (yield* board.workspace([project])).tasks;
        expect(task!.status).toBe("review");
      }),
    ),
  );

  it("returns true only when all four proof items hold", () => {
    const done = { checklist: { done: 2, total: 2 }, verified: true };
    expect(proofComplete(done, true)).toBe(true);
    expect(proofComplete(done, true, true)).toBe(true);
    expect(proofComplete(done, true, false)).toBe(false);
    expect(proofComplete(done, false)).toBe(false);
    expect(proofComplete({ ...done, verified: false }, true)).toBe(false);
    expect(proofComplete({ ...done, checklist: { done: 1, total: 2 } }, true)).toBe(false);
    expect(proofComplete({ verified: true }, true)).toBe(false);
  });
});
