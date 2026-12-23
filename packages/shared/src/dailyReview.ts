import type { TaskBoardTask } from "@t3tools/contracts";

/** The activity-note prefix of a card closed by proof. */
export const PROOF_CLOSE_MARK = "Closed by proof.";

export interface DailyReview {
  readonly needsEyes: ReadonlyArray<TaskBoardTask>;
  readonly closedByProof: ReadonlyArray<TaskBoardTask>;
}

/** Whether proof closed this card, at or after `sinceMs`, and it is still done. */
export const closedByProofSince = (task: TaskBoardTask, sinceMs: number): boolean =>
  task.status === "done" &&
  task.history.some(
    (entry) => entry.timestamp >= sinceMs && entry.note?.startsWith(PROOF_CLOSE_MARK) === true,
  );

/** The cards that need eyes, and the cards proof closed since the last review day. */
export const dailyReview = (tasks: ReadonlyArray<TaskBoardTask>, sinceMs: number): DailyReview => ({
  needsEyes: tasks.filter((task) => task.status === "review"),
  closedByProof: tasks.filter((task) => closedByProofSince(task, sinceMs)),
});

const DIGEST_TITLES = 3;
const TITLE_WORDS = 8;

const shortTitle = (title: string) => {
  const words = title.trim().split(/\s+/);
  return words.length <= TITLE_WORDS
    ? words.join(" ")
    : `${words.slice(0, TITLE_WORDS).join(" ")}…`;
};

const cards = (count: number) => `${count} ${count === 1 ? "card" : "cards"}`;

/** One paragraph of 60 words or fewer: the two counts and the first few closed titles. */
export const dailyReviewDigest = ({ needsEyes, closedByProof }: DailyReview): string => {
  const waiting =
    needsEyes.length === 0
      ? "Nothing needs your eyes."
      : `${cards(needsEyes.length)} ${needsEyes.length === 1 ? "needs" : "need"} your eyes.`;
  if (closedByProof.length === 0) return `${waiting} No cards were closed by proof.`;
  const titles = closedByProof.slice(0, DIGEST_TITLES).map((task) => shortTitle(task.title));
  const more = closedByProof.length - titles.length;
  const list = `${titles.join("; ")}${more > 0 ? `; and ${more} more` : ""}`;
  // A shortened last title already ends in an ellipsis, which takes the place of the full stop.
  return `${waiting} Proof closed ${cards(closedByProof.length)}: ${list}${list.endsWith("…") ? "" : "."}`;
};
