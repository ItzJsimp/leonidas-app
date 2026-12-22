/**
 * The agent side of the create check: how many tries an agent gets for one card.
 * The check itself lives in `@t3tools/shared/taskCreateCheck`, so the web runs the same code.
 */

/** The agent gets this many tries. The card is saved, with its errors, on the last failed try. */
export const CREATE_CHECK_MAX_TRIES = 3;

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
