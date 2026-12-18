import { useSyncExternalStore } from "react";

// Chats whose archive is waiting on a retro. The server archives them when the retro run ends.
const pending = new Set<string>();
const listeners = new Set<() => void>();

export function setArchiveRetroPending(key: string, value: boolean) {
  if (pending.has(key) === value) return;
  if (value) pending.add(key);
  else pending.delete(key);
  for (const listener of listeners) listener();
}

export function useArchiveRetroPending(key: string) {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    () => pending.has(key),
    () => false,
  );
}
