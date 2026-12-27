// @effect-diagnostics globalTimers:off -- Snip deadlines run at an Electron callback boundary outside Effect fibers.

/**
 * Calls `onExpire` after `ms` of time in which the main process could run. It counts short ticks,
 * so a stall (a PC that pages memory) counts as one tick and does not fail a finished capture.
 * Returns the function that stops it.
 */
export function startSnipDeadline(ms: number, onExpire: () => void, tickMs = 500): () => void {
  let left = Math.ceil(ms / tickMs);
  let timer: ReturnType<typeof setTimeout>;
  const tick = () => {
    left -= 1;
    if (left <= 0) return onExpire();
    timer = setTimeout(tick, tickMs);
  };
  timer = setTimeout(tick, tickMs);
  return () => clearTimeout(timer);
}

export function withSnipDeadline<T>(work: Promise<T>, ms: number, tickMs?: number): Promise<T> {
  let stop: (() => void) | undefined;
  const deadline = new Promise<never>((_resolve, reject) => {
    stop = startSnipDeadline(
      ms,
      () => reject(new Error("The screen capture did not finish.")),
      tickMs,
    );
  });
  return Promise.race([work, deadline]).finally(() => stop?.());
}
