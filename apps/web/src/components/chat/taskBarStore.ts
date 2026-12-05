import { create } from "zustand";

interface TaskBarState {
  /** One choice for every chat, kept for this session only. The bar always starts collapsed. */
  expanded: boolean;
  setExpanded: (expanded: boolean) => void;
}

export const useTaskBarStore = create<TaskBarState>()((set) => ({
  expanded: false,
  setExpanded: (expanded) => set({ expanded }),
}));
