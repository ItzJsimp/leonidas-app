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

export type SidebarSearchSort = "newest" | "relevance";

export const SEARCH_PAGE_SIZE = 50;

export type SidebarSearchDateGroup = "Today" | "Yesterday" | "Last 7 days" | "Earlier";

/** Local-day bucket for a result date. A date in the future counts as today. */
export function searchDateGroup(iso: string, now: Date): SidebarSearchDateGroup {
  const startOfToday = new Date(now);
  startOfToday.setHours(0, 0, 0, 0);
  const daysAgo = (days: number) => {
    const day = new Date(startOfToday);
    day.setDate(day.getDate() - days);
    return day.getTime();
  };
  const time = Date.parse(iso);
  if (time >= startOfToday.getTime()) return "Today";
  if (time >= daysAgo(1)) return "Yesterday";
  if (time >= daysAgo(7)) return "Last 7 days";
  return "Earlier";
}

/**
 * Newest: latest match date first. Relevance: title-only hits first, then the
 * server's order. Both keep the incoming order for ties.
 */
export function orderSearchResults<T>(
  items: readonly T[],
  sort: SidebarSearchSort,
  info: (item: T) => { readonly date: string; readonly serverRank: number | undefined },
): T[] {
  const keyed = items.map((item, index) => ({ item, index, ...info(item) }));
  keyed.sort((a, b) =>
    sort === "newest"
      ? Date.parse(b.date) - Date.parse(a.date) || a.index - b.index
      : (a.serverRank ?? -1) - (b.serverRank ?? -1) || a.index - b.index,
  );
  return keyed.map((entry) => entry.item);
}
