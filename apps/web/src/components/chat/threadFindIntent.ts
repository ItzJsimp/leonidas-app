/** A search result click leaves one wish here; the opened thread picks it up and opens its find bar. */
const THREAD_FIND_INTENT_TTL_MS = 10_000;

interface ThreadFindIntent {
  readonly threadKey: string;
  readonly query: string;
  readonly entryId: string | undefined;
  readonly queuedAt: number;
}

let pending: ThreadFindIntent | null = null;

/** A snippet click queues its own message first; the row click that follows must not replace it. */
export function queueThreadFind(
  threadKey: string,
  query: string,
  entryId: string | undefined,
  keepQueued = false,
): void {
  const trimmed = query.trim();
  if (trimmed.length === 0) return;
  const now = Date.now();
  if (
    keepQueued &&
    pending?.threadKey === threadKey &&
    now - pending.queuedAt < THREAD_FIND_INTENT_TTL_MS
  ) {
    return;
  }
  pending = { threadKey, query: trimmed, entryId, queuedAt: now };
}

export function takeThreadFind(threadKey: string): ThreadFindIntent | null {
  const intent = pending;
  if (!intent || intent.threadKey !== threadKey) return null;
  pending = null;
  return Date.now() - intent.queuedAt < THREAD_FIND_INTENT_TTL_MS ? intent : null;
}
