/** Manual row order. A rank is a number per task id; lower shows first inside its group. */
export type TaskRanks = Readonly<Record<string, number>>;

/** Gives every id a rank in this order. Other ids keep their ranks. */
export function rerank(
  ranks: TaskRanks,
  orderedIds: ReadonlyArray<string>,
): Record<string, number> {
  const next = { ...ranks };
  orderedIds.forEach((id, index) => {
    next[id] = index + 1;
  });
  return next;
}

/** The group's order after `id` moves to `index`, counted without `id` and clamped to the ends. */
export function movedOrder(orderedIds: ReadonlyArray<string>, id: string, index: number): string[] {
  const order = orderedIds.filter((item) => item !== id);
  order.splice(Math.max(0, Math.min(index, order.length)), 0, id);
  return order;
}

/**
 * Ranks after `id` moves to `index` in a group's shown order. Rows above the new place get a rank.
 * Rows below get one only when a lower row already has a rank, so the saved layout stays small and
 * old ranks do not collide.
 */
export function moveRank(
  ranks: TaskRanks,
  orderedIds: ReadonlyArray<string>,
  id: string,
  index: number,
): Record<string, number> {
  const order = movedOrder(orderedIds, id, index);
  let last = order.indexOf(id);
  order.forEach((item, position) => {
    if (ranks[item] !== undefined) last = Math.max(last, position);
  });
  return rerank(ranks, order.slice(0, last + 1));
}

/** The index a drop on the top or bottom half of `overId` means, or null when nothing moves. */
export function dropIndex(
  orderedIds: ReadonlyArray<string>,
  id: string,
  overId: string,
  edge: "before" | "after",
): number | null {
  if (overId === id || !orderedIds.includes(id)) return null;
  const rest = orderedIds.filter((item) => item !== id);
  const over = rest.indexOf(overId);
  if (over < 0) return null;
  const index = over + (edge === "after" ? 1 : 0);
  return index === orderedIds.indexOf(id) ? null : index;
}
