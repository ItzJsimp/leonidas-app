import type { CostEstimate } from "@t3tools/contracts";
import { formatUsd } from "@t3tools/shared/usageFormat";

/** A cost as a short phrase. Null when nothing is priced and nothing is known to be missing. */
export function costText(cost: CostEstimate | undefined): string | null {
  if (cost === undefined) return null;
  const { usd, partial } = cost;
  if (usd === null) return partial ? "cost unknown" : null;
  if (usd < 0.005) return partial ? "cost unknown" : "under $0.01";
  return `${partial ? "at least" : "about"} ${formatUsd(usd)}`;
}

/** The helpers' share: the whole minus the chat's own part, so the two always add up. */
export function helpersShare(total: CostEstimate, own: CostEstimate): CostEstimate {
  return {
    usd: total.usd === null ? null : Math.max(0, total.usd - (own.usd ?? 0)),
    partial: total.partial,
  };
}
