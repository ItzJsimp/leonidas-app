import { matchesThreadSearchFields, parseThreadSearch } from "@t3tools/shared/threadSearch";

export interface CommandPaletteItem {
  readonly key: string;
  readonly kind: "action" | "project" | "thread";
  readonly title: string;
  readonly detail?: string;
  readonly searchTerms: ReadonlyArray<string>;
  /** Chats only: the fields the shared chat search rule matches against. */
  readonly threadMatchFields?: ReadonlyArray<string>;
  readonly run: () => void;
}

export function filterCommandPaletteItems(
  items: ReadonlyArray<CommandPaletteItem>,
  query: string,
  matchedThreadKeys: ReadonlySet<string>,
) {
  const actionsOnly = query.startsWith(">");
  const normalized = (actionsOnly ? query.slice(1) : query).trim().toLocaleLowerCase();
  const tokens = normalized.split(/\s+/);
  const searchTerms = parseThreadSearch(actionsOnly ? query.slice(1) : query);
  return items
    .flatMap((item, index) => {
      if (actionsOnly && item.kind !== "action") return [];
      if (!normalized) return item.kind === "project" ? [] : [{ item, rank: 0, index }];
      const title = item.title.toLocaleLowerCase();
      const haystack = [title, ...item.searchTerms].join(" ").toLocaleLowerCase();
      // Chats use the rule the web uses, so a search finds the same chats on every surface.
      const matches =
        item.kind === "thread" && item.threadMatchFields !== undefined
          ? matchesThreadSearchFields(
              item.threadMatchFields,
              searchTerms,
              matchedThreadKeys.has(item.key),
            )
          : tokens.every((token) => haystack.includes(token)) ||
            (item.kind === "thread" && matchedThreadKeys.has(item.key));
      if (!matches) return [];
      const rank =
        title === normalized
          ? 3
          : title.startsWith(normalized)
            ? 2
            : title.includes(normalized)
              ? 1
              : 0;
      return [{ item, rank, index }];
    })
    .sort((left, right) => right.rank - left.rank || left.index - right.index)
    .map(({ item }) => item);
}

export function nextPaletteIndex(index: number, direction: -1 | 1, count: number) {
  return count === 0 ? 0 : (index + direction + count) % count;
}
