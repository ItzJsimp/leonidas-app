interface ThreadSearchTextPart {
  readonly text: string;
  readonly highlighted: boolean;
  readonly start: number;
}

function foldThreadSearchCase(text: string): string {
  const lowered = text.toLowerCase().replace(/ς/g, "σ");
  if (lowered.length === text.length) return lowered;

  let folded = "";
  for (const character of text) {
    const loweredCharacter = character.toLowerCase().replace(/ς/g, "σ");
    folded += loweredCharacter.length === character.length ? loweredCharacter : character;
  }
  return folded;
}

function scanThreadSearchOccurrences(text: string, query: string, offsets?: number[]): number {
  if (text.length === 0 || query.length === 0) return 0;

  const foldedText = foldThreadSearchCase(text);
  const foldedQuery = foldThreadSearchCase(query);
  let count = 0;
  let cursor = 0;

  while (cursor <= foldedText.length - foldedQuery.length) {
    const offset = foldedText.indexOf(foldedQuery, cursor);
    if (offset === -1) break;
    offsets?.push(offset);
    count += 1;
    cursor = offset + foldedQuery.length;
  }
  return count;
}

export function countThreadSearchOccurrences(text: string, query: string): number {
  return scanThreadSearchOccurrences(text, query);
}

export function findThreadSearchOccurrences(text: string, query: string): number[] {
  const offsets: number[] = [];
  scanThreadSearchOccurrences(text, query, offsets);
  return offsets;
}

export function splitThreadSearchText(text: string, query: string): ThreadSearchTextPart[] {
  const normalizedQuery = query.trim();
  if (normalizedQuery.length === 0) {
    return [{ text, highlighted: false, start: 0 }];
  }

  const parts: ThreadSearchTextPart[] = [];
  let cursor = 0;
  for (const offset of findThreadSearchOccurrences(text, normalizedQuery)) {
    if (offset > cursor) {
      parts.push({ text: text.slice(cursor, offset), highlighted: false, start: cursor });
    }
    parts.push({
      text: text.slice(offset, offset + normalizedQuery.length),
      highlighted: true,
      start: offset,
    });
    cursor = offset + normalizedQuery.length;
  }
  if (cursor < text.length) {
    parts.push({ text: text.slice(cursor), highlighted: false, start: cursor });
  }
  return parts;
}

export interface ThreadSearchTerm {
  readonly text: string;
  readonly negated: boolean;
}

const THREAD_SEARCH_TERM_PATTERN = /(-?)"([^"]*)"|(-?)(\S+)/g;

/**
 * Splits a search into terms: words, "quoted phrases" and -excluded terms. All
 * terms must match, in any order. A search with no positive term (for example
 * `-foo`) is read as one literal term so the user still gets results.
 */
export function parseThreadSearch(query: string): ThreadSearchTerm[] {
  const terms: ThreadSearchTerm[] = [];
  for (const match of query.matchAll(THREAD_SEARCH_TERM_PATTERN)) {
    const negated = (match[1] ?? match[3]) === "-";
    const text = (match[2] ?? match[4] ?? "").replaceAll('"', "").replace(/\s+/g, " ").trim();
    if (text.length > 0) terms.push({ text, negated });
  }
  if (terms.some((term) => !term.negated)) return terms;
  const literal = query.replaceAll('"', "").replace(/\s+/g, " ").trim();
  return literal.length > 0 ? [{ text: literal, negated: false }] : [];
}

/** True when the text has every wanted term and none of the excluded ones. */
export function matchesThreadSearch(text: string, terms: readonly ThreadSearchTerm[]): boolean {
  return (
    terms.length > 0 &&
    terms.every((term) => countThreadSearchOccurrences(text, term.text) > 0 !== term.negated)
  );
}

/**
 * Where every wanted term of a search sits in the text, as [start, end) ranges in order.
 * Overlapping hits merge. The find bar counts and highlights with this one rule.
 */
export function findThreadSearchRanges(
  text: string,
  query: string,
): ReadonlyArray<readonly [number, number]> {
  const found = parseThreadSearch(query)
    .filter((term) => !term.negated)
    .flatMap((term) =>
      findThreadSearchOccurrences(text, term.text).map(
        (offset) => [offset, offset + term.text.length] as const,
      ),
    )
    .toSorted((left, right) => left[0] - right[0] || right[1] - left[1]);
  const merged: Array<readonly [number, number]> = [];
  for (const range of found) {
    const last = merged.at(-1);
    if (last && range[0] < last[1]) {
      if (range[1] > last[1]) merged[merged.length - 1] = [last[0], range[1]];
    } else {
      merged.push(range);
    }
  }
  return merged;
}

/** Like splitThreadSearchText, but highlights every wanted term in the search. */
export function splitThreadSearchTerms(text: string, query: string): ThreadSearchTextPart[] {
  const ranges = findThreadSearchRanges(text, query);
  const parts: ThreadSearchTextPart[] = [];
  let cursor = 0;
  for (const [start, end] of ranges) {
    if (end <= cursor) continue;
    const from = Math.max(start, cursor);
    if (from > cursor) {
      parts.push({ text: text.slice(cursor, from), highlighted: false, start: cursor });
    }
    parts.push({ text: text.slice(from, end), highlighted: true, start: from });
    cursor = end;
  }
  if (cursor < text.length) {
    parts.push({ text: text.slice(cursor), highlighted: false, start: cursor });
  }
  return parts.length > 0 ? parts : [{ text, highlighted: false, start: 0 }];
}

/**
 * The one rule the sidebar and the command palette share to decide if a chat
 * matches a search. Words may match in different fields; a quoted phrase must sit in one
 * field. A chat the server found by message text (`hasContentMatch`) matches too, unless one
 * of its fields has an excluded word.
 */
export function matchesThreadSearchFields(
  fields: readonly string[],
  terms: readonly ThreadSearchTerm[],
  hasContentMatch = false,
): boolean {
  const text = fields.join("\n");
  const hasExcluded = terms.some(
    (term) => term.negated && countThreadSearchOccurrences(text, term.text) > 0,
  );
  if (hasExcluded) return false;
  return hasContentMatch || matchesThreadSearch(text, terms);
}

/** How many matching messages a result row does not show (it shows the best one, a second and a third). */
export function threadSearchMoreCount(match: {
  readonly matchCount?: number | undefined;
  readonly secondMatch?: unknown;
  readonly thirdMatch?: unknown;
}): number {
  const shown = 1 + (match.secondMatch ? 1 : 0) + (match.thirdMatch ? 1 : 0);
  return Math.max(0, (match.matchCount ?? 1) - shown);
}
