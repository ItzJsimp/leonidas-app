import { describe, expect, it } from "vite-plus/test";

import {
  orderSearchResults,
  searchDateGroup,
  searchRangeAfter,
} from "./SidebarSearchFilters.logic";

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

describe("searchDateGroup", () => {
  const now = new Date(2026, 11, 18, 15, 30);
  const group = (...args: [number, number, number, number?]) =>
    searchDateGroup(new Date(args[0], args[1], args[2], args[3] ?? 12).toISOString(), now);

  it("buckets by local day", () => {
    expect(group(2026, 11, 18, 0)).toBe("Today");
    expect(group(2026, 11, 17, 23)).toBe("Yesterday");
    expect(group(2026, 11, 11, 0)).toBe("Last 7 days");
    expect(group(2026, 11, 10, 23)).toBe("Earlier");
    expect(group(2026, 11, 19)).toBe("Today");
  });
});

describe("orderSearchResults", () => {
  const items = [
    { id: "title", date: "2026-12-01T00:00:00Z", serverRank: undefined },
    { id: "best", date: "2026-11-01T00:00:00Z", serverRank: 0 },
    { id: "recent", date: "2026-12-10T00:00:00Z", serverRank: 1 },
  ];
  const ids = (sort: "newest" | "relevance") =>
    orderSearchResults(items, sort, (item) => item).map((item) => item.id);

  it("puts the latest match first for newest", () => {
    expect(ids("newest")).toEqual(["recent", "title", "best"]);
  });

  it("keeps title-only hits first, then the server order, for relevance", () => {
    expect(ids("relevance")).toEqual(["title", "best", "recent"]);
  });
});
