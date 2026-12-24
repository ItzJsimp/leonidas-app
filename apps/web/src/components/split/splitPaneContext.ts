import { createContext, use } from "react";

import { useOwnerWindow } from "../../lib/ownerWindow";
import { useWorkingThreadPopout } from "../../threadPopoutStore";

export interface SplitPaneInfo {
  /** `null` outside the split workspace (ordinary single-chat view). */
  readonly leafId: string | null;
  /** Only the focused pane answers window-level keyboard shortcuts. */
  readonly active: boolean;
}

const SINGLE_VIEW: SplitPaneInfo = { leafId: null, active: true };

export const SplitPaneContext = createContext<SplitPaneInfo>(SINGLE_VIEW);

export function useSplitPane(): SplitPaneInfo {
  const pane = use(SplitPaneContext);
  const view = useOwnerWindow();
  // App-wide actions, such as dictation, go to the window the user last worked in.
  const working = useWorkingThreadPopout()?.window ?? window;
  const inactive = pane.active && working !== view;
  return inactive ? { ...pane, active: false } : pane;
}
