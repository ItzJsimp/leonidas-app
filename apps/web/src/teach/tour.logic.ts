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

/**
 * Whether the armed tour starts now. Only a profile that finished setup after this version is armed.
 * The saved setup state must also show that setup ran and the old tour was never taken.
 */
export function tourIsDue(input: {
  readonly status: "idle" | "armed" | "done";
  readonly setupStartedAt: string | null;
  readonly tourSeen: boolean;
  readonly pathname: string;
}): boolean {
  return (
    input.status === "armed" &&
    input.setupStartedAt !== null &&
    !input.tourSeen &&
    input.pathname !== "/welcome"
  );
}
