import { takesCard, type Duty, type DutyCard } from "./duty.ts";

export interface FinishedCard extends DutyCard {
  readonly passedGates: boolean;
  /** Dollars the finished run cost, from the Task ledger. */
  readonly cost: number;
}

/**
 * F4: replay a Duty on the last 20 finished cards with no model call. A card counts when the Duty
 * would have taken it (its Stage, its Assignee); the estimate is what those runs cost then.
 */
export function dryRun(duty: Duty, finished: ReadonlyArray<FinishedCard>) {
  const sample = finished.slice(-20);
  const taken = sample.filter((card) => takesCard(duty, { ...card, status: "open" }));
  const passed = taken.filter((card) => card.passedGates).length;
  return {
    sampled: sample.length,
    wouldTake: taken.length,
    passRate: taken.length === 0 ? null : passed / taken.length,
    estimatedCost: taken.reduce((sum, card) => sum + card.cost, 0),
  };
}
