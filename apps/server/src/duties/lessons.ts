export interface Reject {
  readonly cardSlug: string;
  readonly failureClass: string;
}

export const REJECTS_FOR_GUARD = 2;

/** F3: failure classes rejected by a Reviewer at least twice; each becomes a draft guard card for approval. */
export function guardDrafts(
  rejects: ReadonlyArray<Reject>,
): { title: string; failureClass: string }[] {
  const counts = new Map<string, number>();
  for (const reject of rejects) {
    counts.set(reject.failureClass, (counts.get(reject.failureClass) ?? 0) + 1);
  }
  return [...counts]
    .filter(([, n]) => n >= REJECTS_FOR_GUARD)
    .map(([failureClass]) => ({
      title: `Add a guard for: ${failureClass}`,
      failureClass,
    }));
}
