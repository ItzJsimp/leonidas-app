/**
 * Ranks the models a user can run for one spawn trigger. Pure: the caller
 * supplies scores, prices, quota and run history, and the user's overrides.
 *
 * Order: pinned models, then models that fit the trigger (score within
 * FIT_SHARE of the best) cheapest first, then the rest by score. Banned models
 * and accounts near their limit are skipped.
 */

export const SPAWN_TRIGGERS = [
  "search",
  "slices",
  "review",
  "longRun",
  "plannedExecution",
] as const;
export type SpawnTrigger = (typeof SPAWN_TRIGGERS)[number];

/** Score metrics per trigger, best match first. Each model is compared on one metric only: sources keep their own scales. */
const SCORE_KEYS: Record<SpawnTrigger, ReadonlyArray<string>> = {
  search: ["benchLm:overall", "aa:index"],
  slices: ["benchLm:category:coding", "aa:coding", "benchLm:overall"],
  review: ["benchLm:category:reasoning", "aa:index", "benchLm:overall"],
  longRun: ["benchLm:overall", "aa:index"],
  plannedExecution: ["benchLm:category:coding", "aa:coding", "benchLm:overall"],
};

export const CHEAP_OUTPUT_USD_PER_MILLION = 5;
/** shortcut: one flat per-run limit for every trigger, replace with a per-trigger limit once run data shows real spreads. */
export const CHEAP_MEASURED_USD_PER_RUN = 0.1;
export const MEASURED_RUNS_REQUIRED = 20;
export const NEAR_LIMIT_QUOTA_PERCENT = 10;
const FIT_SHARE = 0.85;
const CHEAP_EFFORTS = new Set(["low", "medium"]);

export interface RankCandidate {
  readonly providerInstanceId: string;
  readonly model: string;
  readonly effort?: string;
  /** Benchmark values by metric key; a metric the sources never measured is absent. */
  readonly scores: Readonly<Record<string, number>>;
  readonly outputPriceUsd?: number;
  /** Share of the account's limit still free, 0 to 100. Absent means unknown, which does not skip. */
  readonly quotaLeftPercent?: number;
  readonly runs?: number;
  readonly medianCostUsdPerRun?: number;
}

export interface RankOverrides {
  /** Model ids that never rank. */
  readonly banned?: ReadonlyArray<string>;
  /** Model ids that rank first, in this order. */
  readonly pinned?: ReadonlyArray<string>;
}

export interface RankedModel {
  readonly candidate: RankCandidate;
  readonly tier: "cheap" | "paid";
  /** Why the tier was chosen: the price rule, or the measured cost after enough runs. */
  readonly tierBasis: "price" | "measured";
  readonly pinned: boolean;
  readonly fit: boolean;
  readonly score: number | undefined;
}

export interface SkippedModel {
  readonly candidate: RankCandidate;
  readonly reason: "banned" | "near-limit";
}

export interface RankResult {
  /** The metric every ranked model was compared on; null when no metric covers half of them. */
  readonly scoreKey: string | null;
  readonly ranked: ReadonlyArray<RankedModel>;
  readonly skipped: ReadonlyArray<SkippedModel>;
}

/** After MEASURED_RUNS_REQUIRED runs the model's own cost per run decides; before that the price and effort rule does. */
export function cheapTierOf(candidate: RankCandidate): Pick<RankedModel, "tier" | "tierBasis"> {
  if (
    (candidate.runs ?? 0) >= MEASURED_RUNS_REQUIRED &&
    candidate.medianCostUsdPerRun !== undefined
  ) {
    return {
      tier: candidate.medianCostUsdPerRun < CHEAP_MEASURED_USD_PER_RUN ? "cheap" : "paid",
      tierBasis: "measured",
    };
  }
  const effortOk = candidate.effort === undefined || CHEAP_EFFORTS.has(candidate.effort);
  const priceOk =
    candidate.outputPriceUsd !== undefined &&
    candidate.outputPriceUsd < CHEAP_OUTPUT_USD_PER_MILLION;
  return { tier: effortOk && priceOk ? "cheap" : "paid", tierBasis: "price" };
}

export function rankModelsForTrigger(input: {
  readonly trigger: SpawnTrigger;
  readonly candidates: ReadonlyArray<RankCandidate>;
  readonly overrides?: RankOverrides;
}): RankResult {
  const banned = new Set(input.overrides?.banned ?? []);
  const pinned = input.overrides?.pinned ?? [];
  const skipped: SkippedModel[] = [];
  const usable: RankCandidate[] = [];
  for (const candidate of input.candidates) {
    if (banned.has(candidate.model)) skipped.push({ candidate, reason: "banned" });
    else if (
      candidate.quotaLeftPercent !== undefined &&
      candidate.quotaLeftPercent < NEAR_LIMIT_QUOTA_PERCENT
    ) {
      skipped.push({ candidate, reason: "near-limit" });
    } else usable.push(candidate);
  }

  const scoreKey =
    SCORE_KEYS[input.trigger].find(
      (key) =>
        usable.filter((candidate) => candidate.scores[key] !== undefined).length * 2 >=
          usable.length && usable.length > 0,
    ) ?? null;
  const scoreOf = (candidate: RankCandidate) =>
    scoreKey === null ? undefined : candidate.scores[scoreKey];
  const best = Math.max(0, ...usable.map((candidate) => scoreOf(candidate) ?? 0));

  const rows: RankedModel[] = usable.map((candidate) => {
    const score = scoreOf(candidate);
    return {
      candidate,
      ...cheapTierOf(candidate),
      pinned: pinned.includes(candidate.model),
      fit: score !== undefined && score >= best * FIT_SHARE,
      score,
    };
  });

  // Unknown price sorts last inside its group.
  const price = (row: RankedModel) => row.candidate.outputPriceUsd ?? Number.POSITIVE_INFINITY;
  const group = (row: RankedModel) => (row.fit ? (row.tier === "cheap" ? 0 : 1) : 2);
  const ranked = rows.toSorted((a, b) => {
    if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
    if (a.pinned && b.pinned)
      return pinned.indexOf(a.candidate.model) - pinned.indexOf(b.candidate.model);
    return (
      group(a) - group(b) ||
      (group(a) < 2 ? price(a) - price(b) : 0) ||
      (b.score ?? -1) - (a.score ?? -1)
    );
  });
  return { scoreKey, ranked, skipped };
}

const OUTPUT_PRICE_KEYS = ["benchLm:price:output", "aa:price:output"] as const;

/** Joins a benchmark row to a model: every source's values, and the first published output price. */
export function candidateFromBenchmarks(
  base: Pick<RankCandidate, "providerInstanceId" | "model" | "quotaLeftPercent">,
  matches: ReadonlyArray<{ readonly entry: { readonly values: Readonly<Record<string, number>> } }>,
): RankCandidate {
  const scores = Object.assign({}, ...matches.map((match) => match.entry.values)) as Record<
    string,
    number
  >;
  const priceKey = OUTPUT_PRICE_KEYS.find((key) => scores[key] !== undefined);
  return {
    providerInstanceId: base.providerInstanceId,
    model: base.model,
    scores,
    ...(priceKey === undefined ? {} : { outputPriceUsd: scores[priceKey] }),
    ...(base.quotaLeftPercent === undefined ? {} : { quotaLeftPercent: base.quotaLeftPercent }),
  };
}
