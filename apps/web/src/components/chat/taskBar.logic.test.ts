import { describe, expect, it } from "vite-plus/test";

import { announcement, barShows, barText } from "./taskBar.logic";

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

describe("barText", () => {
  const gate = (item: number, done: boolean) => ({ item, text: `step ${item}`, done });
  const card = { title: "Wire the button", gates: [gate(1, true), gate(2, false), gate(3, false)] };

  it("shows the current gate while the chat works", () => {
    expect(barText(card, true)).toBe("Gate 2 of 3: step 2");
  });
  it("moves to the next gate when one is ticked", () => {
    const ticked = { ...card, gates: [gate(1, true), gate(2, true), gate(3, false)] };
    expect(barText(ticked, true)).toBe("Gate 3 of 3: step 3");
  });
  it("keeps the title when the chat is idle, the card has no gates or every gate is done", () => {
    expect(barText(card, false)).toBe("Wire the button");
    expect(barText({ title: "Wire the button" }, true)).toBe("Wire the button");
    expect(barText({ ...card, gates: [gate(1, true)] }, true)).toBe("Wire the button");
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
