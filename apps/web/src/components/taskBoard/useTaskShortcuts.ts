import { useEffect, useState } from "react";

import {
  parseShortcutsEnabled,
  resolveShortcut,
  serializeShortcutsEnabled,
  SHORTCUTS_KEY,
} from "./taskShortcuts.logic";

const EDITABLE =
  "input, textarea, select, [contenteditable], [role=dialog], [role=menu], [role=listbox]";

function readEnabled(): boolean {
  try {
    return parseShortcutsEnabled(window.localStorage.getItem(SHORTCUTS_KEY));
  } catch {
    return true;
  }
}

/** The single-key shortcut switch (WCAG 2.1.4). It is on by default and the user can turn it off. */
export function useShortcutsEnabled() {
  const [enabled, setEnabledState] = useState(readEnabled);
  const setEnabled = (next: boolean) => {
    setEnabledState(next);
    try {
      window.localStorage.setItem(SHORTCUTS_KEY, serializeShortcutsEnabled(next));
    } catch {
      // The switch still works for this visit when the store is blocked.
    }
  };
  return { enabled, setEnabled };
}

const focusedRow = () => document.activeElement?.closest<HTMLElement>("[data-row-id]") ?? null;

/** Moves the row focus the way the arrow keys do, so j and k share the table's own navigation. */
function moveRow(key: "ArrowDown" | "ArrowUp") {
  const row = focusedRow();
  if (row) {
    row.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
    return;
  }
  document.querySelector<HTMLElement>('[data-row-id][tabindex="0"]')?.focus();
}

/**
 * Binds the Tasks single-key shortcuts. Keys typed into a field, a dialog or an open menu stay
 * there. The handlers must be stable.
 */
export function useTaskShortcuts(input: {
  readonly enabled: boolean;
  readonly onSearch: () => void;
  readonly onNew: () => void;
  readonly onHelp: () => void;
}) {
  const { enabled, onSearch, onNew, onHelp } = input;
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || !(event.target instanceof Element)) return;
      const action = resolveShortcut(
        {
          key: event.key,
          ctrlKey: event.ctrlKey,
          metaKey: event.metaKey,
          altKey: event.altKey,
          inEditable: event.target.closest(EDITABLE) !== null,
        },
        enabled,
      );
      if (action === null) return;
      event.preventDefault();
      switch (action) {
        case "search":
          return onSearch();
        case "new":
          return onNew();
        case "help":
          return onHelp();
        case "next":
          return moveRow("ArrowDown");
        case "previous":
          return moveRow("ArrowUp");
        case "toggleSelect":
          return focusedRow()
            ?.closest("[role=row]")
            ?.querySelector<HTMLElement>("[data-row-check]")
            ?.click();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [enabled, onSearch, onNew, onHelp]);
}
