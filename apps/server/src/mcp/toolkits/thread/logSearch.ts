/** Most excerpts one call returns. With the excerpt cap this keeps a call near 1,000 tokens. */
export const LOG_SEARCH_MAX_MATCHES = 10;
export const LOG_SEARCH_EXCERPT_CHARS = 400;

export interface LogSearchMessage {
  readonly role: string;
  readonly text: string;
  readonly createdAt: string;
}

export interface LogSearchMatch {
  readonly role: string;
  readonly createdAt: string;
  readonly excerpt: string;
}

function excerptAround(flat: string, at: number, queryLength: number): string {
  const start = Math.max(0, at - Math.floor((LOG_SEARCH_EXCERPT_CHARS - queryLength) / 2));
  const piece = flat.slice(start, start + LOG_SEARCH_EXCERPT_CHARS);
  return `${start > 0 ? "..." : ""}${piece}${start + LOG_SEARCH_EXCERPT_CHARS < flat.length ? "..." : ""}`;
}

/** Roles searched: chat text, the agent's saved reasoning, and the deep notes of a handoff. */
const SEARCHED_ROLES: ReadonlySet<string> = new Set([
  "user",
  "assistant",
  "reasoning",
  "deep_notes",
]);

/** Newest-first case-insensitive text matches over messages, reasoning and deep notes. */
export function searchLog(
  messages: ReadonlyArray<LogSearchMessage>,
  query: string,
  limit: number = LOG_SEARCH_MAX_MATCHES,
): ReadonlyArray<LogSearchMatch> {
  const needle = query.trim().toLowerCase();
  if (needle === "") return [];
  const cap = Math.min(limit, LOG_SEARCH_MAX_MATCHES);
  const found: LogSearchMatch[] = [];
  for (const message of messages.toReversed()) {
    if (!SEARCHED_ROLES.has(message.role)) continue;
    const flat = message.text.replace(/\s+/g, " ").trim();
    const at = flat.toLowerCase().indexOf(needle);
    if (at === -1) continue;
    found.push({
      role: message.role,
      createdAt: message.createdAt,
      excerpt: excerptAround(flat, at, needle.length),
    });
    if (found.length >= cap) break;
  }
  return found;
}
