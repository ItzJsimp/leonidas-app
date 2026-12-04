export type SidebarSearchRange = "any" | "week" | "month";

const SEARCH_RANGE_DAYS = { week: 7, month: 30 } as const;

/**
 * Start of the local day N days back, as an ISO time. It only changes at
 * midnight, so the search request stays the same while the user types.
 */
export function searchRangeAfter(range: SidebarSearchRange, now: Date): string | undefined {
  if (range === "any") return undefined;
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  start.setDate(start.getDate() - SEARCH_RANGE_DAYS[range]);
  return start.toISOString();
}
