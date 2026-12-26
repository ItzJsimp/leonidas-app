import { projectedSubagentsToRuntime } from "@t3tools/client-runtime/state/subagentRuntime";
import { formatSubagentDisplayTitle } from "@t3tools/client-runtime/state/subagent-display";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import {
  isOrchestrationV2WorkActive,
  type OrchestrationV2Subagent,
  type TaskBoardTask,
} from "@t3tools/contracts";
import {
  groupProjectWork,
  PROJECT_WORK_GROUPS,
  type ProjectWorkGroup,
} from "@t3tools/shared/projectWork";
import { readStoppingPoint } from "@t3tools/shared/stoppingPoint";
import { linkedThreadIds } from "@t3tools/shared/taskPresence";
import { visibleThreadPullRequests } from "@t3tools/shared/threadPullRequests";

import { helperModelLine } from "../chat/HelperModel.logic";

export const WORK_GROUP_LABEL: Record<ProjectWorkGroup, string> = {
  waitingOnYou: "Waiting on you",
  landing: "Merging",
  readyForReview: "Ready for review",
  working: "Working",
  idle: "Idle",
  done: "Done",
};

type Shell = Pick<
  EnvironmentThreadShell,
  | "id"
  | "title"
  | "modelSelection"
  | "runtime"
  | "hasPendingApprovals"
  | "hasPendingUserInput"
  | "lastReplyStatus"
  | "pullRequests"
>;

export interface WorkHelper {
  readonly threadId: string;
  readonly title: string;
  readonly model: string;
  readonly state: "approval" | "question" | "failed" | "blocked" | "working" | "idle";
  /** Set for a helper this chat started; a chat of the user has no run clock here. */
  readonly timing: Pick<
    ReturnType<typeof projectedSubagentsToRuntime>[number],
    "status" | "startedAt" | "completedAt"
  > | null;
  readonly error: string | null;
  readonly pullRequests: Shell["pullRequests"];
}

const NO_PULL_REQUESTS: Shell["pullRequests"] = [];

export interface WorkItem {
  readonly id: string;
  readonly title: string;
  readonly stoppingPoint: string | null;
  readonly helpers: ReadonlyArray<WorkHelper>;
  /** False for a helper that no card names, so its question is never lost. */
  readonly isCard: boolean;
}

export type WorkRow =
  | {
      readonly kind: "group";
      readonly id: ProjectWorkGroup;
      readonly count: number;
      readonly open: boolean;
    }
  | { readonly kind: "item"; readonly id: string; readonly item: WorkItem };

const askOf = (shell: Shell) =>
  shell.hasPendingApprovals ? "approval" : shell.hasPendingUserInput ? "question" : null;

/** A finished chat whose last reply says it is blocked or needs the user. */
const isBlocked = (shell: Shell | undefined) =>
  shell?.lastReplyStatus === "blocked" || shell?.lastReplyStatus === "need-you";

/** The status line of a report that ended blocked. Helpers often drop parts of the full status bar. */
const BLOCKED_LINE = /^\W*(blocked|need you)\s*(·|$)/iu;

/** The report's first real line: the line above it is the status bar. */
const reason = (report: string | null) =>
  report
    ?.split("\n")
    .map((line) => line.trim())
    .find((line) => line !== "" && !BLOCKED_LINE.test(line)) ?? null;

/**
 * A helper's state comes from this chat's own record of it, the same record that carries its
 * report. So a row never says Working after the report arrived, also when the helper's chat lags.
 */
function subagentHelper(
  agent: OrchestrationV2Subagent,
  asks: ReadonlyMap<string, Shell>,
  shell: Shell | undefined,
) {
  const threadId = agent.childThreadId as string;
  const asking = asks.get(threadId);
  const state =
    (asking && askOf(asking)) ??
    (agent.status === "failed"
      ? "failed"
      : isOrchestrationV2WorkActive(agent.status)
        ? "working"
        : isBlocked(shell) || BLOCKED_LINE.test(agent.result?.trimStart().split("\n", 1)[0] ?? "")
          ? "blocked"
          : "idle");
  // The record often names only the model; the helper's own chat also holds the effort.
  const selection =
    agent.modelSelection ??
    shell?.modelSelection ??
    (agent.model ? { model: agent.model } : undefined);
  return {
    threadId,
    title: formatSubagentDisplayTitle(agent.title ?? "Helper"),
    model: selection ? helperModelLine(selection) : "",
    state,
    timing: projectedSubagentsToRuntime([agent])[0] ?? null,
    error: state === "failed" ? agent.result : state === "blocked" ? reason(agent.result) : null,
    pullRequests: (shell ?? asking)?.pullRequests ?? NO_PULL_REQUESTS,
  } satisfies WorkHelper;
}

/** A chat read from its own record, for a chat that this one did not start. */
export function chatHelper(shell: Shell): WorkHelper {
  const run = shell.runtime?.status;
  return {
    threadId: shell.id,
    title: shell.title,
    model: helperModelLine(shell.modelSelection),
    state:
      askOf(shell) ??
      (run === "failed"
        ? "failed"
        : run === "running" || run === "starting" || run === "preparing" || run === "waiting"
          ? "working"
          : isBlocked(shell)
            ? "blocked"
            : "idle"),
    timing: null,
    error: run === "failed" ? (shell.runtime?.lastError ?? null) : null,
    pullRequests: shell.pullRequests,
  };
}

/** Finished work with an open pull request waits for the user's review, as in the project list. */
const isReviewable = (helper: WorkHelper | undefined) =>
  helper?.state === "idle" &&
  visibleThreadPullRequests(helper.pullRequests).some((link) => link.snapshot?.state === "open");

/** The Work tab's groups: the project's open and closed cards, each with the chats that work on it. */
export function buildWork(input: {
  readonly projectChatId: string;
  readonly cards: ReadonlyArray<TaskBoardTask>;
  readonly subagents: ReadonlyArray<OrchestrationV2Subagent>;
  /** Helpers at any depth under this chat with an open approval or question. */
  readonly asking: ReadonlyArray<Shell>;
  readonly shells: ReadonlyArray<Shell>;
}): Record<ProjectWorkGroup, WorkItem[]> {
  const asks = new Map(input.asking.map((shell) => [shell.id as string, shell]));
  const helpers = new Map<string, WorkHelper>();
  for (const shell of input.asking) helpers.set(shell.id, chatHelper(shell));
  const chats = new Map(input.shells.map((shell) => [shell.id as string, shell]));
  /** Card id to the helpers whose brief names it: a delegated helper is not on the card's own list. */
  const briefed = new Map<string, string[]>();
  for (const agent of input.subagents) {
    const id = agent.childThreadId;
    if (id === null) continue;
    helpers.set(id, subagentHelper(agent, asks, chats.get(id)));
    for (const word of new Set(agent.prompt.match(/[\w:/-]*\w/g))) {
      const ids = briefed.get(word);
      if (ids) ids.push(id);
      else briefed.set(word, [id]);
    }
  }
  const helperIds = [...helpers.keys()];
  for (const shell of input.shells) {
    if (!helpers.has(shell.id)) helpers.set(shell.id, chatHelper(shell));
  }

  // An agent run records one chat request. Parked, retired and never started cards are backlog, which
  // the Tasks page holds; one this chat filed still shows.
  const cards = input.cards
    .filter(
      (card) => card.kind !== "agent_run" && card.status !== "parked" && card.status !== "retired",
    )
    .map((card) => ({
      ...card,
      // The group rules skip a card that is to do or blocked. One that shows here rests, so it is idle.
      groupStatus:
        card.request === "review" && card.status !== "done"
          ? ("review" as const)
          : card.status === "todo" || card.status === "blocked"
            ? ("in_progress" as const)
            : card.status,
      claimedAgent: null,
      // This chat files and claims cards itself. It is not a helper of its own work.
      threadIds: [...new Set([...linkedThreadIds(card), ...(briefed.get(card.id) ?? [])])].filter(
        (id) => id !== input.projectChatId,
      ),
    }))
    .filter(
      (card) =>
        card.status !== "todo" ||
        card.request !== undefined ||
        card.createdByThreadId === input.projectChatId ||
        card.threadIds.length > 0,
    );
  const onCards = new Set(cards.flatMap((card) => card.threadIds));
  const loose = helperIds
    .filter((id) => !onCards.has(id))
    .map((id) => {
      const helper = helpers.get(id)!;
      return {
        id: `helper:${id}`,
        title: helper.title,
        description: "",
        groupStatus: helper.state === "idle" ? ("done" as const) : ("in_progress" as const),
        request: undefined,
        claimedAgent: null,
        threadIds: [id],
      };
    });

  const waiting = new Set<string>();
  const running = new Set<string>();
  const items = [...cards, ...loose];
  for (const { id: taskId, request, threadIds: ids } of items) {
    if (request === "manual") waiting.add(taskId);
    const newest = ids.findLast((id) => helpers.has(id));
    for (const id of ids) {
      const state = helpers.get(id)?.state;
      if (state === "working") running.add(id);
      const ended = state === "failed" || state === "blocked";
      // An older failure is over once a newer chat took the card.
      if (state === "approval" || state === "question" || (ended && id === newest)) {
        waiting.add(taskId);
      }
    }
  }

  const groups = groupProjectWork(
    items.map(({ groupStatus, ...item }) => {
      const newest = item.threadIds.findLast((id) => helpers.has(id));
      const reviewable =
        (groupStatus === "in_progress" || item.id.startsWith("helper:")) &&
        isReviewable(newest === undefined ? undefined : helpers.get(newest));
      return { ...item, status: reviewable ? ("review" as const) : groupStatus };
    }),
    running,
    // shortcut: no app data says a branch is in a merge queue, fill this when the server reports it
    new Set(),
    waiting,
  );
  const cardIds = new Set(cards.map((card) => card.id));
  const toItem = (task: (typeof groups)["idle"][number]): WorkItem => ({
    id: task.id,
    title: task.title,
    stoppingPoint: readStoppingPoint(task.description),
    helpers: task.threadIds.flatMap((id) => helpers.get(id) ?? []),
    isCard: cardIds.has(task.id),
  });
  return Object.fromEntries(
    PROJECT_WORK_GROUPS.map((group) => [group, groups[group].map(toItem)]),
  ) as Record<ProjectWorkGroup, WorkItem[]>;
}

/** One flat list for the virtualized tab. An empty group has no header. */
export function workRows(
  groups: Record<ProjectWorkGroup, ReadonlyArray<WorkItem>>,
  closed: ReadonlySet<ProjectWorkGroup>,
): WorkRow[] {
  return PROJECT_WORK_GROUPS.flatMap((id): WorkRow[] => {
    const items = groups[id];
    if (items.length === 0) return [];
    const open = !closed.has(id);
    return [
      { kind: "group", id, count: items.length, open },
      ...(open ? items.map((item) => ({ kind: "item" as const, id: item.id, item })) : []),
    ];
  });
}
