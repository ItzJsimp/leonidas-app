import { useLayoutEffect, useState } from "react";

import { observeResize } from "~/lib/observeResize";

/**
 * The width of an element, kept current and committed before paint. Zero until the first
 * measure. The ref is a callback, so the element can mount later (an empty state that fills in)
 * and still be seen.
 */
export function useElementWidth<T extends HTMLElement>() {
  const [element, setElement] = useState<T | null>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    if (!element) return;
    return observeResize(element, (entries) => {
      const next = Math.round(entries.at(-1)?.contentRect.width ?? 0);
      setWidth((current) => (current === next ? current : next));
    });
  }, [element]);
  return { ref: setElement, width };
}
