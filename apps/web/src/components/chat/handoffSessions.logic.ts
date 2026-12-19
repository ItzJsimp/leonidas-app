/**
 * Session numbering and folding for agent-brief handoffs.
 * A long chat can hand off many times. Each handoff starts a new session.
 */

export interface HandoffSessionEntry {
  readonly id: string;
  /** True for a `handoff` item with strategy `agent_brief`. */
  readonly isBriefHandoff: boolean;
}

export interface HandoffSessions {
  /** M: 1 plus the number of brief handoffs in the thread. */
  readonly total: number;
  /** N for each brief handoff id: 1 plus the count up to and including it. */
  readonly sessionByHandoffId: ReadonlyMap<string, number>;
  /** Index of the newest brief handoff, or -1 when the thread has none. */
  readonly newestHandoffIndex: number;
}

export function deriveHandoffSessions(
  entries: ReadonlyArray<HandoffSessionEntry>,
): HandoffSessions {
  const sessionByHandoffId = new Map<string, number>();
  let newestHandoffIndex = -1;
  entries.forEach((entry, index) => {
    if (!entry.isBriefHandoff) return;
    sessionByHandoffId.set(entry.id, sessionByHandoffId.size + 2);
    newestHandoffIndex = index;
  });
  return { total: sessionByHandoffId.size + 1, sessionByHandoffId, newestHandoffIndex };
}

/**
 * Entries before the newest brief handoff fold behind its card.
 * Returns the entries to draw and how many are hidden.
 */
export function foldBeforeNewestHandoff<T>(
  entries: ReadonlyArray<T>,
  sessions: HandoffSessions,
  showPrevious: boolean,
): { readonly visible: ReadonlyArray<T>; readonly hiddenCount: number } {
  if (showPrevious || sessions.newestHandoffIndex <= 0) {
    return { visible: entries, hiddenCount: 0 };
  }
  return {
    visible: entries.slice(sessions.newestHandoffIndex),
    hiddenCount: sessions.newestHandoffIndex,
  };
}

/** "Session 3 of 3" for the header pill. Null until the chat has handed off. */
export function sessionPillLabel(total: number): string | null {
  return total >= 2 ? `Session ${total} of ${total}` : null;
}

/** "handed off at 3:42 PM" time, 12-hour. */
export function formatHandoffTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", hour12: true });
}

/** "312k to 9.4k tokens": the brief count keeps one decimal under 10k. */
export function formatBriefTokens(tokens: number): string {
  if (tokens >= 1_000_000) return `${(tokens / 1_000_000).toFixed(1)}M`;
  if (tokens >= 10_000) return `${Math.round(tokens / 1_000)}k`;
  if (tokens >= 1_000) return `${(tokens / 1_000).toFixed(1)}k`;
  return String(tokens);
}
