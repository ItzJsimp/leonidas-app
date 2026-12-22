import {
  TaskBoardOperationError,
  type Project,
  type TaskBoardDailyReviewInput,
  type TaskBoardProofReopenInput,
} from "@t3tools/contracts";
import { closedByProofSince, dailyReview } from "@t3tools/shared/dailyReview";
import * as Effect from "effect/Effect";

import type { TaskBoardService } from "./TaskBoardService.ts";

const REOPEN_NOTE = "Reopened from the Daily review.";

type Board = TaskBoardService["Service"];

/** Local midnight of the last review day, or of the day before `today` on a first review. */
const sinceMs = ({ today, lastReviewDay }: TaskBoardDailyReviewInput) => {
  const [year, month, day] = (lastReviewDay ?? today).split("-").map(Number);
  // @effect-diagnostics-next-line globalDate:off
  return new Date(year!, month! - 1, day! - (lastReviewDay === undefined ? 1 : 0)).getTime();
};

export const readDailyReview = (
  board: Board,
  input: TaskBoardDailyReviewInput,
  projects: ReadonlyArray<Project>,
) =>
  board
    .workspace(projects, input.workspaceId)
    .pipe(Effect.map((snapshot) => dailyReview(snapshot.tasks, sinceMs(input))));

/** Puts a card that proof closed back in review. `verified: false` keeps proof from closing it again. */
export const reopenProofClose = Effect.fn("DailyReview.reopenProofClose")(function* (
  board: Board,
  input: TaskBoardProofReopenInput,
  projects: ReadonlyArray<Project>,
) {
  const { tasks } = yield* board.workspace(projects, input.workspaceId);
  const card = tasks.find((task) => task.id === input.taskId);
  if (card === undefined || !closedByProofSince(card, 0)) {
    return yield* new TaskBoardOperationError({
      reason: card === undefined ? "task_not_found" : "invalid_data",
      message: card === undefined ? "Task not found." : "Proof did not close this card.",
    });
  }
  return yield* board.cardUpdate(
    { ...input, status: "review", verified: false, note: REOPEN_NOTE },
    projects,
  );
});
