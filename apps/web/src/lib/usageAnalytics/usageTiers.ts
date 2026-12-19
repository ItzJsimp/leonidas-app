import type { UsageEventName } from "./usageEvents";

/** ADR-0108: the Usage switch covers counts, the Performance switch covers timings, crashes and errors. */
export type UsageTier = "usage" | "performance";

const PERFORMANCE_EVENTS: ReadonlySet<UsageEventName> = new Set([
  "crash",
  "error_shown",
  "app_startup",
  "ui_smoothness",
  "resource_sample",
  "turn_latency",
]);

export function tierOf(name: UsageEventName): UsageTier {
  return PERFORMANCE_EVENTS.has(name) ? "performance" : "usage";
}

export const DAILY_EVENT_CAP = 1000;
/** The last slots of the day are kept for the slowest timings and for errors. */
export const PRIORITY_RESERVE = 100;
export const SLOW_TIMING_MS = 1000;

export function isPriorityEvent(
  name: UsageEventName,
  properties: Readonly<Record<string, number | string>>,
): boolean {
  const ms = properties.ms;
  return (
    name === "crash" || name === "error_shown" || (typeof ms === "number" && ms >= SLOW_TIMING_MS)
  );
}

/**
 * True when one more event may be sent after `sentToday` events.
 * shortcut: a reserve at the end of the day stands in for true slowest-first ranking,
 * which needs a buffer; upgrade when the reserve runs out on real installs.
 */
export function withinDailyCap(
  sentToday: number,
  name: UsageEventName,
  properties: Readonly<Record<string, number | string>>,
): boolean {
  if (sentToday >= DAILY_EVENT_CAP) return false;
  if (sentToday >= DAILY_EVENT_CAP - PRIORITY_RESERVE) return isPriorityEvent(name, properties);
  return true;
}
