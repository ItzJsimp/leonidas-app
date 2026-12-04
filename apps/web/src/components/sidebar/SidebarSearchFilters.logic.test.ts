import { describe, expect, it } from "vite-plus/test";

import { searchRangeAfter } from "./SidebarSearchFilters.logic";

describe("searchRangeAfter", () => {
  const now = new Date(2026, 11, 3, 15, 30);

  it("has no cutoff for any time", () => {
    expect(searchRangeAfter("any", now)).toBeUndefined();
  });

  it("starts at local midnight N days back so the request stays stable all day", () => {
    const week = new Date(searchRangeAfter("week", now)!);
    expect(week).toEqual(new Date(2026, 10, 26, 0, 0, 0, 0));
    expect(searchRangeAfter("week", new Date(2026, 11, 3, 23, 59))).toBe(week.toISOString());
    expect(new Date(searchRangeAfter("month", now)!)).toEqual(new Date(2026, 10, 3, 0, 0, 0, 0));
  });
});
