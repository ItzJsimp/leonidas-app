/**
 * The create check for a new task card. The web runs it as the user types and the server runs it
 * again at create time, so both give the same answer.
 *
 * It mirrors gates G1 (testable Done when) and G2 (no open decision) of the AIOS Delegation Gate.
 * The rule (Jake, 2026-12-21): the check passes only when every Done-when item names a command,
 * a file, a number or a visible result. Pure and fast: no file access, so it works with no AIOS.
 */

const CREATE_CHECK_MIN_CLAIMS = 2;
const CREATE_CHECK_MAX_CLAIMS = 6;

export interface CreateCheckClaim {
  readonly text: string;
  readonly testable: boolean;
}

export interface CreateCheckResult {
  readonly ok: boolean;
  readonly errors: ReadonlyArray<string>;
  /** One entry per Done-when item, in order. */
  readonly claims: ReadonlyArray<CreateCheckClaim>;
}

// `(?![\s\S])` is the end of the text. With the `m` flag, `$` would match at the end of each line.
const DONE_WHEN_SECTION = /^##[ \t]*Done when[ \t]*\r?\n([\s\S]*?)(?=\r?\n##[ \t]|(?![\s\S]))/im;
const CLAIM_LINE = /^[ \t]*-[ \t]*\[[ xX]\][ \t]*(.+)$/gm;

/** The claims under `## Done when`, in file order. */
export function doneWhenClaims(description: string): ReadonlyArray<string> {
  const section = DONE_WHEN_SECTION.exec(description)?.[1];
  if (section === undefined) return [];
  return [...section.matchAll(CLAIM_LINE)].map((match) => match[1]!.trim());
}

/** A claim has a probe when it names a command, a file, a number or an observable result. */
export function claimHasProbe(claim: string): boolean {
  return (
    /`[^`]+`/.test(claim) ||
    /\b[\w\-/.]+\.\w{1,5}\b/.test(claim) ||
    /\b(exit(s|ed)?|returns?|shows?|prints?)\b/i.test(claim) ||
    /\d/.test(claim)
  );
}

/** The `## Done when` section for a list of items. Empty items are dropped. */
export function doneWhenSection(items: ReadonlyArray<string>): string {
  const lines = items.map((item) => item.replace(/\s+/g, " ").trim()).filter(Boolean);
  return lines.length === 0 ? "" : `## Done when\n\n${lines.map((l) => `- [ ] ${l}`).join("\n")}\n`;
}

const OPEN_DECISION_TITLE = /^(decide|choose|pick|review)\b/i;
const OPEN_DECISION_BODY = /\b(jake decides|pending decision)\b/i;

/** Checks the title and body of a new card. Every error is a short, active sentence. */
export function checkNewCard(input: {
  readonly title: string;
  readonly description?: string | undefined;
}): CreateCheckResult {
  const description = input.description ?? "";
  const errors: string[] = [];

  const claims = doneWhenClaims(description).map((text) => ({
    text,
    testable: claimHasProbe(text),
  }));
  if (claims.length === 0) {
    errors.push(
      "Add a `## Done when` section with 2 to 6 checkbox lines, for example `- [ ] \`vp test run <file>\` exits 0`.",
    );
  } else {
    if (claims.length < CREATE_CHECK_MIN_CLAIMS) {
      errors.push(
        `Add more claims under \`## Done when\`: it has ${claims.length}, and it needs at least ${CREATE_CHECK_MIN_CLAIMS}.`,
      );
    }
    if (claims.length > CREATE_CHECK_MAX_CLAIMS) {
      errors.push(
        `Remove claims under \`## Done when\`: it has ${claims.length}, and the limit is ${CREATE_CHECK_MAX_CLAIMS}. Split the work into child tasks.`,
      );
    }
    const loose = claims.filter((claim) => !claim.testable).length;
    if (loose > 0) {
      errors.push(
        `Make every claim testable: ${loose} of ${claims.length} name no command, file, number or visible result.`,
      );
    }
  }

  if (OPEN_DECISION_TITLE.test(input.title.trim()) || OPEN_DECISION_BODY.test(description)) {
    errors.push(
      "The task waits for a human decision. File it as a request (set `request`), or decide first.",
    );
  }

  return { ok: errors.length === 0, errors, claims };
}
