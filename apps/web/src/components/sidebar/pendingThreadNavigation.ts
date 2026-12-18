import { useSyncExternalStore } from "react";

// A chat switch takes about 100 ms of work. The row the user picked shows as active first, in
// the next frame, and the chat renders after that paint.
let pendingKey: string | null = null;
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export function setPendingThreadNavigation(threadKey: string | null): void {
  if (pendingKey === threadKey) return;
  pendingKey = threadKey;
  for (const listener of listeners) listener();
}

export function pendingThreadNavigation(): string | null {
  return pendingKey;
}

/** The active state a row shows: a pending pick wins over the route. Only rows that flip re-render. */
export function usePendingAwareActive(threadKey: string, routeActive: boolean): boolean {
  return useSyncExternalStore(subscribe, () =>
    pendingKey === null ? routeActive : pendingKey === threadKey,
  );
}

/** Resolves after the browser paints the next frame, or at once in a hidden tab (no frames). */
export function afterNextPaint(): Promise<void> {
  return new Promise((resolve) => {
    if (document.visibilityState === "hidden") return resolve();
    const fallback = setTimeout(resolve, 100);
    requestAnimationFrame(() =>
      setTimeout(() => {
        clearTimeout(fallback);
        resolve();
      }, 0),
    );
  });
}
