import { describe, expect, it } from "vite-plus/test";

import {
  monthLabel,
  monthWeeks,
  shiftMonth,
  tasksByDay,
  todayIso,
  undatedTasks,
} from "./taskCalendar.logic";
import type { TaskView } from "./taskBoard.logic";

const task = (id: string, due: string | null): TaskView =>
  ({ id, due, status: "todo", section: "general" }) as unknown as TaskView;

describe("monthWeeks", () => {
  it("shows 5 weeks for December 2026, ending on Saturday 2 January", () => {
    const weeks = monthWeeks(2026, 11);
    expect(weeks).toHaveLength(5);
    expect(weeks[0]![0]!.iso).toBe("2026-11-29");
    expect(weeks[4]![6]!.iso).toBe("2027-01-02");
    // The last week holds Dec 27 to 31, which the first design dropped.
    expect(weeks[4]!.filter((day) => day.inMonth).map((day) => day.day)).toEqual([
      27, 28, 29, 30, 31,
    ]);
  });

  it("shows 6 weeks when the month needs them", () => {
    // May 2026 starts on a Friday and has 31 days: 5 + 31 = 36 cells.
    expect(monthWeeks(2026, 4)).toHaveLength(6);
  });

  it("shows 4 weeks only when February starts on Sunday and has 28 days", () => {
    expect(monthWeeks(2026, 1)).toHaveLength(4);
  });

  it("marks days outside the month", () => {
    const weeks = monthWeeks(2026, 11);
    expect(weeks[0]!.filter((day) => !day.inMonth)).toHaveLength(2);
    expect(weeks.flat().filter((day) => day.inMonth)).toHaveLength(31);
  });
});

describe("shiftMonth", () => {
  it("rolls over the year in both directions", () => {
    expect(shiftMonth(2026, 11, 1)).toEqual({ year: 2027, month: 0 });
    expect(shiftMonth(2026, 0, -1)).toEqual({ year: 2025, month: 11 });
    expect(shiftMonth(2026, 5, 0)).toEqual({ year: 2026, month: 5 });
  });
});

describe("labels and today", () => {
  it("names the month", () => {
    expect(monthLabel(2026, 11)).toBe("December 2026");
  });

  it("reads today in the viewer's calendar", () => {
    const noon = new Date(2026, 11, 11, 12, 0, 0).getTime();
    expect(todayIso(noon)).toBe("2026-12-11");
  });
});

describe("task buckets", () => {
  const tasks = [
    task("a", "2026-12-11"),
    task("b", null),
    task("c", "2026-12-11"),
    task("d", "2026-12-30"),
  ];

  it("groups dated tasks by day in input order", () => {
    const byDay = tasksByDay(tasks);
    expect(byDay.get("2026-12-11")?.map((item) => item.id)).toEqual(["a", "c"]);
    expect(byDay.get("2026-12-30")?.map((item) => item.id)).toEqual(["d"]);
    expect(byDay.has("2026-12-12")).toBe(false);
  });

  it("puts tasks with no due date in the tray", () => {
    expect(undatedTasks(tasks).map((item) => item.id)).toEqual(["b"]);
  });
});
