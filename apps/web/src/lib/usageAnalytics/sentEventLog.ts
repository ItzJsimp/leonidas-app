import { create } from "zustand";

export const SENT_EVENT_LOG_LIMIT = 200;

export interface SentEventEntry {
  readonly at: number;
  readonly name: string;
  readonly properties: Readonly<Record<string, number | string | boolean>>;
}

interface SentEventLogState {
  entries: readonly SentEventEntry[];
  record: (name: string, properties: Readonly<Record<string, number | string | boolean>>) => void;
  clear: () => void;
}

/**
 * Every event this launch sent, exactly as it left. Memory only: nothing here is saved to disk,
 * so closing the app empties it. The Data viewer in Settings reads it.
 */
export const useSentEventLog = create<SentEventLogState>()((set, get) => ({
  entries: [],
  record: (name, properties) =>
    set({
      entries: [...get().entries, { at: Date.now(), name, properties }].slice(
        -SENT_EVENT_LOG_LIMIT,
      ),
    }),
  clear: () => set({ entries: [] }),
}));
