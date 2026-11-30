import { describe, expect, it } from "vite-plus/test";

import { announcement, barShows, syncOpenedReviews } from "./taskBar.logic";

describe("barShows", () => {
  it("shows every open status and hides closed ones", () => {
    expect(
      ["todo", "in_progress", "blocked", "review"].map((s) => barShows(s as never, false)),
    ).toEqual([true, true, true, true]);
    expect(barShows("parked", false)).toBe(false);
    expect(barShows("done", false)).toBe(false);
  });

  it("shows a card that was just approved", () => {
    expect(barShows("done", true)).toBe(true);
  });
});

describe("syncOpenedReviews", () => {
  it("opens a card once when it reaches review", () => {
    const first = syncOpenedReviews([], { id: "a", status: "review" });
    expect(first).toEqual({ open: true, opened: ["a"] });
    expect(syncOpenedReviews(first.opened, { id: "a", status: "review" })).toEqual({
      open: false,
      opened: ["a"],
    });
  });

  it("opens again for a new review after the card left review", () => {
    const left = syncOpenedReviews(["a"], { id: "a", status: "in_progress" });
    expect(left).toEqual({ open: false, opened: [] });
    expect(syncOpenedReviews(left.opened, { id: "a", status: "review" }).open).toBe(true);
  });
});

describe("announcement", () => {
  const task = { title: "Check the graph" };
  it("speaks a move to review and to done", () => {
    expect(announcement("in_progress", { ...task, status: "review" })).toBe(
      "Task ready for review: Check the graph",
    );
    expect(announcement("review", { ...task, status: "done" })).toBe("Task done: Check the graph");
  });

  it("stays quiet for other moves", () => {
    expect(announcement("todo", { ...task, status: "in_progress" })).toBeNull();
    expect(announcement("review", { ...task, status: "review" })).toBeNull();
  });
});
