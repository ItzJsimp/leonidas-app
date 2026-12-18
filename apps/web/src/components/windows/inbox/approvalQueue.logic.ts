import type { SubagentSpawnApproval } from "@t3tools/contracts";

import { isEventRead, type MergedFeedEvent } from "../../twoState/railFeed";
import { eventKind, linkedThreadId } from "./inbox.logic";

type Marks = Parameters<typeof isEventRead>[1];

export type QueueKind = "approval" | "question" | "review" | "failed";
export type QueueFilter = "all" | QueueKind;
export type QueueSource = "thread" | "subagent" | "feed";

export const QUEUE_FILTERS: ReadonlyArray<{ readonly id: QueueFilter; readonly label: string }> = [
  { id: "all", label: "All" },
  { id: "approval", label: "Approvals" },
  { id: "question", label: "Questions" },
  { id: "review", label: "Review" },
  { id: "failed", label: "Failed" },
];

/** Most `Cleared today` rows kept for the session. */
export const CLEARED_TODAY_LIMIT = 20;

/** Lower rank sorts first. */
const KIND_RANK: Record<QueueKind, number> = { approval: 0, question: 1, failed: 2, review: 3 };

/** The fields of a thread shell the queue reads. */
export interface QueueThread {
  readonly id: string;
  readonly environmentId: string;
  readonly title: string;
  readonly archivedAt: string | null;
  readonly hasPendingApprovals: boolean;
  readonly hasPendingUserInput: boolean;
  readonly updatedAt: string;
  readonly lastActivityAt?: string | null;
}

export interface QueueItem {
  readonly id: string;
  readonly kind: QueueKind;
  readonly source: QueueSource;
  readonly title: string;
  readonly threadId: string | null;
  readonly environmentId: string | null;
  readonly threadTitle: string | null;
  /** Epoch milliseconds, for sorting and the age label. */
  readonly at: number;
  readonly spawn?: SubagentSpawnApproval;
  readonly event?: MergedFeedEvent;
}

export interface QueueInput {
  readonly threads: ReadonlyArray<QueueThread>;
  readonly spawnApprovals: ReadonlyArray<SubagentSpawnApproval>;
  readonly events: ReadonlyArray<MergedFeedEvent>;
  readonly marks: Marks;
}

const toMs = (value: string | null | undefined): number => {
  const parsed = value ? Date.parse(value) : Number.NaN;
  return Number.isFinite(parsed) ? parsed : 0;
};

/** The queue kind a feed event maps to, or null when it is not actionable. */
function feedQueueKind(event: MergedFeedEvent): QueueKind | null {
  const kind = eventKind(event);
  const type = event.type.toLowerCase();
  if (kind === "failed") return "failed";
  if (kind === "approval") return "approval";
  // A finished run that also needs you is a review, not a question.
  if (kind === "finished" || (kind === "input" && /(finished|completed|done)$/.test(type))) {
    return "review";
  }
  if (kind === "input") return "question";
  if (kind === "limit") return event.level === "info" ? null : "review";
  return null;
}

/**
 * One list from three sources: chats that wait for an answer, subagent spawns that wait for a
 * yes, and unread alerts. An alert is dropped when a live chat request already covers it.
 */
export function buildQueueItems(input: QueueInput): QueueItem[] {
  const items: QueueItem[] = [];
  const liveKeys = new Set<string>();
  const titles = new Map<string, string>();
  for (const thread of input.threads) titles.set(thread.id, thread.title);

  for (const thread of input.threads) {
    if (thread.archivedAt !== null) continue;
    const at = toMs(thread.lastActivityAt ?? thread.updatedAt);
    if (thread.hasPendingApprovals) {
      liveKeys.add(`${thread.id}:approval`);
      items.push({
        id: `thread:${thread.id}:approval`,
        kind: "approval",
        source: "thread",
        title: "Approval needed",
        threadId: thread.id,
        environmentId: thread.environmentId,
        threadTitle: thread.title,
        at,
      });
    }
    if (thread.hasPendingUserInput) {
      liveKeys.add(`${thread.id}:question`);
      items.push({
        id: `thread:${thread.id}:question`,
        kind: "question",
        source: "thread",
        title: "Question for you",
        threadId: thread.id,
        environmentId: thread.environmentId,
        threadTitle: thread.title,
        at,
      });
    }
  }

  for (const spawn of input.spawnApprovals) {
    liveKeys.add(`${spawn.threadId}:approval`);
    items.push({
      id: `spawn:${spawn.id}`,
      kind: "approval",
      source: "subagent",
      title: `Start subagent ${spawn.subagent}`,
      threadId: spawn.threadId,
      environmentId: null,
      threadTitle: spawn.threadTitle || titles.get(spawn.threadId) || null,
      at: toMs(spawn.requestedAt),
      spawn,
    });
  }

  for (const event of input.events) {
    if (isEventRead(event, input.marks)) continue;
    const kind = feedQueueKind(event);
    if (kind === null) continue;
    const threadId = linkedThreadId(event);
    if (threadId !== null && liveKeys.has(`${threadId}:${kind}`)) continue;
    items.push({
      id: `feed:${event.id}`,
      kind,
      source: "feed",
      title: event.title,
      threadId,
      environmentId: null,
      threadTitle: threadId ? (titles.get(threadId) ?? null) : null,
      at: toMs(event.ts),
      event,
    });
  }

  return sortQueue(items);
}

/** Approvals, then questions, failures and reviews. Newest first inside each kind. */
function sortQueue(items: ReadonlyArray<QueueItem>): QueueItem[] {
  return items.toSorted((a, b) => KIND_RANK[a.kind] - KIND_RANK[b.kind] || b.at - a.at);
}

export function filterQueue(items: ReadonlyArray<QueueItem>, filter: QueueFilter): QueueItem[] {
  return filter === "all" ? [...items] : items.filter((item) => item.kind === filter);
}

export function queueCounts(items: ReadonlyArray<QueueItem>): Record<QueueFilter, number> {
  const counts: Record<QueueFilter, number> = {
    all: items.length,
    approval: 0,
    question: 0,
    review: 0,
    failed: 0,
  };
  for (const item of items) counts[item.kind] += 1;
  return counts;
}

/** Distinct chats behind the queue, for "N waiting across M chats". */
export function queueChatCount(items: ReadonlyArray<QueueItem>): number {
  return new Set(items.map((item) => item.threadId ?? item.id)).size;
}

/** The index a key moves to, or null when the key does nothing. */
export function nextQueueIndex(key: string, index: number, count: number): number | null {
  if (count === 0) return null;
  if (key === "j" || key === "ArrowDown") return Math.min(index + 1, count - 1);
  if (key === "k" || key === "ArrowUp") return Math.max(index - 1, 0);
  if (key === "Home") return 0;
  if (key === "End") return count - 1;
  return null;
}

/** Skip moves an item to the end of the session order. The item stays in the queue. */
export function skipToEnd<T extends { readonly id: string }>(
  items: ReadonlyArray<T>,
  id: string,
): T[] {
  const target = items.find((item) => item.id === id);
  if (!target) return [...items];
  return [...items.filter((item) => item.id !== id), target];
}

/** Applies the session skip order on top of the sorted list. */
export function applySkipOrder<T extends { readonly id: string }>(
  items: ReadonlyArray<T>,
  skipped: ReadonlyArray<string>,
): T[] {
  let ordered = [...items];
  for (const id of skipped) ordered = skipToEnd(ordered, id);
  return ordered;
}

/** The selection after the list changes: keep it, else stay near the old position. */
export function reconcileSelection(
  items: ReadonlyArray<{ readonly id: string }>,
  selectedId: string | undefined,
  lastIndex: number,
): string | undefined {
  if (items.length === 0) return undefined;
  if (selectedId && items.some((item) => item.id === selectedId)) return selectedId;
  return items[Math.min(Math.max(lastIndex, 0), items.length - 1)]?.id;
}

export interface ClearedEntry {
  readonly id: string;
  readonly label: string;
  readonly at: number;
}

/** Newest first, never more than CLEARED_TODAY_LIMIT rows. A repeated id keeps one row. */
export function pushCleared(
  history: ReadonlyArray<ClearedEntry>,
  entry: ClearedEntry,
): ClearedEntry[] {
  return [entry, ...history.filter((existing) => existing.id !== entry.id)].slice(
    0,
    CLEARED_TODAY_LIMIT,
  );
}

/** Compact age: "now", "2m", "3h", "4d". */
export function queueAge(at: number, now: number): string {
  const minutes = Math.max(0, Math.floor((now - at) / 60_000));
  if (minutes < 1) return "now";
  if (minutes < 60) return `${minutes}m`;
  if (minutes < 60 * 24) return `${Math.floor(minutes / 60)}h`;
  return `${Math.floor(minutes / (60 * 24))}d`;
}
