/** The four headings of the brief that a Project chat writes for a helper. */
export const BRIEF_PARTS = ["Goal", "Context", "Limits", "Done when"] as const;
export type BriefPart = (typeof BRIEF_PARTS)[number];

export interface HelperBrief {
  readonly parts: Readonly<Record<BriefPart, string>>;
  /** What stands above the first heading, without the role line that the app adds. */
  readonly intro: string;
}

/** A heading is a line such as `Goal: fix the typo` or `**Goal:** fix the typo`. */
const heading = (part: BriefPart) => new RegExp(`^[ \\t#*-]*${part}[ \\t*]*:(?:\\*{1,2})?`, "im");

/** The headings that `text` lacks. */
export function missingBriefParts(text: string): BriefPart[] {
  return BRIEF_PARTS.filter((part) => !heading(part).test(text));
}

/** The brief in `text`, or null when a heading is missing or empty, so the text shows as it is. */
export function parseHelperBrief(text: string): HelperBrief | null {
  const matches = BRIEF_PARTS.flatMap((part) => {
    const match = heading(part).exec(text);
    return match === null ? [] : [{ part, start: match.index, end: match.index + match[0].length }];
  });
  const found = [...matches].sort((left, right) => left.start - right.start);
  if (found.length < BRIEF_PARTS.length) return null;
  const parts = Object.fromEntries(
    found.map(({ part, end }, index) => [part, text.slice(end, found[index + 1]?.start).trim()]),
  ) as Record<BriefPart, string>;
  if (BRIEF_PARTS.some((part) => parts[part] === "")) return null;
  const intro = text
    .slice(0, found[0]?.start)
    .replace(/^Act as the \S+ sub-agent for this task\.\s*/, "")
    .trim();
  return { parts, intro };
}
