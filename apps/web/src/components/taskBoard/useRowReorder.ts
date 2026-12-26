import { useEffect, useRef, type KeyboardEvent, type PointerEvent } from "react";

import { useMediaQuery } from "~/hooks/useMediaQuery";
import { useStableCallback } from "~/hooks/useStableCallback";

import { dropIndex } from "./taskRank.logic";
import type { ListGroup } from "./taskRows";

// A press becomes a drag only after the pointer moves this far.
const DRAG_START_PX = 4;
// Near the top or bottom edge, the list scrolls by up to MAX_SCROLL_PX each frame.
const EDGE_PX = 56;
const MAX_SCROLL_PX = 20;
// A press on a control inside a row stays that control's press. The title button can drag.
const CONTROLS = "button:not([data-row-id]),input,textarea,a,[role=checkbox]";

/** A row moves to `index` among its group's ids, counted without the row itself. */
export type RowMove = (orderedIds: ReadonlyArray<string>, id: string, index: number) => void;

/**
 * Manual order for one view: drag a row, or press Alt+Up or Alt+Down, inside its own group. A
 * phone has no drag; its rows use `step` from buttons. The drag writes styles only, so React does
 * not render until the drop.
 */
export function useRowReorder(input: {
  readonly groups: ReadonlyArray<ListGroup>;
  readonly onMove: RowMove;
  readonly scroller: () => HTMLElement | null;
}) {
  const coarse = useMediaQuery("(pointer: coarse)");
  const small = useMediaQuery("max-sm");
  const touch = coarse || small;
  const lineRef = useRef<HTMLDivElement>(null);
  const cancel = useRef<(() => void) | null>(null);
  useEffect(() => () => cancel.current?.(), []);

  const idsOf = (id: string) =>
    input.groups
      .find((group) => group.tasks.some((task) => task.id === id))
      ?.tasks.map((t) => t.id);
  const place = useStableCallback((id: string, overId: string, edge: "before" | "after") => {
    const ids = idsOf(id);
    const index = ids ? dropIndex(ids, id, overId, edge) : null;
    if (ids && index !== null) input.onMove(ids, id, index);
  });
  const step = useStableCallback((id: string, direction: -1 | 1) => {
    const ids = idsOf(id);
    const over = ids?.[ids.indexOf(id) + direction];
    if (over !== undefined) place(id, over, direction < 0 ? "before" : "after");
  });

  const onPointerDown = (event: PointerEvent<HTMLElement>) => {
    if (touch || event.button !== 0 || !(event.target instanceof Element)) return;
    const root = event.currentTarget;
    const row = event.target.closest<HTMLElement>("[data-drag-row]");
    const id = row?.dataset.dragRow;
    if (!row || !id || event.target.closest(CONTROLS)) return;
    const ids = idsOf(id);
    if (!ids) return;
    const view = root.ownerDocument.defaultView ?? window;
    const origin = { x: event.clientX, y: event.clientY };
    const pointer = { ...origin };
    let dragging = false;
    let frame = 0;
    let drop: { overId: string; edge: "before" | "after" } | null = null;

    const tick = () => {
      frame = 0;
      let speed = 0;
      const list = input.scroller();
      if (list) {
        const rect = list.getBoundingClientRect();
        const up = rect.top + EDGE_PX - pointer.y;
        const depth = Math.max(up, pointer.y - (rect.bottom - EDGE_PX));
        if (depth > 0) {
          speed = Math.ceil((MAX_SCROLL_PX * Math.min(depth, EDGE_PX)) / EDGE_PX);
          list.scrollTop += up > 0 ? -speed : speed;
        }
      }
      const over = root.ownerDocument
        .elementFromPoint(pointer.x, pointer.y)
        ?.closest<HTMLElement>("[data-drag-row]");
      const overId = over?.dataset.dragRow;
      const line = lineRef.current;
      drop = null;
      if (over && overId && root.contains(over)) {
        const rect = over.getBoundingClientRect();
        const edge = pointer.y < rect.top + rect.height / 2 ? "before" : "after";
        if (dropIndex(ids, id, overId, edge) !== null) {
          drop = { overId, edge };
          const top =
            (edge === "before" ? rect.top : rect.bottom) - root.getBoundingClientRect().top;
          if (line) line.style.transform = `translateY(${top - 1}px)`;
        }
      }
      if (line) line.hidden = drop === null;
      // The list keeps scrolling while the pointer rests at its edge.
      if (speed !== 0) frame = view.requestAnimationFrame(tick);
    };
    // The click that ends a drag must not open the task.
    const swallow = (click: Event) => {
      click.stopPropagation();
      click.preventDefault();
    };
    const onMove = (move: globalThis.PointerEvent) => {
      pointer.x = move.clientX;
      pointer.y = move.clientY;
      if (!dragging) {
        if (Math.hypot(pointer.x - origin.x, pointer.y - origin.y) < DRAG_START_PX) return;
        dragging = true;
        row.style.opacity = "0.4";
      }
      if (!frame) frame = view.requestAnimationFrame(tick);
    };
    const finish = (commit: boolean) => {
      view.removeEventListener("pointermove", onMove);
      view.removeEventListener("pointerup", onUp);
      view.removeEventListener("pointercancel", onCancel);
      view.removeEventListener("keydown", onKey, true);
      if (frame) view.cancelAnimationFrame(frame);
      cancel.current = null;
      if (!dragging) return;
      row.style.opacity = "";
      if (lineRef.current) lineRef.current.hidden = true;
      view.addEventListener("click", swallow, true);
      view.setTimeout(() => view.removeEventListener("click", swallow, true), 0);
      if (commit && drop) place(id, drop.overId, drop.edge);
    };
    const onUp = () => finish(true);
    const onCancel = () => finish(false);
    const onKey = (key: globalThis.KeyboardEvent) => {
      if (key.key !== "Escape" || !dragging) return;
      key.preventDefault();
      key.stopPropagation();
      finish(false);
    };
    view.addEventListener("pointermove", onMove);
    view.addEventListener("pointerup", onUp);
    view.addEventListener("pointercancel", onCancel);
    view.addEventListener("keydown", onKey, true);
    cancel.current = onCancel;
  };

  /** Handles Alt+Up and Alt+Down on a focused row. Returns true when the key was one of them. */
  const onKeyDown = (event: KeyboardEvent<HTMLElement>): boolean => {
    if (!event.altKey || (event.key !== "ArrowUp" && event.key !== "ArrowDown")) return false;
    if (!(event.target instanceof Element)) return false;
    const id = event.target.closest("[data-row-id]")?.getAttribute("data-row-id");
    if (!id) return false;
    event.preventDefault();
    const root = event.currentTarget;
    step(id, event.key === "ArrowUp" ? -1 : 1);
    // The row renders in its new place first, then it gets the focus back.
    requestAnimationFrame(() =>
      root.querySelector<HTMLElement>(`[data-row-id="${CSS.escape(id)}"]`)?.focus(),
    );
    return true;
  };

  return { touch, lineRef, onPointerDown, onKeyDown, step };
}
