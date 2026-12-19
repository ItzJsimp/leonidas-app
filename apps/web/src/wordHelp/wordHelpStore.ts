import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

import { resolveStorage } from "~/lib/storage";

import type { FoundWords } from "./wordHelp.logic";
import type { WordEntry } from "./words";
import type { WordPractice } from "./wordQuiz.logic";

interface WordHelpState {
  /** Word ids the reader marked "I know this". They show as plain text and leave the quiz. */
  readonly known: readonly string[];
  /** Every word whose card the reader opened. These feed the quiz on the Words page. */
  readonly practice: Readonly<Record<string, WordPractice>>;
  /** Words the AI found, cached forever so each one costs one model call only once. */
  readonly found: FoundWords;
  readonly addFound: (entries: readonly WordEntry[]) => void;
  readonly markKnown: (id: string) => void;
  readonly unmarkKnown: (id: string) => void;
  readonly markOpened: (id: string, now?: number) => void;
  readonly recordAnswer: (id: string, right: boolean, now?: number) => void;
}

export const useWordHelpStore = create<WordHelpState>()(
  persist(
    (set) => ({
      known: [],
      practice: {},
      found: {},
      addFound: (entries) =>
        set((state) => {
          const fresh = entries.filter((entry) => !state.found[entry.id]);
          if (fresh.length === 0) return state;
          return { found: { ...state.found, ...Object.fromEntries(fresh.map((e) => [e.id, e])) } };
        }),
      markKnown: (id) =>
        set((state) => (state.known.includes(id) ? state : { known: [...state.known, id] })),
      unmarkKnown: (id) => set((state) => ({ known: state.known.filter((entry) => entry !== id) })),
      markOpened: (id, now = Date.now()) =>
        set((state) =>
          state.practice[id]
            ? state
            : { practice: { ...state.practice, [id]: { streak: 0, seenAt: now } } },
        ),
      recordAnswer: (id, right, now = Date.now()) =>
        set((state) => ({
          practice: {
            ...state.practice,
            [id]: { streak: right ? (state.practice[id]?.streak ?? 0) + 1 : 0, seenAt: now },
          },
        })),
    }),
    {
      name: "leonidas:word-help:v1",
      storage: createJSONStorage(() =>
        resolveStorage(typeof window === "undefined" ? undefined : window.localStorage),
      ),
    },
  ),
);
