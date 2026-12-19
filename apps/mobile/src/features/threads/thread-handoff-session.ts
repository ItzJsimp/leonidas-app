export interface HandoffSessionItem {
  readonly id: string;
  readonly type: string;
  readonly strategy?: string;
}

export interface HandoffSessionPosition {
  /** Session number the chat continued from (N - 1 in "N of M"). */
  readonly fromSession: number;
  readonly totalSessions: number;
}

/** "Continued from session {N-1} of {M}": N = 1 + brief handoffs up to this one, M = 1 + all. */
export function resolveHandoffSessionPosition(
  items: ReadonlyArray<HandoffSessionItem>,
  itemId: string,
): HandoffSessionPosition {
  let upToThis = 0;
  let total = 0;
  let reached = false;
  for (const item of items) {
    if (item.type !== "handoff" || item.strategy !== "agent_brief") continue;
    total += 1;
    if (!reached) upToThis += 1;
    if (item.id === itemId) reached = true;
  }
  return { fromSession: upToThis, totalSessions: total + 1 };
}

/** 999 -> "999", 9400 -> "9.4k", 312000 -> "312k", 1200000 -> "1.2M". */
export function formatHandoffTokens(tokens: number): string {
  const compact = (value: number, suffix: string) => {
    const rounded = value >= 100 ? Math.round(value) : Math.round(value * 10) / 10;
    return `${rounded}${suffix}`;
  };
  if (tokens >= 1_000_000) return compact(tokens / 1_000_000, "M");
  if (tokens >= 1_000) return compact(tokens / 1_000, "k");
  return String(Math.max(0, Math.round(tokens)));
}
