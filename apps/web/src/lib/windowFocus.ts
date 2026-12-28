/**
 * Marks the page while another program has the focus. The chat background stops and endless
 * animations drop to a few frames a second then: a visible window that repaints without a break
 * takes frames from a game on another screen.
 */
export function installWindowFocusMark(): void {
  const sync = () =>
    document.documentElement.toggleAttribute("data-window-unfocused", !document.hasFocus());
  window.addEventListener("focus", sync);
  window.addEventListener("blur", sync);
  sync();
}
