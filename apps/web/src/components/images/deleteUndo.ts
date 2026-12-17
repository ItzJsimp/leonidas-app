/** Delete after a short wait so the user can undo. The picture stays on disk until the wait ends. */
export const UNDO_DELETE_MS = 5000;

export interface PendingDelete {
  /** Stops the delete. Does nothing after the wait ended. */
  readonly cancel: () => void;
}

export function scheduleDelete(
  run: () => void,
  ms: number = UNDO_DELETE_MS,
  timers: Pick<typeof globalThis, "setTimeout" | "clearTimeout"> = globalThis,
): PendingDelete {
  const timer = timers.setTimeout(run, ms);
  return { cancel: () => timers.clearTimeout(timer) };
}
