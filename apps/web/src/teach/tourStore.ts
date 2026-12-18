import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

import { resolveStorage } from "~/lib/storage";

/**
 * "idle": setup did not end here, so no tour is due. This is every profile that finished setup
 * before the tour existed. "armed": setup just ended and the tour is due. "done": it has started.
 */
export type TourStatus = "idle" | "armed" | "done";

interface TourState {
  readonly status: TourStatus;
  /** True while the tour is on screen. It is never saved, so a restart never resumes it. */
  readonly running: boolean;
  /** Setup calls this when it ends. A profile that already finished setup never calls it. */
  readonly arm: () => void;
  /** Starts the tour. It is saved as done at once, so a restart never shows it again. */
  readonly start: () => void;
  readonly stop: () => void;
}

export const useTourStore = create<TourState>()(
  persist(
    (set) => ({
      status: "idle",
      running: false,
      arm: () => set((state) => (state.status === "idle" ? { status: "armed" } : state)),
      start: () => set({ status: "done", running: true }),
      stop: () => set({ running: false }),
    }),
    {
      name: "leonidas:tour:v1",
      storage: createJSONStorage(() =>
        resolveStorage(typeof window === "undefined" ? undefined : window.localStorage),
      ),
      partialize: (state) => ({ status: state.status }),
    },
  ),
);
