import { threadSearchMatchKey } from "@t3tools/client-runtime/state/thread-search";
import { useState } from "react";

import { useThreadSearch } from "../../state/queries";
import { useConnectedEnvironmentIds } from "../../state/environments";
import type { SidebarThreadSummary } from "../../types";
import {
  filterSidebarV2VisibleThreads,
  searchSidebarThreads,
  useRetainedValue,
} from "../Sidebar.logic";
import {
  orderSearchResults,
  SEARCH_PAGE_SIZE,
  searchDateGroup,
  searchRangeAfter,
  type SidebarSearchDateGroup,
  type SidebarSearchRange,
  type SidebarSearchSort,
} from "./SidebarSearchFilters.logic";

/** Chat search state: filters, paging, server matches and the ordered result list. */
export function useSidebarThreadSearch(
  threads: ReadonlyArray<SidebarThreadSummary>,
  threadSearchQuery: string,
  projectByKey: ReadonlyMap<string, { readonly title: string }>,
) {
  // Search ignores the project scope and other sidebar filters: it covers every chat.
  const searchableThreads = filterSidebarV2VisibleThreads(threads, null);
  const searchEnvironmentIds = useConnectedEnvironmentIds();
  const [searchRange, setSearchRange] = useState<SidebarSearchRange>("any");
  const [searchSort, setSearchSort] = useState<SidebarSearchSort>("newest");
  // Load more raises the limit. It starts over whenever the query or a filter changes.
  const searchContextKey = JSON.stringify([threadSearchQuery.trim(), searchRange, searchSort]);
  const [searchLimitState, setSearchLimitState] = useState({
    key: searchContextKey,
    limit: SEARCH_PAGE_SIZE,
  });
  const searchLimit =
    searchLimitState.key === searchContextKey ? searchLimitState.limit : SEARCH_PAGE_SIZE;
  const after = searchRangeAfter(searchRange, new Date());
  const searchFilters = {
    ...(after === undefined ? {} : { after }),
    sort: searchSort,
    limit: searchLimit,
  };
  // useThreadSearch owns the debounce and the two-character floor.
  const liveThreadSearch = useThreadSearch(searchEnvironmentIds, threadSearchQuery, searchFilters);
  const {
    matches: liveMatches,
    totalCount: liveTotalCount,
    isPending: isThreadSearchPending,
  } = liveThreadSearch;
  // Load more asks for a new key, so keep the last page on screen until the bigger one lands.
  // Both retained values compare by reference or value, so they are stable across renders.
  const matches =
    useRetainedValue(
      searchContextKey,
      liveMatches.length > 0 || !isThreadSearchPending ? liveMatches : null,
    ) ?? liveMatches;
  const totalCount =
    useRetainedValue(searchContextKey, isThreadSearchPending ? null : liveTotalCount) ??
    liveTotalCount;
  const threadSearchMatchByKey = new Map(
    matches.map((match) => [threadSearchMatchKey(match), match] as const),
  );
  const threadSearchResults = (() => {
    // Title matches have no message time, so the range applies to the thread's last activity.
    const inRange =
      after === undefined
        ? searchableThreads
        : searchableThreads.filter((thread) => (thread.updatedAt ?? thread.createdAt) >= after);
    const serverRankByKey = new Map([...threadSearchMatchByKey.keys()].map((key, i) => [key, i]));
    return orderSearchResults(
      searchSidebarThreads(
        inRange,
        threadSearchQuery,
        new Set(threadSearchMatchByKey.keys()),
        (thread) => projectByKey.get(`${thread.environmentId}:${thread.projectId}`)?.title,
      ),
      searchSort,
      (thread) => {
        const key = threadSearchMatchKey({
          environmentId: thread.environmentId,
          threadId: thread.id,
        });
        return {
          date:
            threadSearchMatchByKey.get(key)?.messageCreatedAt ??
            thread.updatedAt ??
            thread.createdAt,
          serverRank: serverRankByKey.get(key),
        };
      },
    );
  })();
  // Newest view only: a heading above the first result of each day bucket.
  const searchDateGroupByIndex = (() => {
    const headings = new Map<number, SidebarSearchDateGroup>();
    if (searchSort !== "newest") return headings;
    const now = new Date();
    let previous: SidebarSearchDateGroup | null = null;
    threadSearchResults.forEach((thread, index) => {
      const key = threadSearchMatchKey({
        environmentId: thread.environmentId,
        threadId: thread.id,
      });
      const group = searchDateGroup(
        threadSearchMatchByKey.get(key)?.messageCreatedAt ?? thread.updatedAt ?? thread.createdAt,
        now,
      );
      if (group !== previous) headings.set(index, group);
      previous = group;
    });
    return headings;
  })();
  return {
    searchRange,
    setSearchRange,
    searchSort,
    setSearchSort,
    matches,
    totalCount,
    isThreadSearchPending,
    threadSearchMatchByKey,
    threadSearchResults,
    searchDateGroupByIndex,
    showMore: () =>
      setSearchLimitState({ key: searchContextKey, limit: searchLimit + SEARCH_PAGE_SIZE }),
  };
}
