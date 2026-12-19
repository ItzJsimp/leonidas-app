import { create } from "zustand";

/** The open task card a chat works on: its id opens the card, its title names the work. */
export interface SidebarCard {
  readonly id: string;
  readonly title: string;
}

/** Chat id to its card. Rows read one entry, so a card change repaints one row, not the list. */
export const useSidebarCards = create<{ byThread: ReadonlyMap<string, SidebarCard> }>(() => ({
  byThread: new Map(),
}));

/**
 * Replaces the map. An entry that did not change keeps its old object, and a map with no change
 * is not stored, so a poll that finds nothing new repaints no row.
 */
export function setSidebarCards(next: ReadonlyMap<string, SidebarCard>): void {
  const { byThread } = useSidebarCards.getState();
  let same = byThread.size === next.size;
  const merged = new Map<string, SidebarCard>();
  for (const [threadId, card] of next) {
    const old = byThread.get(threadId);
    const keep = old && old.id === card.id && old.title === card.title;
    if (!keep) same = false;
    merged.set(threadId, keep ? old : card);
  }
  if (!same) useSidebarCards.setState({ byThread: merged });
}
