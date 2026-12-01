import { useLayoutEffect, useRef, useState } from "react";

import { observeResize } from "~/lib/observeResize";

const PREFIX = "t3code:remembered-height:";
// Content height depends on width: a height is reused only near the width it was measured at.
const WIDTH_STEP_PX = 50;

function slot(key: string, element: HTMLElement): string {
  return `${PREFIX}${key}:${Math.round(element.offsetWidth / WIDTH_STEP_PX)}`;
}

function read(name: string): number | undefined {
  try {
    return Number(localStorage.getItem(name)) || undefined;
  } catch {
    return undefined;
  }
}

function write(name: string, height: number): void {
  try {
    if (localStorage.getItem(name) !== String(height)) localStorage.setItem(name, String(height));
  } catch {
    // Storage can be full or blocked. The placeholder then keeps its own size.
  }
}

/**
 * Remembers how tall an element was the last time its content showed, so a loading placeholder can
 * take that exact height. Put `ref` on the element and `minHeight` in its style. The height is set
 * before the first paint, so the content that replaces the placeholder moves nothing below it.
 */
export function useRememberedHeight<E extends HTMLElement = HTMLDivElement>(
  key: string,
  loading: boolean,
) {
  const ref = useRef<E>(null);
  const [minHeight, setMinHeight] = useState<number | undefined>(undefined);
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
    if (loading) {
      setMinHeight(read(slot(key, element)));
      return;
    }
    setMinHeight(undefined);
    return observeResize(element, () => {
      if (element.offsetHeight > 0) write(slot(key, element), element.offsetHeight);
    });
  }, [key, loading]);
  return { ref, minHeight: loading ? minHeight : undefined };
}
