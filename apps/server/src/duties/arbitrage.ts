export interface Window {
  readonly engine: string;
  readonly subscription: boolean;
  /** Unused quota in this window, 0 to 1. */
  readonly unused: number;
  readonly resetsAt: string;
}

/**
 * F2: pickup prefers the subscription window that resets soonest and still has unused quota, since
 * that quota is lost at reset. Falls back to any engine with quota. Null when nothing has quota.
 */
export function pickEngine(windows: ReadonlyArray<Window>, now: Date): string | null {
  const usable = windows.filter((w) => w.unused > 0);
  const subs = usable.filter((w) => w.subscription);
  const pool = subs.length > 0 ? subs : usable;
  const soon = [...pool].sort(
    (a, b) =>
      Date.parse(a.resetsAt) - now.getTime() - (Date.parse(b.resetsAt) - now.getTime()) ||
      b.unused - a.unused,
  );
  return soon[0]?.engine ?? null;
}
