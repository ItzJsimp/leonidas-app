import type {
  OrchestrationV2ThreadShell,
  TaskBoardTask,
  TaskBoardWorkspaceSnapshot,
} from "@t3tools/contracts";

/** A chat that works on a card now. */
export interface TaskPresenceChat {
  readonly threadId: string;
  readonly title: string;
  readonly agent: string;
  readonly model: string;
  readonly status: "running" | "waiting";
}

/** A chat linked to a card, working or not. */
export interface TaskChat extends Omit<TaskPresenceChat, "status"> {
  readonly status: TaskPresenceChat["status"] | "idle";
}

/** The server shell carries `activityRunStatus`; the app's shell carries it as `runtime.status`. */
type PresenceShell = Pick<OrchestrationV2ThreadShell, "id" | "title" | "modelSelection"> &
  (
    | Pick<OrchestrationV2ThreadShell, "activityRunStatus">
    | { readonly runtime: { readonly status: string } | null }
  );

/** Every thread a card links: the list, plus the older single-claim field. */
export const linkedThreadIds = (task: Pick<TaskBoardTask, "threadIds" | "claimedAgent">) => [
  ...new Set([
    ...(task.threadIds ?? []),
    ...(task.claimedAgent?.threadId ? [task.claimedAgent.threadId] : []),
  ]),
];

/**
 * Only the cards `threadId` works on or filed. A chat polls its own cards; the full board can be
 * megabytes.
 */
export const onlyCardsLinkedTo = <
  Task extends Pick<TaskBoardTask, "threadIds" | "claimedAgent" | "createdByThreadId">,
>(
  tasks: ReadonlyArray<Task>,
  threadId: string,
): Task[] =>
  tasks.filter(
    (task) => task.createdByThreadId === threadId || linkedThreadIds(task).includes(threadId),
  );

/** One app project's part of a board read, so a chat that polls it never carries the full board. */
export const onlyProjectCards = (
  board: Pick<TaskBoardWorkspaceSnapshot, "projects" | "tasks">,
  projectId: string,
): Pick<TaskBoardWorkspaceSnapshot, "projects" | "tasks"> => {
  const projects = board.projects.filter((project) => project.projectId === projectId);
  const slugs = new Set(projects.map((project) => project.slug));
  return {
    projects,
    tasks: board.tasks.filter((task) =>
      task.projectId === undefined
        ? task.projectSlug != null && slugs.has(task.projectSlug)
        : task.projectId === projectId,
    ),
  };
};

const STATUS_ORDER = { running: 0, waiting: 1, idle: 2 } as const;

/**
 * Every linked chat this device knows, working chats first. A chat with no live run is `idle`; a
 * thread id with no shell (another device, or deleted) is left out, as it has no title to show.
 */
export function taskChats(
  task: Pick<TaskBoardTask, "threadIds" | "claimedAgent">,
  shells: ReadonlyMap<string, PresenceShell>,
): ReadonlyArray<TaskChat> {
  return linkedThreadIds(task)
    .flatMap((threadId): TaskChat[] => {
      const shell = shells.get(threadId);
      if (shell === undefined) return [];
      const run = "runtime" in shell ? shell.runtime?.status : shell.activityRunStatus;
      return [
        {
          threadId,
          title: shell.title,
          agent: shell.modelSelection.instanceId,
          model: shell.modelSelection.model,
          status: run === "running" || run === "waiting" ? run : "idle",
        },
      ];
    })
    .sort((a, b) => STATUS_ORDER[a.status] - STATUS_ORDER[b.status]);
}

/**
 * The linked chats whose run is running or waiting (ADR-0090). It reads live run state, so a
 * stopped run drops out on the next shell update and a card can never show a stale claim.
 */
export function taskPresence(
  task: Pick<TaskBoardTask, "threadIds" | "claimedAgent">,
  shells: ReadonlyMap<string, PresenceShell>,
): ReadonlyArray<TaskPresenceChat> {
  return linkedThreadIds(task).flatMap((threadId) => {
    const shell = shells.get(threadId);
    if (shell === undefined) return [];
    const status = "runtime" in shell ? shell.runtime?.status : shell.activityRunStatus;
    if (status !== "running" && status !== "waiting") return [];
    return [
      {
        threadId,
        title: shell.title,
        agent: shell.modelSelection.instanceId,
        model: shell.modelSelection.model,
        status,
      },
    ];
  });
}
