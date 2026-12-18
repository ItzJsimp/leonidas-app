import { USAGE_COHORT_DAYS } from "./usageEvents";

/** How many days after day N a return still counts for that cohort. */
const COHORT_WINDOW_DAYS: Readonly<Record<number, number>> = { 1: 1, 7: 2, 30: 5 };

/** The cohort this launch counts for, or null when it counts for none or the cohort was already sent. */
export function cohortDue(daysSinceInstall: number, sent: readonly number[]): number | null {
  for (const day of USAGE_COHORT_DAYS) {
    const last = day + (COHORT_WINDOW_DAYS[day] ?? 0);
    if (daysSinceInstall >= day && daysSinceInstall <= last && !sent.includes(day)) return day;
  }
  return null;
}

export const RAGE_CLICK_COUNT = 4;
export const RAGE_WINDOW_MS = 1500;
export const RAGE_RADIUS_PX = 40;
export const RAGE_QUIET_MS = 10_000;

/**
 * Says true when someone clicks the same spot fast and often: a sign the screen does not answer.
 * Only time and position go in. Nothing about the element or the page is kept.
 * shortcut: a 10 second quiet time after a hit stops one angry burst from sending many events.
 */
export function createRageDetector(): (at: number, x: number, y: number) => boolean {
  let clicks: { at: number; x: number; y: number }[] = [];
  let quietUntil = 0;
  return (at, x, y) => {
    clicks = clicks.filter(
      (click) =>
        at - click.at <= RAGE_WINDOW_MS && Math.hypot(click.x - x, click.y - y) <= RAGE_RADIUS_PX,
    );
    clicks.push({ at, x, y });
    if (clicks.length < RAGE_CLICK_COUNT || at < quietUntil) return false;
    clicks = [];
    quietUntil = at + RAGE_QUIET_MS;
    return true;
  };
}
