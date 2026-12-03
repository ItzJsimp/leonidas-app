export const SCRIBE_TAB_IDS = [
  "home",
  "transcripts",
  "dictionary",
  "rewrite",
  "progress",
  "settings",
] as const;

export type ScribeTabId = (typeof SCRIBE_TAB_IDS)[number];

export function isScribeTabId(value: unknown): value is ScribeTabId {
  return SCRIBE_TAB_IDS.some((id) => id === value);
}

/** Old links: Goals and Insights became Progress. Meetings has its own page, so it opens Home. */
export function scribeTabFromSearch(value: unknown): ScribeTabId | undefined {
  if (value === "goals" || value === "insights") return "progress";
  return isScribeTabId(value) ? value : undefined;
}
