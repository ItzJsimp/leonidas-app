import type { TaskBoardTask, TaskBoardTaskStatus } from "@t3tools/contracts";

const BAR_STATUSES = new Set<TaskBoardTaskStatus>(["todo", "in_progress", "blocked", "review"]);

/** Open cards show the bar. A card the user just approved shows it briefly as Done. */
export function barShows(status: TaskBoardTaskStatus, justDone: boolean): boolean {
  return BAR_STATUSES.has(status) || (justDone && status === "done");
}

/** What a screen reader says when the card moves. Only review and done are worth a word. */
export function announcement(
  previous: TaskBoardTaskStatus,
  task: Pick<TaskBoardTask, "status" | "title">,
): string | null {
  if (previous === task.status) return null;
  if (task.status === "review") return `Task ready for review: ${task.title}`;
  if (task.status === "done") return `Task done: ${task.title}`;
  return null;
}
