import type { TaskBoardTask } from "@t3tools/contracts";

import { linkedThreadIds } from "./taskPresence.ts";

/** The groups a project's work falls into. A card that fits several joins the first. */
export const PROJECT_WORK_GROUPS = [
  "waitingOnYou",
  "landing",
  "readyForReview",
  "working",
  "idle",
  "done",
] as const;
export type ProjectWorkGroup = (typeof PROJECT_WORK_GROUPS)[number];

type GroupableTask = Pick<
  TaskBoardTask,
  "id" | "status" | "request" | "kind" | "threadIds" | "claimedAgent"
>;

/**
 * An unanswered approval or question, or a wait the card does not record, such as a failed helper.
 * A closed card waits for no one.
 */
const isWaitingOnYou = (task: GroupableTask, waitingTaskIds: ReadonlySet<string>) =>
  (waitingTaskIds.has(task.id) ||
    ((task.request === "approval" || task.request === "question") && task.kind !== "agent_run")) &&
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
  waitingTaskIds: ReadonlySet<string>,
): ProjectWorkGroup | null {
  if (isWaitingOnYou(task, waitingTaskIds)) return "waitingOnYou";
  if (landingTaskIds.has(task.id)) return "landing";
  if (task.status === "review") return "readyForReview";
  if (linkedThreadIds(task).some((id) => runningThreadIds.has(id))) return "working";
  if (task.status === "in_progress") return "idle";
  if (task.status === "done") return "done";
  return null;
}

/**
 * Sorts one project's cards into the six groups, keeping their order. `runningThreadIds` are the
 * chats with a live run, `landingTaskIds` the cards whose branch the merge queue holds and
 * `waitingTaskIds` the cards that need you for a reason the card does not record.
 */
export function groupProjectWork<Task extends GroupableTask>(
  tasks: ReadonlyArray<Task>,
  runningThreadIds: ReadonlySet<string>,
  landingTaskIds: ReadonlySet<string>,
  waitingTaskIds: ReadonlySet<string> = new Set(),
): Record<ProjectWorkGroup, Task[]> {
  const groups: Record<ProjectWorkGroup, Task[]> = {
    waitingOnYou: [],
    landing: [],
    readyForReview: [],
    working: [],
    idle: [],
    done: [],
  };
  for (const task of tasks) {
    const group = projectWorkGroup(task, runningThreadIds, landingTaskIds, waitingTaskIds);
    if (group !== null) groups[group].push(task);
  }
  return groups;
}
