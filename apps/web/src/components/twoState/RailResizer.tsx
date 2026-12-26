import { useRef, useState, type KeyboardEvent, type PointerEvent } from "react";

import { cn } from "~/lib/utils";

import {
  clampRailWidth,
  keyRailWidth,
  RAIL_DEFAULT_WIDTH,
  RAIL_MAX_WIDTH,
  RAIL_MIN_WIDTH,
} from "./shellLayout";

/** The draggable right edge of the sidebar. Double click resets it. Arrow keys step it. */
export function RailResizer({
  width,
  defaultWidth = RAIL_DEFAULT_WIDTH,
  onDrag,
  onChange,
}: {
  readonly width: number;
  readonly defaultWidth?: number;
  /** Called on every pointer move, for the live width. Nothing is stored here. */
  readonly onDrag: (width: number) => void;
  /** Called once with the final width: on pointer up, or at once for a key or double click. */
  readonly onChange: (width: number) => void;
}) {
  const [dragging, setDragging] = useState(false);
  const left = useRef(0);
  const last = useRef<number | null>(null);

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    event.preventDefault();
    // The rail starts at the left edge of its parent, so the pointer position is the new width.
    left.current = event.currentTarget.parentElement?.getBoundingClientRect().left ?? 0;
    event.currentTarget.setPointerCapture(event.pointerId);
    setDragging(true);
  };
  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (!dragging) return;
    const next = clampRailWidth(event.clientX - left.current);
    last.current = next;
    onDrag(next);
  };
  const stopDragging = (event: PointerEvent<HTMLDivElement>) => {
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    setDragging(false);
    if (last.current !== null) onChange(last.current);
    last.current = null;
  };
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const next = keyRailWidth(event.key, width);
    if (next === null) return;
    event.preventDefault();
    onChange(next);
  };

  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label="Resize sidebar"
      aria-valuemin={RAIL_MIN_WIDTH}
      aria-valuemax={RAIL_MAX_WIDTH}
      aria-valuenow={width}
      tabIndex={0}
      data-dragging={dragging ? "true" : "false"}
      className="group absolute inset-y-0 right-0 z-10 w-2 cursor-col-resize touch-none outline-none [-webkit-app-region:no-drag]"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={stopDragging}
      onPointerCancel={stopDragging}
      onDoubleClick={() => onChange(defaultWidth)}
      onKeyDown={onKeyDown}
    >
      <span
        aria-hidden
        className={cn(
          "absolute inset-y-0 right-0 w-0.5 rounded-full bg-primary opacity-0 transition-opacity group-hover:opacity-60 group-focus-visible:opacity-100 motion-reduce:transition-none",
          dragging && "opacity-100",
        )}
      />
    </div>
  );
}
