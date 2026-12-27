import { describe, expect, it } from "vite-plus/test";

import type { TaskView } from "./taskBoard.logic";
import {
  EMPTY_HISTORY,
  MAX_UNDO_STEPS,
  dropStep,
  editLabel,
  inversePatch,
  pushStep,
  takeRedo,
  takeUndo,
  type UndoHistory,
} from "./taskUndo.logic";

const task = (extra: Partial<TaskView> = {}) =>
  ({
    id: "t1",
    title: "Ship it",
    status: "todo",
    priority: "medium",
    due: null,
    labels: [],
    gates: [
      { item: 1, text: "A", done: false },
      { item: 2, text: "B", done: true },
      { item: 3, text: "C", done: false },
    ],
    updatedAt: 10,
    ...extra,
  }) as unknown as TaskView;

const step = (id: number) => ({ id, label: `step ${id}`, data: id });

describe("undo history", () => {
  it("applies, undoes and redoes in order, and a new step clears redo", () => {
    let history = pushStep(pushStep(EMPTY_HISTORY, step(1)), step(2));
    const undone = takeUndo(history);
    expect(undone.step?.id).toBe(2);
    history = undone.history;
    const redone = takeRedo(history);
    expect(redone.step?.id).toBe(2);
    history = pushStep(takeUndo(redone.history).history, step(3));
    expect(takeRedo(history).step).toBeNull();
    expect(history.past.map((s) => s.id)).toEqual([1, 3]);
  });

  it("steps back through three edits in reverse order", () => {
    let history: UndoHistory<number> = [1, 2, 3].reduce(
      (all, id) => pushStep(all, step(id)),
      EMPTY_HISTORY as UndoHistory<number>,
    );
    const seen: number[] = [];
    for (let i = 0; i < 4; i++) {
      const taken = takeUndo(history);
      history = taken.history;
      if (taken.step) seen.push(taken.step.id);
    }
    expect(seen).toEqual([3, 2, 1]);
  });

  it("keeps a bulk edit as one step", () => {
    const history = pushStep(pushStep(EMPTY_HISTORY, step(1)), {
      id: 2,
      label: "3 tasks set to done",
      data: 2,
    });
    const taken = takeUndo(history);
    expect(taken.step?.label).toBe("3 tasks set to done");
    expect(taken.history.past.map((s) => s.id)).toEqual([1]);
  });

  it("keeps the newest steps up to the limit", () => {
    let history: UndoHistory<number> = EMPTY_HISTORY;
    for (let i = 0; i < MAX_UNDO_STEPS + 5; i++) history = pushStep(history, step(i));
    expect(history.past).toHaveLength(MAX_UNDO_STEPS);
    expect(history.past[0]?.id).toBe(5);
    expect(takeUndo(EMPTY_HISTORY).step).toBeNull();
    expect(takeRedo(EMPTY_HISTORY).step).toBeNull();
  });

  it("undoes the step a toast names, and drops a step whose undo failed as stale", () => {
    const history = pushStep(pushStep(EMPTY_HISTORY, step(1)), step(2));
    const taken = takeUndo(history, 1);
    expect(taken.step?.id).toBe(1);
    expect(taken.history.past.map((s) => s.id)).toEqual([2]);
    // A stale undo moved the step to redo; dropping it leaves no way to overwrite the card.
    expect(dropStep(taken.history, 1).future).toEqual([]);
  });
});

describe("inversePatch", () => {
  it("puts back every field the patch changes", () => {
    expect(inversePatch(task(), { status: "done", due: "2026-12-30", labels: ["x"] })).toEqual({
      status: "todo",
      due: null,
      labels: [],
    });
  });

  it("reverses a tick and every Done-when edit", () => {
    expect(inversePatch(task(), { check: [{ item: 2, done: false }] })).toEqual({
      check: [{ item: 2, done: true }],
    });
    expect(inversePatch(task(), { gates: [{ op: "edit", item: 1, text: "Z" }] })).toEqual({
      gates: [{ op: "edit", item: 1, text: "A" }],
    });
    expect(inversePatch(task(), { gates: [{ op: "add", text: "D" }] })).toEqual({
      gates: [{ op: "remove", item: 4 }],
    });
    expect(inversePatch(task(), { gates: [{ op: "remove", item: 1 }] })).toEqual({
      gates: [
        { op: "add", text: "A" },
        { op: "move", item: 3, to: 1 },
      ],
    });
    expect(inversePatch(task(), { gates: [{ op: "move", item: 1, to: 3 }] })).toEqual({
      gates: [{ op: "move", item: 3, to: 1 }],
    });
  });

  it("returns null when nothing can be put back", () => {
    expect(inversePatch(task(), { note: "hi" })).toBeNull();
    expect(
      inversePatch(task(), {
        gates: [
          { op: "add", text: "D" },
          { op: "add", text: "E" },
        ],
      }),
    ).toBeNull();
  });
});

describe("editLabel", () => {
  it("names the edit for the toast", () => {
    expect(editLabel({ status: "review" })).toBe("Status set to In review");
    expect(editLabel({ priority: "high" })).toBe("Priority set to High");
    expect(editLabel({ title: "x" })).toBe("Title changed");
    expect(editLabel({ check: [{ item: 1, done: true }] })).toBe("Done when item ticked");
    expect(editLabel({ gates: [{ op: "add", text: "x" }] })).toBe("Done when list changed");
    expect(editLabel({ due: null, assignee: "me" })).toBe("Task changed");
  });
});

it("puts back a custom value, or clears one that was empty", () => {
  const before = { props: { x_a: "1" } } as unknown as TaskView;
  const patch = { props: { x_a: "2", x_b: ["C"] } };
  expect(inversePatch(before, patch)).toEqual({ props: { x_a: "1", x_b: null } });
  expect(editLabel(patch)).toBe("Property changed");
});
