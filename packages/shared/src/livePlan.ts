/** One `## Done when` gate of a task card, numbered from 1 in file order. */
export interface PlanGate {
  readonly item: number;
  readonly text: string;
  readonly done: boolean;
}

const GATE_PREFIX = /^\s*gate\s+(\d+)\s*[:.-]\s*/i;

/** The first unticked gate: the current step of the live plan. */
export const firstOpenGate = (gates: ReadonlyArray<PlanGate>): PlanGate | undefined =>
  gates.find((gate) => !gate.done);

/**
 * Groups an agent's live to-do lines under their gate. A line that starts with "Gate N:" goes
 * under gate N, with the prefix removed. A line with no prefix, or a gate number outside
 * `1..gateCount`, goes under `firstOpen`.
 */
export function groupSubSteps(
  lines: ReadonlyArray<string>,
  gateCount: number,
  firstOpen: number,
): ReadonlyMap<number, ReadonlyArray<string>> {
  const groups = new Map<number, string[]>();
  for (const line of lines) {
    const match = GATE_PREFIX.exec(line);
    const named = match ? Number(match[1]) : 0;
    const gate = named >= 1 && named <= gateCount ? named : firstOpen;
    const text = (match ? line.slice(match[0].length) : line).trim();
    if (text === "") continue;
    groups.set(gate, [...(groups.get(gate) ?? []), text]);
  }
  return groups;
}

/** One line for a row with little room: "Gate 2 of 5: wire the button". Null with no open gate. */
export function planLine(gates: ReadonlyArray<PlanGate>): string | null {
  const current = firstOpenGate(gates);
  return current === undefined ? null : `Gate ${current.item} of ${gates.length}: ${current.text}`;
}
