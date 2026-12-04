import { type CSSProperties, type MouseEvent, type PointerEvent, useRef, useState } from "react";

type Offset = { readonly x: number; readonly y: number };
const HOME: Offset = { x: 0, y: 0 };
const SLOP_PX = 4;

/** Keep a drag of `d` pixels inside the room `before` and `after` the start spot. */
export const clampDrag = (d: number, before: number, after: number) =>
  Math.min(Math.max(d, -before), after);

const read = (key: string): Offset => {
  try {
    const value = JSON.parse(localStorage.getItem(key) ?? "null") as Partial<Offset> | null;
    return typeof value?.x === "number" && typeof value.y === "number"
      ? { x: value.x, y: value.y }
      : HOME;
  } catch {
    return HOME;
  }
};

const write = (key: string, offset: Offset) => {
  try {
    localStorage.setItem(key, JSON.stringify(offset));
  } catch {
    // A full or blocked store only loses the saved spot.
  }
};

/**
 * Lets a fixed pill be dragged out of the way. The spot is saved under `storageKey` and kept
 * inside the window. A double click puts the pill back. A drag never counts as a click on the
 * pill's buttons.
 */
export function useDraggablePill(storageKey: string) {
  const [offset, setOffset] = useState(() => read(storageKey));
  const drag = useRef<{
    x: number;
    y: number;
    start: Offset;
    room: { l: number; t: number; r: number; b: number };
    last: Offset;
    moved: boolean;
  } | null>(null);

  const handlers = {
    onPointerDown: (event: PointerEvent<HTMLElement>) => {
      // The pill must not take focus from the composer.
      event.preventDefault();
      const rect = event.currentTarget.getBoundingClientRect();
      drag.current = {
        x: event.clientX,
        y: event.clientY,
        start: offset,
        room: {
          l: rect.left,
          t: rect.top,
          r: window.innerWidth - rect.right,
          b: window.innerHeight - rect.bottom,
        },
        last: offset,
        moved: false,
      };
    },
    onPointerMove: (event: PointerEvent<HTMLElement>) => {
      const d = drag.current;
      if (!d) return;
      const dx = event.clientX - d.x;
      const dy = event.clientY - d.y;
      if (!d.moved && Math.abs(dx) + Math.abs(dy) < SLOP_PX) return;
      // Capture only now: capturing on press would send the click to the pill, not its button.
      event.currentTarget.setPointerCapture(event.pointerId);
      d.moved = true;
      d.last = {
        x: d.start.x + clampDrag(dx, d.room.l, d.room.r),
        y: d.start.y + clampDrag(dy, d.room.t, d.room.b),
      };
      setOffset(d.last);
    },
    onPointerUp: () => {
      if (drag.current?.moved) write(storageKey, drag.current.last);
    },
    // After a drag the browser still sends a click to the button under the mouse.
    onClickCapture: (event: MouseEvent) => {
      if (drag.current?.moved) {
        event.stopPropagation();
        event.preventDefault();
      }
      drag.current = null;
    },
    onDoubleClick: (event: MouseEvent) => {
      if ((event.target as HTMLElement).closest("button")) return;
      setOffset(HOME);
      write(storageKey, HOME);
    },
  };

  const style: CSSProperties = { transform: `translate(${offset.x}px, ${offset.y}px)` };
  return { handlers, style };
}
