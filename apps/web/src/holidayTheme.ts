export const HOLIDAY_THEME_ID = "snowfall";

/** Midnight at the start of January 1, 2027, on the user's own clock. */
export const HOLIDAY_THEME_END_MS = new Date(2027, 0, 1).getTime();

/**
 * The theme for a user who never picked one. Snowfall is the default until New Year, then this
 * returns null and the Leonidas default is back. A picked theme never reaches this.
 * The boot script in index.html has its own copy of this date. Delete both after the date.
 */
export function holidayDefaultTheme(nowMs: number): typeof HOLIDAY_THEME_ID | null {
  return nowMs < HOLIDAY_THEME_END_MS ? HOLIDAY_THEME_ID : null;
}
