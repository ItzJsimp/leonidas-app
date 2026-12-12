/**
 * The create check for a task card that an agent files.
 *
 * It mirrors gates G1 (testable Done when) and G2 (no open decision) of the AIOS Delegation Gate
 * (`scripts/Test-TaskGate.ps1`). The other gates only choose a lane, so they never block a card.
 * Pure and fast: no file access, so the check works for a user with no AIOS.
 */

export const CREATE_CHECK_MIN_CLAIMS = 2;
export const CREATE_CHECK_MAX_CLAIMS = 6;
/** The agent gets this many tries. The card is saved, with its errors, on the last failed try. */
export const CREATE_CHECK_MAX_TRIES = 3;

export interface CreateCheckResult {
  readonly ok: boolean;
  readonly errors: ReadonlyArray<string>;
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

const OPEN_DECISION_TITLE = /^(decide|choose|pick|review)\b/i;
const OPEN_DECISION_BODY = /\b(jake decides|pending decision)\b/i;

/** Checks the title and body of a new card. Every error is a short, active sentence. */
export function checkNewCard(input: {
  readonly title: string;
  readonly description?: string | undefined;
}): CreateCheckResult {
  const description = input.description ?? "";
  const errors: string[] = [];

  const claims = doneWhenClaims(description);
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
    const probed = claims.filter(claimHasProbe).length;
    if (probed < Math.ceil(claims.length / 2)) {
      errors.push(
        `Make the claims testable: ${probed} of ${claims.length} name a command, a file, a number or a visible result.`,
      );
    }
  }

  if (OPEN_DECISION_TITLE.test(input.title.trim()) || OPEN_DECISION_BODY.test(description)) {
    errors.push(
      "The task waits for a human decision. File it as a request (set `request`), or decide first.",
    );
  }

  return { ok: errors.length === 0, errors };
}

/**
 * Counts failed tries per card, so the third failed try can save the card with its errors.
 * The count lives in memory: a server restart gives the agent a fresh 3 tries.
 */
export function makeCreateTryCounter() {
  const tries = new Map<string, number>();
  return {
    /** Records a failed try and returns how many failed tries this key has now. */
    fail(key: string): number {
      const next = (tries.get(key) ?? 0) + 1;
      tries.set(key, next);
      return next;
    },
    /** Clears the key once its card is saved or its check passes. */
    clear(key: string): void {
      tries.delete(key);
    },
  };
}

/** The key for one card an agent is trying to file: the caller and the normalized title. */
export function createTryKey(caller: string, title: string): string {
  return `${caller}\u0000${title.trim().toLowerCase().replace(/\s+/g, " ")}`;
}
