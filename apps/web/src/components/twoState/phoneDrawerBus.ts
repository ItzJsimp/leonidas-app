// The phone tab bar's "More" tab opens the menu drawer. The drawer owns its open state, so the
// tab bar asks it through an event, as the command palette does.
const OPEN_EVENT = "leonidas:open-phone-drawer";

export function openPhoneDrawer(): void {
  window.dispatchEvent(new Event(OPEN_EVENT));
}

export function onOpenPhoneDrawer(listener: () => void): () => void {
  window.addEventListener(OPEN_EVENT, listener);
  return () => window.removeEventListener(OPEN_EVENT, listener);
}
