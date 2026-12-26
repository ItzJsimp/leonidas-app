import { useLayoutEffect, useState } from "react";

import { useSplitPane } from "~/components/split/splitPaneContext";
import { observeResize } from "~/lib/observeResize";
import {
  RIGHT_PANEL_INLINE_LAYOUT_MEDIA_QUERY,
  RIGHT_PANEL_INLINE_MIN_PANE_WIDTH_PX,
} from "~/rightPanelLayout";

import { useMediaQuery } from "./useMediaQuery";

/**
 * Whether the right panel lies over the chat, because beside it the chat would get too narrow to
 * read: in a narrow window, or in a narrow pane of the split view.
 */
export function useRightPanelCoversChat(): boolean {
  const narrowWindow = useMediaQuery(RIGHT_PANEL_INLINE_LAYOUT_MEDIA_QUERY);
  const { leafId } = useSplitPane();
  const [narrowPane, setNarrowPane] = useState(false);
  useLayoutEffect(() => {
    const pane =
      leafId === null ? null : document.querySelector(`[data-split-leaf="${CSS.escape(leafId)}"]`);
    if (pane === null) return;
    const measure = () =>
      setNarrowPane(pane.getBoundingClientRect().width < RIGHT_PANEL_INLINE_MIN_PANE_WIDTH_PX);
    measure();
    return observeResize(pane, measure);
  }, [leafId]);
  return narrowWindow || (leafId !== null && narrowPane);
}
