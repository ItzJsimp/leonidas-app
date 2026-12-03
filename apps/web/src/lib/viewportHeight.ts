// iPhone Safari and the Home Screen app do not shrink the page when the keyboard opens; they only
// shrink the visual viewport. Without this, the composer sits under the keyboard. We publish the
// visible height as `--app-height`, and the app shell uses it instead of 100dvh.

/** The visible height in px while the keyboard (or any browser bar) hides part of the page, else null. */
export function keyboardAppHeight(layoutHeight: number, visualHeight: number): number | null {
  return layoutHeight - visualHeight > 1 ? Math.round(visualHeight) : null;
}

export function installViewportHeight(): void {
  const viewport = window.visualViewport;
  if (!viewport || !window.matchMedia("(pointer: coarse)").matches) return;
  const root = document.documentElement;
  const apply = () => {
    const height = keyboardAppHeight(window.innerHeight, viewport.height);
    if (height === null) {
      root.style.removeProperty("--app-height");
      return;
    }
    root.style.setProperty("--app-height", `${height}px`);
    // WebKit also scrolls the page up to reveal the field; the shell is already sized to fit.
    if (viewport.offsetTop > 0) window.scrollTo(0, 0);
  };
  viewport.addEventListener("resize", apply);
  viewport.addEventListener("scroll", apply);
  apply();
}
