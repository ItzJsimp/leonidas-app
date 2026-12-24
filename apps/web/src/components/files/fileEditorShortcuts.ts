import { useEffect, type RefObject } from "react";
import { isMacPlatform } from "@t3tools/shared/keybindings";

import { useStableCallback } from "~/hooks/useStableCallback";
import { isInFilesPanel } from "~/lib/previewFocus";

/** Opens Pierre's own find and replace panel, or returns to it. */
export function openFileFind(root: HTMLElement | null): void {
  const file = root?.querySelector("diffs-container")?.shadowRoot;
  const input = file?.querySelector<HTMLInputElement>("input[data-search]");
  if (input) {
    input.focus();
    input.select();
    return;
  }
  // Pierre has no method for this, only its find and replace key (mod+alt+f).
  file?.querySelector("[data-content]")?.dispatchEvent(
    new KeyboardEvent("keydown", {
      key: "f",
      code: "KeyF",
      altKey: true,
      [isMacPlatform(navigator.platform) ? "metaKey" : "ctrlKey"]: true,
      cancelable: true,
    }),
  );
}

export function isFileFindOpen(root: HTMLElement | null): boolean {
  return Boolean(
    root?.querySelector("diffs-container")?.shadowRoot?.querySelector("[data-search-panel]"),
  );
}

/** Ctrl+S (Cmd+S) saves and Ctrl+F (Cmd+F) finds while the Files panel has focus. */
export function useFileEditorShortcuts(options: {
  readonly onSave: () => void;
  /** The root of the text editor. Left out by surfaces with no text to search. */
  readonly findRoot?: RefObject<HTMLElement | null>;
}): void {
  const { findRoot } = options;
  const onSave = useStableCallback(options.onSave);
  useEffect(() => {
    const isMac = isMacPlatform(navigator.platform);
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.altKey || event.shiftKey || !(isMac ? event.metaKey : event.ctrlKey)) return;
      if (!isInFilesPanel(event.target)) return;
      const key = event.key.toLowerCase();
      if (key === "s") {
        event.preventDefault();
        event.stopPropagation();
        if (!event.repeat) onSave();
      } else if (findRoot && (key === "f" || (key === "h" && !isMac))) {
        event.preventDefault();
        event.stopPropagation();
        openFileFind(findRoot.current);
      }
    };
    window.addEventListener("keydown", handleKeyDown, true);
    return () => window.removeEventListener("keydown", handleKeyDown, true);
  }, [findRoot, onSave]);
}
