import type { TaskBoardTask } from "@t3tools/contracts";
import { describe, expect, it } from "vite-plus/test";

import { PROOF_CLOSE_MARK, dailyReview, dailyReviewDigest } from "./dailyReview.ts";

const card = (
  id: string,
  status: TaskBoardTask["status"],
  note: string | null,
  timestamp = 2_000,
  title = id,
) =>
  ({
    id,
    title,
    status,
    history: [{ id: `${id}-1`, taskId: id, action: "completed", actor: "A", timestamp, note }],
  }) as unknown as TaskBoardTask;

const ids = (tasks: ReadonlyArray<TaskBoardTask>) => tasks.map((task) => task.id);

describe("dailyReview", () => {
  it("splits cards that need eyes from cards proof closed since the last review", () => {
    const proof = `${PROOF_CLOSE_MARK} Every gate is ticked.`;
    const review = dailyReview(
      [
        card("waiting", "review", null),
        card("proved", "done", proof),
        card("no-proof", "done", "Done by hand."),
        card("old", "done", proof, 500),
        card("reopened", "review", proof),
      ],
      1_000,
    );
    expect(ids(review.needsEyes)).toEqual(["waiting", "reopened"]);
    expect(ids(review.closedByProof)).toEqual(["proved"]);
  });

  it("ends on one ellipsis when the last title is shortened", () => {
    const long = card("c", "done", PROOF_CLOSE_MARK, 2_000, "word ".repeat(40).trim());
    expect(dailyReviewDigest({ needsEyes: [], closedByProof: [long] })).toMatch(/word…$/);
  });

  it("writes one paragraph of 60 words or fewer", () => {
    const long = "word ".repeat(40).trim();
    const many = Array.from({ length: 99 }, (_, index) =>
      card(`c${index}`, "done", PROOF_CLOSE_MARK, 2_000, long),
    );
    const digest = dailyReviewDigest({ needsEyes: many, closedByProof: many });
    expect(digest).not.toContain("\n");
    expect(digest.split(/\s+/).length).toBeLessThanOrEqual(60);
    expect(digest).toContain("and 96 more.");
    expect(dailyReviewDigest({ needsEyes: [], closedByProof: [] })).toBe(
      "Nothing needs your eyes. No cards were closed by proof.",
    );
  });
});
