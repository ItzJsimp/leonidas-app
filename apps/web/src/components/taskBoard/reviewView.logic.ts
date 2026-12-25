import type { TaskBoardDailyReview, TaskBoardTask } from "@t3tools/contracts";

import { quickAction } from "./needsYou.logic";
import type { TaskView } from "./taskBoard.logic";

/** The last day the Daily review was opened, and the day before that opening. */
export interface ReviewDay {
  readonly day: string;
  /** The read's `lastReviewDay`; null on a first review. */
  readonly since: string | null;
}

const isDay = (value: unknown): value is string =>
  typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value);

/**
 * What to remember once the view is open on `today`. The first open of a day reads what is new
 * since the last day it was opened; later opens that day keep the same batch.
 */
export function openReviewDay(stored: string | null, today: string): ReviewDay {
  let saved: Partial<Record<keyof ReviewDay, unknown>> = {};
  try {
    saved = (stored ? JSON.parse(stored) : null) ?? {};
  } catch {
    // A damaged record reads as a first review.
  }
  if (saved.day === today) return { day: today, since: isDay(saved.since) ? saved.since : null };
  return { day: today, since: isDay(saved.day) ? saved.day : null };
}

/** Changes when a card enters, leaves or changes in the two lists the review is made from. */
export function reviewRevision(tasks: ReadonlyArray<TaskBoardTask>): string {
  let count = 0;
  let stamps = 0;
  for (const task of tasks) {
    if (task.status !== "review" && task.status !== "done") continue;
    count += 1;
    stamps = (stamps + task.updatedAt) % 1e12;
  }
  return `${count}:${stamps}`;
}

function keepCards(
  previous: ReadonlyArray<TaskBoardTask>,
  next: ReadonlyArray<TaskBoardTask>,
): ReadonlyArray<TaskBoardTask> {
  const known = new Map(previous.map((task) => [task.id, task]));
  const cards = next.map((task) => {
    const before = known.get(task.id);
    return before?.updatedAt === task.updatedAt ? before : task;
  });
  return cards.length === previous.length && cards.every((task, index) => task === previous[index])
    ? previous
    : cards;
}

/**
 * The next read with unchanged cards, and an unchanged whole, kept as the same objects, so a
 * refetch that brought nothing new renders nothing. Needs eyes runs longest waiting first; closed
 * cards run newest first.
 */
export function keepReview(
  previous: TaskBoardDailyReview | null,
  next: TaskBoardDailyReview,
): TaskBoardDailyReview {
  const needsEyes = keepCards(
    previous?.needsEyes ?? [],
    next.needsEyes.toSorted((a, b) => a.updatedAt - b.updatedAt),
  );
  const closedByProof = keepCards(
    previous?.closedByProof ?? [],
    next.closedByProof.toSorted((a, b) => b.updatedAt - a.updatedAt),
  );
  return previous?.needsEyes === needsEyes && previous.closedByProof === closedByProof
    ? previous
    : { needsEyes, closedByProof };
}

/** The card as the task actions take it. The Daily review reads local cards only. */
export const reviewTaskView = (task: TaskBoardTask): TaskView => ({
  ...task,
  origin: "local",
  section: task.projectSlug ?? "general",
});

const SEND_BACK_NOTE = "Sent back from the Daily review.";

/**
 * What one click on Approve does. A review Request is answered, so it also leaves Needs you. A
 * Request with an unchecked claim needs a written reason, so the card opens instead.
 */
export function approveMove(task: TaskView) {
  if (task.request !== "review") return { kind: "status", status: "done" } as const;
  const { answer } = quickAction(task);
  return answer ? ({ kind: "answer", answer } as const) : ({ kind: "open" } as const);
}

export function sendBackMove(task: TaskView) {
  return task.request === "review"
    ? ({ kind: "answer", answer: { action: "sendBack", note: SEND_BACK_NOTE } } as const)
    : ({ kind: "sendBack", note: SEND_BACK_NOTE } as const);
}

/** The row's second line: where it is from and how much proof it has. */
export function reviewMeta(task: TaskBoardTask, project: string | undefined): string {
  const { checklist } = task;
  return [
    project ?? task.project,
    task.claimedAgent?.model ?? task.claimedBy,
    checklist && checklist.total > 0
      ? `${checklist.done} of ${checklist.total} checks done`
      : "No Done when list",
    task.verified === true ? "Verified" : null,
  ]
    .filter(Boolean)
    .join(" · ");
}
