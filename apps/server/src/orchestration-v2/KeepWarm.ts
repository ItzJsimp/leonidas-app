import type { OrchestrationV2ThreadProjection } from "@t3tools/contracts";
import { derivePendingBackgroundWork } from "@t3tools/shared/orchestrationV2PendingBackgroundWork";
import * as DateTime from "effect/DateTime";

// Send the ping this long before the cache expires. The anchor is when the last
// reply ended, a little after the request that started the clock, so keep room.
const LEAD_MS = 5 * 60_000;
// A 5-minute cache costs more to ping than to rewrite (12 pings an hour), so
// only caches of 30 minutes or more qualify.
const MIN_TTL_MS = 30 * 60_000;
// A ping that reads less than this share of its input from cache missed.
const MIN_HIT_SHARE = 0.5;

// Cost in units of one uncached input token. A cache read costs about 10%. A
// rewrite costs about 2x for a 1 hour cache and 1.25x for a shorter one.
const READ_COST = 0.1;
const rewriteCost = (ttlMs: number) => (ttlMs >= 60 * 60_000 ? 2 : 1.25);
// Fewer gaps than this say too little about the user, so trust their choice.
const MIN_GAPS = 3;
// Odds of a return when the user is away longer than any gap seen so far.
const BEYOND_HISTORY_ODDS = 0.1;

export const KEEP_WARM_MESSAGE_PREFIX = "keep-warm:";
export const KEEP_WARM_PING_TEXT = "Cache check. Reply with only: ok";

export type KeepWarmRecords = Pick<
  OrchestrationV2ThreadProjection,
  | "thread"
  | "runs"
  | "messages"
  | "providerThreads"
  | "providerTurns"
  | "runtimeRequests"
  | "turnItems"
>;

/**
 * The user's idle time after each of their own runs, and how long they have
 * been away now. Keep-warm pings are skipped, so they do not hide real gaps.
 */
function userIdle(runs: KeepWarmRecords["runs"], nowMs: number) {
  const own = runs
    .filter(
      (run) => run.completedAt !== null && !run.userMessageId.startsWith(KEEP_WARM_MESSAGE_PREFIX),
    )
    .toSorted((left, right) => left.ordinal - right.ordinal);
  const gapsMs = own
    .slice(1)
    .map(
      (run, index) =>
        DateTime.toEpochMillis(run.requestedAt) - DateTime.toEpochMillis(own[index]!.completedAt!),
    );
  const last = own.at(-1)?.completedAt;
  return { gapsMs, idleMs: last == null ? 0 : nowMs - DateTime.toEpochMillis(last) };
}

/**
 * Odds that the user returns within `windowMs`, given they have been away
 * `idleMs`, from the gaps they left before. Too few gaps: trust the user's choice.
 */
export function keepWarmReturnOdds(gapsMs: readonly number[], idleMs: number, windowMs: number) {
  if (gapsMs.length < MIN_GAPS) return 1;
  const longer = gapsMs.filter((gap) => gap > idleMs);
  if (longer.length === 0) return BEYOND_HISTORY_ODDS;
  return longer.filter((gap) => gap <= idleMs + windowMs).length / longer.length;
}

/**
 * True when the pings left in the window cost less than the rewrite they are
 * expected to save. One ping reads the whole cache; a rewrite writes it again.
 */
export function keepWarmPays(input: {
  readonly odds: number;
  readonly ttlMs: number;
  readonly windowMs: number;
}): boolean {
  const pingsLeft = Math.ceil(input.windowMs / (input.ttlMs - LEAD_MS));
  const saving = input.odds * (rewriteCost(input.ttlMs) - READ_COST);
  return pingsLeft * READ_COST <= saving;
}

/**
 * When the next keep-warm ping is due, or null when keep-warm should stop or
 * wait. `endMs` is the estimated cache expiry; the ping must start before it.
 */
export function keepWarmWindow(
  { thread, runs, providerThreads, providerTurns, runtimeRequests, turnItems }: KeepWarmRecords,
  nowMs: number,
): {
  readonly runId: (typeof runs)[number]["id"];
  readonly startMs: number;
  readonly endMs: number;
} | null {
  if (thread.deletedAt !== null || thread.archivedAt !== null) return null;
  if (thread.keepWarmUntil == null) return null;
  const untilMs = DateTime.toEpochMillis(thread.keepWarmUntil);
  if (untilMs <= nowMs) return null;
  if (thread.lineage.relationshipToParent === "subagent") return null;
  const latestRun = runs.reduce<(typeof runs)[number] | null>(
    (latest, run) => (latest === null || run.ordinal > latest.ordinal ? run : latest),
    null,
  );
  if (latestRun?.status !== "completed" || latestRun.completedAt === null) return null;
  if (
    runtimeRequests.some((request) => request.status === "pending") ||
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
  // A request served fully from cache reports no TTL, so take the newest one that does.
  const ttlMs = usages.find((usage) => usage.promptCacheTtlMs !== undefined)?.promptCacheTtlMs;
  if (ttlMs === undefined || ttlMs < MIN_TTL_MS) return null;
  const anchorMs = Date.parse(usages[0]?.promptCacheAnchorAt ?? usages[0]?.updatedAt ?? "");
  if (!Number.isFinite(anchorMs)) return null;
  const endMs = anchorMs + ttlMs;
  // Already expired: a ping would pay a full rewrite, so stop.
  if (nowMs >= endMs) return null;
  const startMs = endMs - LEAD_MS;
  // The next ping would start after the user's chosen end time.
  if (startMs >= untilMs) return null;
  // Stop when the pings left cost more than the rewrite they would save.
  const { gapsMs, idleMs } = userIdle(runs, nowMs);
  const windowMs = untilMs - nowMs;
  if (!keepWarmPays({ odds: keepWarmReturnOdds(gapsMs, idleMs, windowMs), ttlMs, windowMs }))
    return null;
  return { runId: latestRun.id, startMs, endMs };
}

/** True when a finished ping read too little from cache, so keep-warm should stop. */
export function keepWarmPingMissed(usage: {
  readonly inputTokens?: number | undefined;
  readonly cachedInputTokens?: number | undefined;
}): boolean {
  // Unknown usage cannot show a miss.
  if (usage.inputTokens === undefined || usage.inputTokens <= 0) return false;
  return (usage.cachedInputTokens ?? 0) / usage.inputTokens < MIN_HIT_SHARE;
}
