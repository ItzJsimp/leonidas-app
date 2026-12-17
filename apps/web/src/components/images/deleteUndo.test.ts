import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import { groupByDay } from "./catalog.logic";
import { scheduleDelete } from "./deleteUndo";

afterEach(() => vi.useRealTimers());

describe("scheduleDelete", () => {
  it("deletes once after the wait", () => {
    vi.useFakeTimers();
    const run = vi.fn();
    scheduleDelete(run, 5000);
    vi.advanceTimersByTime(4999);
    expect(run).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(run).toHaveBeenCalledTimes(1);
  });

  it("does not delete after undo", () => {
    vi.useFakeTimers();
    const run = vi.fn();
    scheduleDelete(run, 5000).cancel();
    vi.advanceTimersByTime(10_000);
    expect(run).not.toHaveBeenCalled();
  });
});

describe("groupByDay", () => {
  it("names today and yesterday and sorts newest first", () => {
    const now = new Date(2026, 11, 16, 12).getTime();
    const at = (day: number, hour: number) => ({
      createdAt: new Date(2026, 11, day, hour).getTime(),
    });
    const groups = groupByDay([at(15, 9), at(16, 8), at(16, 11), at(10, 9)], now, "newest");
    expect(groups.map((g) => [g.label, g.items.length])).toEqual([
      ["Today", 2],
      ["Yesterday", 1],
      [expect.any(String), 1],
    ]);
    expect(groups[0]?.items[0]?.createdAt).toBe(at(16, 11).createdAt);
    expect(groupByDay([at(15, 9), at(16, 8)], now, "oldest")[0]?.label).toBe("Yesterday");
  });
});
