import type { TaskBoardTask } from "@t3tools/contracts";

import { linkedThreadIds } from "./taskPresence.ts";

/** The six groups of the Project chat's Work tab. A card that fits two goes in the first. */
export const PROJECT_WORK_GROUPS = [
  "waiting",
  "landing",
  "review",
  "working",
  "idle",
  "done",
] as const;
export type ProjectWorkGroup = (typeof PROJECT_WORK_GROUPS)[number];

type GroupedTask = Pick<TaskBoardTask, "id" | "status" | "request" | "threadIds" | "claimedAgent">;

/**
 * Puts each card in one group by what the user must do. `waitingThreadIds` holds chats with an open
 * approval or question, or a failed run. A closed card is always done, also when an old helper failed.
 */
export function groupProjectWork<Task extends GroupedTask>(input: {
  readonly tasks: ReadonlyArray<Task>;
  readonly runningThreadIds: ReadonlySet<string>;
  readonly waitingThreadIds: ReadonlySet<string>;
  readonly landingTaskIds: ReadonlySet<string>;
}): Record<ProjectWorkGroup, Task[]> {
  const groups: Record<ProjectWorkGroup, Task[]> = {
    waiting: [],
    landing: [],
    review: [],
    working: [],
    idle: [],
    done: [],
  };
  const groupOf = (task: Task): ProjectWorkGroup => {
    if (task.status === "done" || task.status === "retired") return "done";
    const threads = linkedThreadIds(task);
    // A review request is the review itself, so the card belongs under Ready for review.
    const asks = task.request !== undefined && task.request !== "review";
    if (asks || threads.some((id) => input.waitingThreadIds.has(id))) return "waiting";
    if (input.landingTaskIds.has(task.id)) return "landing";
    if (task.status === "review" || task.request === "review") return "review";
    if (threads.some((id) => input.runningThreadIds.has(id))) return "working";
    return "idle";
  };
  for (const task of input.tasks) groups[groupOf(task)].push(task);
  return groups;
}
