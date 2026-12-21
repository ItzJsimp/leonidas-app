import type { DutiesConfigureInput } from "@t3tools/contracts";

import type { DutyState } from "./dutyLoop.ts";

const MAX_PARALLEL = 8;
const whole = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, Math.floor(value)));

/** Why a brake setting is not allowed, or null. */
export function brakeProblem(brakes: DutiesConfigureInput["brakes"]): string | null {
  const { quotaReserve: reserve, dailyDollarCap: cap, awayHours: away } = brakes;
  if (reserve !== null && !(reserve >= 0 && reserve <= 1)) {
    return "The quota reserve must be between 0 and 100 percent.";
  }
  if (cap !== null && !(cap >= 0)) return "The dollar cap cannot be negative.";
  if (away !== null) {
    const ok = [away.from, away.to].every(
      (hour) => Number.isInteger(hour) && hour >= 0 && hour <= 23,
    );
    if (!ok) return "Away hours must be whole hours from 0 to 23.";
  }
  return null;
}

/**
 * Saves one agent's Duty and the shared brakes into the Duty state. One Duty per agent: a new one
 * replaces the old. The parallel cap clamps to 1 to 8, and null keeps the default (6).
 */
export function applyConfigure(state: DutyState, input: DutiesConfigureInput): DutyState {
  const duty = { ...input.duty, dailyNewCardCap: whole(input.duty.dailyNewCardCap, 0, 100) };
  const { userCap: _old, ...rest } = state;
  return {
    ...rest,
    brakes: input.brakes,
    ...(input.parallelCap === null ? {} : { userCap: whole(input.parallelCap, 1, MAX_PARALLEL) }),
    duties: [...state.duties.filter((item) => item.agentId !== duty.agentId), duty],
  };
}
