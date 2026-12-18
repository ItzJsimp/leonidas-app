import type { RailItem } from "~/components/twoState/railItems";

import { guideFor, type Guide } from "./guides";

export interface TourStop {
  readonly item: RailItem;
  readonly guide: Guide;
}

/** The tab the tour ends on. Its page holds the ready-made start. */
export const TOUR_LAST_TAB = "automations";

/**
 * One stop per main sidebar tab, read from the rail and the guide records. A tab with no guide has
 * no stop. Automations goes last, because the last button opens its page.
 */
export function tourStopsFor(items: readonly RailItem[]): readonly TourStop[] {
  const stops = items.flatMap((item) => {
    const guide = guideFor(item.id);
    return guide ? [{ item, guide }] : [];
  });
  return [
    ...stops.filter((stop) => stop.item.id !== TOUR_LAST_TAB),
    ...stops.filter((stop) => stop.item.id === TOUR_LAST_TAB),
  ];
}

/** Whether the armed tour starts now. It waits until the saved record is loaded, so a user who is done never sees it. */
export function tourIsDue(input: {
  readonly status: "idle" | "armed" | "done";
  readonly ready: boolean;
  readonly pathname: string;
}): boolean {
  return input.status === "armed" && input.ready && input.pathname !== "/welcome";
}

/**
 * Whether a profile that finished setup before the tour existed gets it once. The record has no tour
 * mark and this device never armed it. The old setup `tourSeen` is the old folder tour: it is ignored.
 */
export function tourShouldArm(input: {
  readonly status: "idle" | "armed" | "done";
  readonly ready: boolean;
  readonly tourRecorded: boolean;
  readonly onboardingCompletedAt: string | null;
}): boolean {
  return (
    input.ready &&
    input.status === "idle" &&
    !input.tourRecorded &&
    input.onboardingCompletedAt !== null
  );
}
