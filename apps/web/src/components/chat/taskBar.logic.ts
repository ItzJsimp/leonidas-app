import type { TaskBoardTask, TaskBoardTaskStatus } from "@t3tools/contracts";
import { planLine } from "@t3tools/shared/livePlan";

const BAR_STATUSES = new Set<TaskBoardTaskStatus>(["todo", "in_progress", "blocked", "review"]);

/** Open cards show the bar. A card the user just approved shows it briefly as Done. */
export function barShows(status: TaskBoardTaskStatus, justDone: boolean): boolean {
  return BAR_STATUSES.has(status) || (justDone && status === "done");
}

/**
 * The text of the collapsed bar. While the chat works, the current gate ("Gate 2 of 5: wire the
 * button") is more useful than the title, which the open bar still shows. A card with no open
 * gate keeps its title.
 */
export function barText(task: Pick<TaskBoardTask, "title" | "gates">, working: boolean): string {
  return (working ? planLine(task.gates ?? []) : null) ?? task.title;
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
