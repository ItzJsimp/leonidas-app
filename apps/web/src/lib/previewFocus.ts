import { focusedDocument } from "../threadPopoutStore";
import { isElementOfAnyWindow } from "./ownerWindow";

/** Files panel root. Ctrl+S and Ctrl+F inside it belong to the open file, not to the chat. */
export const FILES_PANEL_ATTRIBUTE = "data-files-panel";

export function isInFilesPanel(target: EventTarget | null): boolean {
  return isElementOfAnyWindow(target) && target.closest(`[${FILES_PANEL_ATTRIBUTE}]`) !== null;
}

export function isPreviewFocused(): boolean {
  const activeElement = focusedDocument().activeElement;
  if (!(activeElement instanceof HTMLElement)) return false;
  if (!activeElement.isConnected) return false;
  if (activeElement.tagName.toLowerCase() === "webview") return true;
  return activeElement.closest("[data-preview-panel-mode]") !== null;
}
