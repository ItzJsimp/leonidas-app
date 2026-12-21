import type { OrchestrationV2ThreadProjection } from "@t3tools/contracts";
import { COMPACTION_SUGGESTION_MIN_TOKENS } from "@t3tools/shared/claudeCompaction";
import { derivePendingBackgroundWork } from "@t3tools/shared/orchestrationV2PendingBackgroundWork";
import * as DateTime from "effect/DateTime";

import { isHandoffBriefMessageId } from "./ThreadHandoff.ts";

// Claude Code's idleCompaction defaults to 200K and won't go below 100K. Below
// that a cold re-read is cheap, so compacting mostly loses context for little
// saving.
const MIN_CONTEXT_TOKENS = COMPACTION_SUGGESTION_MIN_TOKENS;
// Start this long before the cache expires: enough for the session to resume
// and send the compaction while the cache is still warm.
const LEAD_MS = 2 * 60_000;

/** A retro needs a rich context to read, so it starts at 200K, above compaction's floor. */
const RETRO_MIN_TOKENS = 200_000;
/** The retro turn sent into the chat. Never retro a retro. */
export const RETRO_COMMAND = "/auto-retro";
// A retro runs for minutes, so it starts well before the cache expires.
const RETRO_LEAD_MS = 10 * 60_000;
// A 5-minute cache would fire the retro right after every run, so require a long cache.
const RETRO_MIN_TTL_MS = 30 * 60_000;

export interface IdleWindowOptions {
  readonly minTokens: number;
  /** The server's own turn: a thread whose latest message is this gets no second one. */
  readonly skipText: string;
  readonly leadMs: number;
  /** Shortest cache lifetime, from the last run's end, that makes the window worth using. */
  readonly minTtlMs: number;
}

const COMPACTION_WINDOW: IdleWindowOptions = {
  minTokens: MIN_CONTEXT_TOKENS,
  skipText: "/compact",
  leadMs: LEAD_MS,
  minTtlMs: 0,
};

export const RETRO_WINDOW: IdleWindowOptions = {
  minTokens: RETRO_MIN_TOKENS,
  skipText: RETRO_COMMAND,
  leadMs: RETRO_LEAD_MS,
  minTtlMs: RETRO_MIN_TTL_MS,
};

export type IdleCompactionRecords = Pick<
  OrchestrationV2ThreadProjection,
  | "thread"
  | "runs"
  | "messages"
  | "providerThreads"
  | "providerTurns"
  | "runtimeRequests"
  | "turnItems"
  | "contextTransfers"
>;

/**
 * When an idle Claude thread should compact (or, with `RETRO_WINDOW`, run a
 * retro), or null when it should not. The
 * window ends when the prompt cache of Claude's last request expires (1h on
 * subscriptions, 5m on API keys); compacting after that pays a full uncached
 * read.
 */
export function idleCompactionWindow(
  {
    thread,
    runs,
    messages,
    providerThreads,
    providerTurns,
    runtimeRequests,
    turnItems,
    contextTransfers,
  }: IdleCompactionRecords,
  nowMs: number,
  { minTokens, skipText, leadMs, minTtlMs }: IdleWindowOptions = COMPACTION_WINDOW,
): {
  readonly runId: (typeof runs)[number]["id"];
  readonly startMs: number;
  readonly endMs: number;
} | null {
  if (thread.deletedAt !== null || thread.archivedAt !== null) return null;
  if (thread.settledAt !== null || thread.settledOverride === "settled") return null;
  if (thread.snoozedUntil != null && DateTime.toEpochMillis(thread.snoozedUntil) > nowMs)
    return null;
  if (thread.lineage.relationshipToParent === "subagent") return null;
  // Keep-warm means the user wants the full context kept, so never compact it.
  if (thread.keepWarmUntil != null && DateTime.toEpochMillis(thread.keepWarmUntil) > nowMs)
    return null;
  const latestRun = runs.reduce<(typeof runs)[number] | null>(
    (latest, run) => (latest === null || run.ordinal > latest.ordinal ? run : latest),
    null,
  );
  if (latestRun?.status !== "completed" || latestRun.completedAt === null) return null;
  const message = messages.find((candidate) => candidate.id === latestRun.userMessageId);
  // Never repeat the server's own turn, so one idle spell acts at most once.
  if (message === undefined || message.text.trim().toLowerCase() === skipText) return null;
  if (
    runtimeRequests.some((request) => request.status === "pending") ||
    // A pending merge-back belongs to the user's next message.
    contextTransfers.some(
      (transfer) =>
        transfer.type === "merge_back" &&
        transfer.targetThreadId === thread.id &&
        transfer.status === "pending",
    ) ||
    // Background work reports into the next turn; compaction would swallow it.
    derivePendingBackgroundWork({
      latestRun,
      runs,
      providerThreads,
      turnItems,
      activeProviderThreadId: thread.activeProviderThreadId,
    }).length > 0
  )
    return null;
  const providerThread = providerThreads.find(
    (candidate) => candidate.id === thread.activeProviderThreadId,
  );
  // The thread's current selection receives the /compact, so it must still be this Claude session.
  if (
    providerThread?.driver !== "claudeAgent" ||
    providerThread.id !== latestRun.providerThreadId ||
    providerThread.providerInstanceId !== thread.providerInstanceId ||
    latestRun.providerInstanceId !== thread.providerInstanceId
  )
    return null;
  const usages = providerTurns
    .filter((turn) => turn.providerThreadId === providerThread.id && turn.tokenUsage !== undefined)
    .map((turn) => turn.tokenUsage!)
    .toSorted((left, right) => Date.parse(right.updatedAt) - Date.parse(left.updatedAt));
  if ((usages[0]?.usedTokens ?? 0) < minTokens) return null;
  // A request served fully from cache creates no cache entry and reports no
  // TTL, but it still refreshes the cache. Treat it as unknown and skip.
  const expiresAt = usages[0]?.promptCacheExpiresAt;
  const endMs = expiresAt === undefined ? Number.NaN : Date.parse(expiresAt);
  if (!Number.isFinite(endMs) || nowMs >= endMs) return null;
  if (endMs - DateTime.toEpochMillis(latestRun.completedAt) < minTtlMs) return null;
  return { runId: latestRun.id, startMs: endMs - leadMs, endMs };
}

// A retro runs for minutes, so an archive that finds less cache than this archives at once.
const ARCHIVE_RETRO_MIN_REMAINING_MS = 5 * 60_000;

/**
 * Whether archiving this thread should offer a retro first: a Claude chat of any
 * size whose prompt cache stays warm long enough. Settled, snoozed and
 * keep-warm chats count, because the user archives those too.
 */
export function archiveRetroDue(records: IdleCompactionRecords, nowMs: number): boolean {
  const window = idleCompactionWindow(
    {
      ...records,
      thread: {
        ...records.thread,
        settledAt: null,
        settledOverride: null,
        snoozedUntil: null,
        keepWarmUntil: null,
      },
    },
    nowMs,
    { ...RETRO_WINDOW, minTokens: 0, leadMs: 0, minTtlMs: 0 },
  );
  return window !== null && window.endMs - nowMs >= ARCHIVE_RETRO_MIN_REMAINING_MS;
}

/** Early save: a warm-cache brief turn for a chat whose context is at least this full. */
const EARLY_SAVE_MIN_CONTEXT_USE = 0.45;
/** Auto handoff: a finished run leaves a context at least this full. */
export const AUTO_HANDOFF_MIN_CONTEXT_USE = 0.55;
const EARLY_SAVE_LEAD_MS = 5 * 60_000;
const EARLY_SAVE_WINDOW: IdleWindowOptions = {
  minTokens: 0,
  skipText: "",
  leadMs: EARLY_SAVE_LEAD_MS,
  minTtlMs: 0,
};

/** Share of the context window the active session uses, or 0 when the window size is unknown. */
export function contextUse({
  thread,
  providerTurns,
}: Pick<IdleCompactionRecords, "thread" | "providerTurns">): number {
  const usage = providerTurns
    .filter(
      (turn) =>
        turn.providerThreadId === thread.activeProviderThreadId && turn.tokenUsage !== undefined,
    )
    .map((turn) => turn.tokenUsage!)
    .toSorted((left, right) => Date.parse(right.updatedAt) - Date.parse(left.updatedAt))[0];
  return usage?.maxTokens ? usage.usedTokens / usage.maxTokens : 0;
}

/**
 * When to write an early-save brief: the chat is idle, 45% full, and its prompt cache expires
 * within five minutes. Null otherwise, and for the brief turn itself.
 */
export function earlySaveWindow(records: IdleCompactionRecords, nowMs: number) {
  const latestRun = records.runs.reduce<(typeof records.runs)[number] | null>(
    (latest, run) => (latest === null || run.ordinal > latest.ordinal ? run : latest),
    null,
  );
  if (latestRun === null || isHandoffBriefMessageId(latestRun.userMessageId)) return null;
  if (contextUse(records) < EARLY_SAVE_MIN_CONTEXT_USE) return null;
  return idleCompactionWindow(records, nowMs, EARLY_SAVE_WINDOW);
}
