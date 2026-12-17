import { useEffect } from "react";

import { useStableCallback } from "~/hooks/useStableCallback";

// Typing, menus and dialogs keep their keys.
const BUSY = 'input, textarea, select, [contenteditable="true"], [role="dialog"], [role="menu"]';

/**
 * Gmail's one-key shortcuts. `onKey` gets the key and returns true when it used it. Keys with
 * Ctrl, Alt or Meta pass through to the app.
 */
export function useMailKeys(onKey: (key: string) => boolean): void {
  const handle = useStableCallback(onKey);
  useEffect(() => {
    const listen = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey || event.defaultPrevented) return;
      if ((event.target as Element | null)?.closest?.(BUSY)) return;
      if (document.querySelector('[role="dialog"]')) return;
      if (handle(event.key)) event.preventDefault();
    };
    window.addEventListener("keydown", listen);
    return () => window.removeEventListener("keydown", listen);
  }, [handle]);
}
