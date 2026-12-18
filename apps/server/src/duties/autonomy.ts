import type { AutonomyLevel } from "./duty.ts";

export const CLEAN_RUNS_TO_PROMOTE = 5;

export interface Record_ {
  /** Clean runs in a row for this agent and Stage. */
  readonly cleanRuns: number;
  readonly level: AutonomyLevel;
}

export type RunEvent = "clean" | "revert" | "send-back";

/** F1: promote to Full finish after 5 clean runs; demote to Stop at review after one revert or Reviewer send-back. */
export function nextAutonomy(rec: Record_, event: RunEvent): Record_ {
  if (event !== "clean") return { cleanRuns: 0, level: "stop-at-review" };
  const cleanRuns = rec.cleanRuns + 1;
  return {
    cleanRuns,
    level: cleanRuns >= CLEAN_RUNS_TO_PROMOTE ? "full-finish" : rec.level,
  };
}
