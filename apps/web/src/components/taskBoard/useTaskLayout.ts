import { useEffect, useState } from "react";

import { DEFAULT_LAYOUT, LAYOUT_KEY, parseLayouts, type ColumnLayout } from "./taskColumns.logic";

function read(): Record<string, ColumnLayout> {
  try {
    return parseLayouts(window.localStorage.getItem(LAYOUT_KEY));
  } catch {
    return {};
  }
}

/** Each view's column order and widths, remembered on this computer like the open mode. */
export function useTaskLayouts() {
  const [saved, setSaved] = useState(read);
  useEffect(() => {
    try {
      window.localStorage.setItem(LAYOUT_KEY, JSON.stringify(saved));
    } catch {
      // A blocked store keeps the layout for this visit only.
    }
  }, [saved]);
  return {
    layoutFor: (view: string): ColumnLayout => saved[view] ?? DEFAULT_LAYOUT,
    /** Takes the view, so an undo from another view still reaches the view it changed. */
    setLayout: (view: string, next: ColumnLayout) =>
      setSaved((current) => ({ ...current, [view]: next })),
  };
}
