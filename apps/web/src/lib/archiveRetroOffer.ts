import { useSyncExternalStore } from "react";

type ArchiveRetroAnswer = "run" | "skip" | "cancel";

// One card at a time: a second click while the card is open cancels the older ask.
let open: ((answer: ArchiveRetroAnswer) => void) | null = null;
const listeners = new Set<() => void>();
const notify = () => {
  for (const listener of listeners) listener();
};

/** Shows the "Run a retro first?" card and resolves with the user's choice. */
export function askArchiveRetro(): Promise<ArchiveRetroAnswer> {
  open?.("cancel");
  return new Promise((resolve) => {
    open = (answer) => {
      open = null;
      resolve(answer);
      notify();
    };
    notify();
  });
}

export function answerArchiveRetro(answer: ArchiveRetroAnswer) {
  open?.(answer);
}

export function useArchiveRetroOfferOpen() {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    () => open !== null,
    () => false,
  );
}
