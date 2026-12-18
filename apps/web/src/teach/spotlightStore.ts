import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

import { resolveStorage } from "~/lib/storage";

/** "later": the page dimmed once and the user has not tried the feature, so its tab has a dot. */
type SpotlightStatus = "later" | "tried";

interface SpotlightState {
  readonly features: Readonly<Record<string, SpotlightStatus>>;
  readonly dimmed: (featureId: string) => void;
  readonly tried: (featureId: string) => void;
}

export const useSpotlightStore = create<SpotlightState>()(
  persist(
    (set) => ({
      features: {},
      dimmed: (featureId) =>
        set((state) =>
          state.features[featureId]
            ? state
            : { features: { ...state.features, [featureId]: "later" } },
        ),
      tried: (featureId) =>
        set((state) =>
          state.features[featureId] === "tried"
            ? state
            : { features: { ...state.features, [featureId]: "tried" } },
        ),
    }),
    {
      name: "leonidas:spotlight:v1",
      storage: createJSONStorage(() =>
        resolveStorage(typeof window === "undefined" ? undefined : window.localStorage),
      ),
    },
  ),
);
