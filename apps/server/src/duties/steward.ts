/** Steward script checks (zero model calls). An agent wakes only for what these cannot settle. */

export interface BoardCard {
  readonly slug: string;
  readonly title: string;
  readonly createdBy: string | null;
  readonly createdAt: string;
  readonly parent: string | null;
  readonly status: string;
  readonly runStartedAt: string | null;
}

const norm = (title: string) =>
  title
    .toLowerCase()
    .replace(/[^a-z0-9 ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

/** Groups of open cards whose titles match after normalizing. Each group has 2 or more slugs. */
export function findDuplicates(cards: ReadonlyArray<BoardCard>): string[][] {
  const groups = new Map<string, string[]>();
  for (const card of cards) {
    if (card.status === "done") continue;
    const key = norm(card.title);
    if (key === "") continue;
    groups.set(key, [...(groups.get(key) ?? []), card.slug]);
  }
  return [...groups.values()].filter((group) => group.length > 1);
}

/** Cards in a parent chain deeper than `maxDepth`, or in a cycle: an endless card loop. */
export function findLoops(cards: ReadonlyArray<BoardCard>, maxDepth = 4): string[] {
  const parentOf = new Map(cards.map((card) => [card.slug, card.parent]));
  const bad: string[] = [];
  for (const card of cards) {
    let depth = 0;
    let at: string | null = card.slug;
    const seen = new Set<string>();
    while (at !== null && depth <= maxDepth) {
      if (seen.has(at)) {
        depth = maxDepth + 1;
        break;
      }
      seen.add(at);
      at = parentOf.get(at) ?? null;
      depth += 1;
    }
    if (depth > maxDepth) bad.push(card.slug);
  }
  return bad;
}

/** Running cards older than `maxMinutes`. */
export function findStuckRuns(cards: ReadonlyArray<BoardCard>, now: Date, maxMinutes = 60) {
  return cards
    .filter(
      (card) =>
        card.status === "running" &&
        card.runStartedAt !== null &&
        now.getTime() - Date.parse(card.runStartedAt) > maxMinutes * 60_000,
    )
    .map((card) => card.slug);
}

/** Agents over their daily new-card cap, from today's creations. */
export function overNewCardCap(
  cards: ReadonlyArray<BoardCard>,
  caps: Readonly<Record<string, number>>,
  day: string,
): string[] {
  const counts = new Map<string, number>();
  for (const card of cards) {
    if (card.createdBy !== null && card.createdAt.startsWith(day)) {
      counts.set(card.createdBy, (counts.get(card.createdBy) ?? 0) + 1);
    }
  }
  return [...counts].filter(([agent, n]) => n > (caps[agent] ?? 0)).map(([agent]) => agent);
}

export interface GateResult {
  readonly gate: string;
  readonly passed: boolean;
}

/**
 * F5: an agent claim alone never closes a card. The Steward reruns the gates (`rerun`) and the
 * card closes only when every gate passes. `claimedDone` is deliberately not an input.
 */
export function canClose(rerun: ReadonlyArray<GateResult>): boolean {
  return rerun.length > 0 && rerun.every((gate) => gate.passed);
}
