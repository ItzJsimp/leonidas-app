import { observeResize } from "./observeResize";

const FADE_MS = 150;

/**
 * Size snaps to the new layout. The content fades in instead, so the change
 * reads as motion without a layout pass on every frame.
 */
export function fadeOnResize(
  element: HTMLElement,
  axis: "width" | "height",
  minimumChange: number,
): () => void {
  let previous: number | null = null;
  const view = element.ownerDocument.defaultView;
  // Test DOMs and old engines may lack these APIs. Then the size still snaps, with no fade.
  if (typeof view?.matchMedia !== "function" || typeof element.animate !== "function") {
    return () => {};
  }
  const reducedMotion = view.matchMedia("(prefers-reduced-motion: reduce)");
  return observeResize(element, (entries) => {
    const rect = entries.at(-1)?.contentRect;
    if (!rect) return;
    const next = axis === "width" ? rect.width : rect.height;
    const last = previous;
    previous = next;
    if (last === null || last === 0 || next === 0) return;
    if (Math.abs(next - last) < minimumChange || reducedMotion.matches) return;
    element.animate([{ opacity: 0 }, { opacity: 1 }], { duration: FADE_MS, easing: "ease-out" });
  });
}
