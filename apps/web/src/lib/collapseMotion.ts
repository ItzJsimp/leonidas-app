import { flushSync } from "react-dom";

/** Matches `--ease-out-strong` in index.css. The Web Animations API cannot read a CSS variable. */
const EASE_OUT_STRONG = "cubic-bezier(0.23, 1, 0.32, 1)";
const ROW_MS = 180;
const ENTER_MS = 150;

export type MotionLevel = "full" | "fade" | "none";

/** Calm turns motion off. Reduced motion keeps opacity only. */
export function motionLevel(): MotionLevel {
  if (typeof window === "undefined" || typeof Element.prototype.animate !== "function") {
    return "none";
  }
  if (document.documentElement.dataset.calm === "true") return "none";
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "fade" : "full";
}

/** The rows' full box, so a row shrinks to nothing instead of stopping at its padding. */
function rowFrame(row: HTMLElement): Keyframe {
  const style = getComputedStyle(row);
  return {
    height: `${row.offsetHeight}px`,
    paddingTop: style.paddingTop,
    paddingBottom: style.paddingBottom,
    marginTop: style.marginTop,
    marginBottom: style.marginBottom,
    opacity: 1,
  };
}

const CLOSED: Keyframe = {
  height: "0px",
  paddingTop: "0px",
  paddingBottom: "0px",
  marginTop: "0px",
  marginBottom: "0px",
  opacity: 0,
};

function animateRows(rows: readonly HTMLElement[], closing: boolean, level: MotionLevel) {
  return rows.map((row) => {
    const keyframes = level === "full" ? [rowFrame(row), CLOSED] : [{ opacity: 1 }, { opacity: 0 }];
    // overflow clip keeps the row's content inside its shrinking box.
    return row.animate(
      level === "full" ? keyframes.map((frame) => ({ ...frame, overflow: "clip" })) : keyframes,
      {
        duration: ROW_MS,
        easing: EASE_OUT_STRONG,
        direction: closing ? "normal" : "reverse",
        fill: closing ? "forwards" : "none",
      },
    );
  });
}

const pending = new Set<string>();

/**
 * Open or close a group of rows with motion. Closing shrinks the rows that leave, then runs
 * `commit`, so React unmounts them after the motion. Opening runs `commit` first, then grows the
 * new rows. `rows` reads the group's row elements from the DOM. `stays` marks a row that remains
 * when the group is closed (the open chat, the current page). A second toggle of the same `key`
 * while it closes is ignored, so a double click cannot reopen a half-closed group.
 */
export function toggleGroupWithMotion(options: {
  readonly key: string;
  readonly expanding: boolean;
  readonly rows: () => HTMLElement[];
  readonly stays?: (row: HTMLElement) => boolean;
  readonly commit: () => void;
}): void {
  const { key, expanding, rows, stays, commit } = options;
  if (pending.has(key)) return;
  const level = motionLevel();
  if (level === "none") {
    commit();
    return;
  }
  if (expanding) {
    const before = new Set(rows());
    flushSync(commit);
    animateRows(
      rows().filter((row) => !before.has(row)),
      false,
      level,
    );
    return;
  }
  const leaving = rows().filter((row) => !stays?.(row));
  if (leaving.length === 0) {
    commit();
    return;
  }
  pending.add(key);
  const animations = animateRows(leaving, true, level);
  // A hidden window pauses the animation clock, so `finished` may never resolve. The timeout
  // still commits the close.
  void Promise.race([
    Promise.all(animations.map((animation) => animation.finished)).catch(() => undefined),
    new Promise((resolve) => setTimeout(resolve, ROW_MS + 100)),
  ]).then(() => {
    pending.delete(key);
    flushSync(commit);
    // A row that React kept mounted must not stay at zero height.
    for (const animation of animations) animation.cancel();
  });
}

/** Rows that follow `heading` as siblings, up to the first element that `isRow` rejects. */
export function rowsAfter(
  heading: Element | null | undefined,
  isRow: (element: HTMLElement) => boolean,
): HTMLElement[] {
  const found: HTMLElement[] = [];
  let next = (heading?.nextElementSibling ?? null) as HTMLElement | null;
  while (next && isRow(next)) {
    found.push(next);
    next = next.nextElementSibling as HTMLElement | null;
  }
  return found;
}

/** The new chat fades in and moves up 6 px. Reduced motion fades only. */
export function enterView(element: HTMLElement | null): void {
  const level = motionLevel();
  if (!element || level === "none") return;
  element.animate(
    level === "full"
      ? [
          { opacity: 0, translate: "0 6px" },
          { opacity: 1, translate: "0 0" },
        ]
      : [{ opacity: 0 }, { opacity: 1 }],
    { duration: ENTER_MS, easing: EASE_OUT_STRONG },
  );
}
