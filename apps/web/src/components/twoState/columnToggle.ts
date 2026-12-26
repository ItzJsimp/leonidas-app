import { flushSync } from "react-dom";

import { useTwoStateStore } from "./twoStateStore";

/** The button that brings the hidden column back. */
export const showColumnButton = () =>
  document.querySelector<HTMLElement>('[data-column-toggle="show"]');

/** Hides or shows the main column. Focus that sat on a part that is now gone moves to the other button. */
export function toggleColumn() {
  const hidden = !useTwoStateStore.getState().columnHidden;
  flushSync(() => useTwoStateStore.getState().setColumnHidden(hidden));
  const focused = document.activeElement;
  if (focused && focused !== document.body && focused.checkVisibility()) return;
  const button = hidden
    ? showColumnButton()
    : document.querySelector<HTMLElement>('[data-column-toggle="hide"]');
  button?.focus();
}
