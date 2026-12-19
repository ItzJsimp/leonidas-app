/** The most a stopping point may hold. A longer text is cut, so a card stays easy to scan. */
export const STOPPING_POINT_MAX = 600;

const HEADING = /^##[ \t]+Stopping point[ \t]*$/im;

const oneBlock = (text: string) => text.replace(/\r\n/g, "\n").trim().slice(0, STOPPING_POINT_MAX);

/** Where the section's text starts and ends in the body, or null when the card has none. */
function locate(body: string): { start: number; end: number } | null {
  const heading = HEADING.exec(body);
  if (!heading) return null;
  const start = heading.index;
  const next = /^##[ \t]+\S/m.exec(body.slice(start + heading[0].length));
  return { start, end: next ? start + heading[0].length + next.index : body.length };
}

/** The card's current stopping point, or null when there is none or it is empty. */
export function readStoppingPoint(body: string): string | null {
  const at = locate(body);
  if (!at) return null;
  const text = body.slice(at.start, at.end).replace(HEADING, "").trim();
  return text || null;
}

/**
 * The body with its `## Stopping point` section set to `text`. The old text is replaced: the
 * activity log keeps the history. A new section goes above `## Activity`, or at the end.
 */
export function withStoppingPoint(body: string, text: string, eol = "\n"): string {
  const section = `## Stopping point${eol}${eol}${oneBlock(text).replace(/\n/g, eol)}${eol}${eol}`;
  const at = locate(body);
  if (at) return body.slice(0, at.start) + section + body.slice(at.end).replace(/^\s+/, "");
  const activity = /^##[ \t]+Activity[ \t]*$/im.exec(body);
  if (activity) return body.slice(0, activity.index) + section + body.slice(activity.index);
  const head = body.trimEnd();
  return (head ? head + eol + eol : "") + section.trimEnd() + eol;
}

/** The body without its stopping point section, for a view that shows the section on its own. */
export function dropStoppingPoint(body: string): string {
  const at = locate(body);
  return at ? (body.slice(0, at.start) + body.slice(at.end)).replace(/\n{3,}/g, "\n\n") : body;
}
