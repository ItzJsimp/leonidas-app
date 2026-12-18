import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

import { resolveStorage } from "~/lib/storage";

interface WordHelpState {
  /** Word ids the reader marked "I know this". They show as plain text. */
  readonly known: readonly string[];
  readonly markKnown: (id: string) => void;
}

export const useWordHelpStore = create<WordHelpState>()(
  persist(
    (set) => ({
      known: [],
      markKnown: (id) =>
        set((state) => (state.known.includes(id) ? state : { known: [...state.known, id] })),
    }),
    {
      name: "leonidas:word-help:v1",
      storage: createJSONStorage(() =>
        resolveStorage(typeof window === "undefined" ? undefined : window.localStorage),
      ),
    },
  ),
);
