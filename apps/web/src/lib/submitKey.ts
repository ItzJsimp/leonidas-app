import type { KeyboardEvent } from "react";

/** Enter that sends the text. Not Shift+Enter, and not the Enter that picks an IME word. */
export const isSubmitEnter = (event: KeyboardEvent): boolean =>
  event.key === "Enter" &&
  !event.shiftKey &&
  !event.nativeEvent.isComposing &&
  event.keyCode !== 229;
