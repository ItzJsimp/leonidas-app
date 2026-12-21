import type {
  DutiesConfigureInput,
  DutiesDryRunResult,
  DutiesStatusResult,
  ServerProvider,
} from "@t3tools/contracts";

import { connectedModelGroups } from "./modelOptions.logic";

export const DUTY_STAGES = [
  { value: "todo", label: "To do" },
  { value: "review", label: "Review" },
] as const;

/** Text fields, so a half-typed number is not lost. Empty means the brake is off. */
export interface DutyDraft {
  readonly onDuty: boolean;
  readonly stage: string;
  readonly autonomy: "stop-at-review" | "full-finish";
  readonly engine: string;
  readonly quotaReservePercent: string;
  readonly dollarCap: string;
  readonly awayFrom: string;
  readonly awayTo: string;
  readonly parallelCap: string;
}

const text = (value: number | null) => (value === null ? "" : String(value));

/** A Duty is off by default: an agent with no saved Duty starts from this draft. */
export function draftFromStatus(agentId: string, status: DutiesStatusResult): DutyDraft {
  const duty = status.duties.find((item) => item.agentId === agentId);
  const { quotaReserve, dailyDollarCap, awayHours } = status.brakes;
  return {
    onDuty: duty?.onDuty ?? false,
    stage: duty?.stage ?? "todo",
    autonomy: duty?.autonomy ?? "stop-at-review",
    engine: duty?.engine ?? "auto",
    quotaReservePercent: text(quotaReserve === null ? null : Math.round(quotaReserve * 100)),
    dollarCap: text(dailyDollarCap),
    awayFrom: text(awayHours?.from ?? null),
    awayTo: text(awayHours?.to ?? null),
    parallelCap: text(status.parallelCap),
  };
}

const parse = (value: string) => (value.trim() === "" ? null : Number(value));

/** The first problem with a draft, in plain words, or null. */
export function draftProblem(draft: DutyDraft): string | null {
  const reserve = parse(draft.quotaReservePercent);
  if (reserve !== null && !(reserve >= 0 && reserve <= 100)) {
    return "Quota reserve is a percent from 0 to 100.";
  }
  const cap = parse(draft.dollarCap);
  if (cap !== null && !(cap >= 0)) return "The dollar cap cannot be negative.";
  const hours = [parse(draft.awayFrom), parse(draft.awayTo)];
  if (hours.some((hour) => hour === null) !== hours.every((hour) => hour === null)) {
    return "Set both away hours, or neither.";
  }
  if (hours.some((hour) => hour !== null && !(Number.isInteger(hour) && hour >= 0 && hour <= 23))) {
    return "Away hours are whole hours from 0 to 23.";
  }
  const parallel = parse(draft.parallelCap);
  if (parallel !== null && !(Number.isInteger(parallel) && parallel >= 1 && parallel <= 8)) {
    return "Parallel runs are a whole number from 1 to 8.";
  }
  return null;
}

/** The request for a valid draft. Call it only when `draftProblem` is null. */
export function configureInput(agentId: string, draft: DutyDraft): DutiesConfigureInput {
  const reserve = parse(draft.quotaReservePercent);
  const from = parse(draft.awayFrom);
  const to = parse(draft.awayTo);
  return {
    duty: {
      agentId,
      stage: draft.stage,
      autonomy: draft.autonomy,
      engine: draft.engine,
      onDuty: draft.onDuty,
      dailyNewCardCap: 3,
    },
    brakes: {
      quotaReserve: reserve === null ? null : reserve / 100,
      dailyDollarCap: parse(draft.dollarCap),
      awayHours: from === null || to === null ? null : { from, to },
    },
    parallelCap: parse(draft.parallelCap),
  };
}

interface EngineOption {
  readonly value: string;
  readonly label: string;
}

/** `auto`, then every model a connected account offers, as `<account>/<model>`. */
export function engineOptions(
  providers: ReadonlyArray<ServerProvider>,
): ReadonlyArray<EngineOption> {
  return [
    { value: "auto", label: "Auto (the plan with quota to spare)" },
    ...providers.flatMap((provider) =>
      connectedModelGroups([provider]).flatMap((group) =>
        group.models.map((model) => ({
          value: `${provider.instanceId}/${model.slug}`,
          label: `${group.provider}: ${model.label}`,
        })),
      ),
    ),
  ];
}

/** The dry run in plain lines for the dialog. */
export function dryRunLines(result: DutiesDryRunResult): ReadonlyArray<string> {
  if (result.sampled === 0) return ["No finished cards yet, so there is nothing to replay."];
  const taken = `It would have taken ${result.wouldTake} of the last ${result.sampled} finished cards.`;
  if (result.passRate === null) return [taken];
  return [
    taken,
    `${Math.round(result.passRate * 100)}% of those passed every Done when item.`,
    `Estimated cost: $${result.estimatedCost.toFixed(2)}.`,
  ];
}
