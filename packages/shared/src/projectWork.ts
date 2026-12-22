import type { TaskBoardTask } from "@t3tools/contracts";

import { linkedThreadIds } from "./taskPresence.ts";

/** The groups a project's work falls into. A card that fits several joins the first. */
export const PROJECT_WORK_GROUPS = [
  "readyForReview",
  "waitingOnYou",
  "working",
  "landing",
  "idle",
  "resolved",
] as const;
export type ProjectWorkGroup = (typeof PROJECT_WORK_GROUPS)[number];

type GroupableTask = Pick<
  TaskBoardTask,
  "id" | "status" | "request" | "kind" | "threadIds" | "claimedAgent"
>;

/** An approval or question nobody has answered yet: a closed card waits for no one. */
const hasOpenRequest = (task: GroupableTask) =>
  (task.request === "approval" || task.request === "question") &&
  task.kind !== "agent_run" &&
  task.status !== "done" &&
  task.status !== "parked" &&
  task.status !== "retired";

/**
 * The group a card belongs to, or `null` for work that is in none: a card that is to do, blocked,
 * parked or retired with nothing running, landing or asked.
 */
function projectWorkGroup(
  task: GroupableTask,
  runningThreadIds: ReadonlySet<string>,
  landingTaskIds: ReadonlySet<string>,
): ProjectWorkGroup | null {
  if (task.status === "review") return "readyForReview";
  if (hasOpenRequest(task)) return "waitingOnYou";
  if (linkedThreadIds(task).some((id) => runningThreadIds.has(id))) return "working";
  if (landingTaskIds.has(task.id)) return "landing";
  if (task.status === "in_progress") return "idle";
  if (task.status === "done") return "resolved";
  return null;
}

/**
 * Sorts one project's cards into the six groups, keeping their order. `runningThreadIds` are the
 * chats with a live run and `landingTaskIds` the cards whose branch the merge queue holds.
 */
export function groupProjectWork<Task extends GroupableTask>(
  tasks: ReadonlyArray<Task>,
  runningThreadIds: ReadonlySet<string>,
  landingTaskIds: ReadonlySet<string>,
): Record<ProjectWorkGroup, Task[]> {
  const groups: Record<ProjectWorkGroup, Task[]> = {
    readyForReview: [],
    waitingOnYou: [],
    working: [],
    landing: [],
    idle: [],
    resolved: [],
  };
  for (const task of tasks) {
    const group = projectWorkGroup(task, runningThreadIds, landingTaskIds);
    if (group !== null) groups[group].push(task);
  }
  return groups;
}
