import type { TaskBoardTask } from "@t3tools/contracts";
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

import { resolveStorage } from "~/lib/storage";

import { syncOpenedReviews } from "./taskBar.logic";

interface TaskBarState {
  /** One choice for every chat. */
  expanded: boolean;
  /** Cards whose current review already opened the bar. */
  openedReviews: ReadonlyArray<string>;
  setExpanded: (expanded: boolean) => void;
  syncReview: (task: Pick<TaskBoardTask, "id" | "status">) => void;
}

export const useTaskBarStore = create<TaskBarState>()(
  persist(
    (set, get) => ({
      expanded: false,
      openedReviews: [],
      setExpanded: (expanded) => set({ expanded }),
      syncReview: (task) => {
        const next = syncOpenedReviews(get().openedReviews, task);
        if (next.opened === get().openedReviews && !next.open) return;
        set(
          next.open
            ? { openedReviews: next.opened, expanded: true }
            : { openedReviews: next.opened },
        );
      },
    }),
    {
      name: "leonidas:task-bar:v1",
      storage: createJSONStorage(() =>
        resolveStorage(typeof window !== "undefined" ? window.localStorage : undefined),
      ),
      partialize: ({ expanded, openedReviews }) => ({ expanded, openedReviews }),
    },
  ),
);
