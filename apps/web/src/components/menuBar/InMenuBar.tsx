import { useSyncExternalStore, type ReactNode } from "react";
import { createPortal } from "react-dom";

let slot: HTMLElement | null = null;
const listeners = new Set<() => void>();

/** The menu bar hands over the empty part of its row, where a page header can sit. */
export function setMenuBarSlot(element: HTMLElement | null) {
  slot = element;
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Renders a page header inside the menu bar row when the bar shows, else where it stands. */
export function InMenuBar({
  children,
  disabled = false,
}: {
  readonly children: ReactNode;
  readonly disabled?: boolean;
}) {
  const target = useSyncExternalStore(
    subscribe,
    () => slot,
    () => null,
  );
  return target && !disabled ? createPortal(children, target) : children;
}
