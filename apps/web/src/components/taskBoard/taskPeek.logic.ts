/** How the open task shows: beside the table, over it, or as a bottom sheet on a phone. */
export type PeekMode = "inline" | "overlay" | "sheet";

/** The side peek is this wide, so a table beside it keeps 900 px or more from 1376 px up. */
export const PEEK_WIDTH_PX = 468;

/**
 * The mode the width of the whole task area allows. Beside the table needs room for both. Under
 * 1024 px the peek floats over the right edge, and under 500 px it rises as a sheet. Zero means
 * "not measured yet" and gives the wide mode.
 */
export function peekModeFor(width: number): PeekMode {
  if (width === 0) return "inline";
  if (width < 500) return "sheet";
  if (width < 1024) return "overlay";
  return "inline";
}
