import type { ServerProviderUsageWindow } from "@t3tools/contracts";
import { evaluatePredictiveQuota } from "@t3tools/shared/predictiveQuotaHandoff";

import type { ProviderFailoverTarget } from "./providerFailover";

export interface QuotaPreflightAdvice {
  readonly target: ProviderFailoverTarget;
  readonly usedPercent: number | null;
}

/**
 * Warns before the next turn when the current account is about to run out, so
 * the switch lands on the next send instead of after a turn has already stopped.
 * An exhausted account stays with the usage-limit banner, which handles a stopped turn.
 */
export function getQuotaPreflightAdvice(input: {
  readonly current: {
    readonly instanceId: string;
    readonly driverKind: string;
    readonly label: string;
    readonly windows: ReadonlyArray<ServerProviderUsageWindow>;
  };
  readonly targets: ReadonlyArray<ProviderFailoverTarget>;
  readonly nowMs: number;
}): QuotaPreflightAdvice | null {
  // Targets arrive ordered with another provider first, and they already exclude exhausted accounts.
  const target = input.targets[0];
  if (target === undefined) return null;
  const evaluation = evaluatePredictiveQuota({
    currentAccount: {
      providerInstanceId: input.current.instanceId,
      accountLabel: input.current.label,
      driverKind: input.current.driverKind,
      windows: input.current.windows,
    },
    nowMs: input.nowMs,
  });
  if (evaluation.exhaustionRisk !== "imminent") return null;
  return { target, usedPercent: evaluation.currentUsedPercent };
}

/**
 * The windows that limit this model. Claude names a model's own weekly window
 * `seven_day_<model>`; Antigravity splits its windows into Gemini and other (`3p-`) models.
 */
export function windowsForModel(
  windows: ReadonlyArray<ServerProviderUsageWindow>,
  model: string,
): ReadonlyArray<ServerProviderUsageWindow> {
  const slug = model.toLowerCase();
  return windows.filter(({ id }) => {
    if (id.startsWith("seven_day_")) {
      return slug.includes(id.slice("seven_day_".length).replaceAll("_", "-"));
    }
    if (id.startsWith("3p-")) return !slug.startsWith("gemini");
    if (id.startsWith("gemini-")) return slug.startsWith(id.replace(/-(5h|weekly)$/, ""));
    return true;
  });
}

/** Percent at which the 5-hour and weekly usage warnings start. */
const USAGE_WARNING_THRESHOLDS = { session: 70, weekly: 90 } as const;

export interface UsageWarning {
  readonly session: number | null;
  readonly weekly: number | null;
}

/**
 * The 5-hour and weekly windows at or above their warning threshold, or null when neither is.
 * An exhausted account stays with the usage-limit banner, so 100% and above is left to it.
 * Monthly and other windows never warn, and a window past its reset holds an old percent.
 */
export function getUsageWarning(
  windows: ReadonlyArray<ServerProviderUsageWindow>,
  nowMs = Date.now(),
): UsageWarning | null {
  const live = windows.filter((w) => !(w.resetsAt && Date.parse(w.resetsAt) <= nowMs));
  const busiest = (kind: keyof typeof USAGE_WARNING_THRESHOLDS) => {
    const used = Math.max(-1, ...live.filter((w) => w.kind === kind).map((w) => w.usedPercent));
    return used >= USAGE_WARNING_THRESHOLDS[kind] && used < 100 ? used : null;
  };
  const session = busiest("session");
  const weekly = busiest("weekly");
  return session === null && weekly === null ? null : { session, weekly };
}
