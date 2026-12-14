import { assert, describe, it } from "@effect/vitest";

import {
  candidateFromBenchmarks,
  cheapTierOf,
  rankModelsForTrigger,
  type RankCandidate,
} from "./modelRanking.ts";

const model = (name: string, extra: Partial<RankCandidate> = {}): RankCandidate => ({
  providerInstanceId: "p",
  model: name,
  scores: { "benchLm:category:coding": 80 },
  outputPriceUsd: 1,
  ...extra,
});

const order = (result: ReturnType<typeof rankModelsForTrigger>) =>
  result.ranked.map((row) => row.candidate.model);

describe("rankModelsForTrigger", () => {
  it("puts the cheapest model that fits first and a strong paid model after it", () => {
    const result = rankModelsForTrigger({
      trigger: "plannedExecution",
      candidates: [
        model("frontier", { scores: { "benchLm:category:coding": 95 }, outputPriceUsd: 25 }),
        model("mini", { scores: { "benchLm:category:coding": 85 }, outputPriceUsd: 2 }),
        model("nano", { scores: { "benchLm:category:coding": 40 }, outputPriceUsd: 0.2 }),
      ],
    });
    assert.deepStrictEqual(order(result), ["mini", "frontier", "nano"]);
    assert.equal(result.scoreKey, "benchLm:category:coding");
    assert.equal(result.ranked[0]?.tier, "cheap");
    assert.equal(result.ranked[1]?.tier, "paid");
  });

  it("skips banned models and accounts near their limit", () => {
    const result = rankModelsForTrigger({
      trigger: "slices",
      candidates: [model("a"), model("b", { quotaLeftPercent: 5 }), model("c")],
      overrides: { banned: ["c"] },
    });
    assert.deepStrictEqual(order(result), ["a"]);
    assert.deepStrictEqual(
      result.skipped.map((row) => [row.candidate.model, row.reason]),
      [
        ["b", "near-limit"],
        ["c", "banned"],
      ],
    );
  });

  it("ranks pinned models first, in pin order, but never a banned or near-limit one", () => {
    const result = rankModelsForTrigger({
      trigger: "slices",
      candidates: [
        model("cheap", { outputPriceUsd: 0.5 }),
        model("pinA", { outputPriceUsd: 30 }),
        model("pinB", { outputPriceUsd: 30, quotaLeftPercent: 3 }),
      ],
      overrides: { pinned: ["pinB", "pinA"] },
    });
    assert.deepStrictEqual(order(result), ["pinA", "cheap"]);
  });

  it("applies the price rule: under $5 per million at low or medium effort", () => {
    const tier = (extra: Partial<RankCandidate>) => cheapTierOf(model("m", extra)).tier;
    assert.equal(tier({ outputPriceUsd: 4.99, effort: "medium" }), "cheap");
    assert.equal(tier({ outputPriceUsd: 4.99 }), "cheap");
    assert.equal(tier({ outputPriceUsd: 5 }), "paid");
    assert.equal(tier({ outputPriceUsd: 1, effort: "high" }), "paid");
    assert.equal(cheapTierOf({ providerInstanceId: "p", model: "m", scores: {} }).tier, "paid");
  });

  it("lets measured cost decide the tier after 20 runs, not before", () => {
    const priced = { outputPriceUsd: 1, effort: "low" };
    const before = cheapTierOf(model("m", { ...priced, runs: 19, medianCostUsdPerRun: 2 }));
    assert.deepStrictEqual(before, { tier: "cheap", tierBasis: "price" });
    const costly = cheapTierOf(model("m", { ...priced, runs: 20, medianCostUsdPerRun: 2 }));
    assert.deepStrictEqual(costly, { tier: "paid", tierBasis: "measured" });
    const thrifty = cheapTierOf(
      model("m", { outputPriceUsd: 20, effort: "high", runs: 20, medianCostUsdPerRun: 0.01 }),
    );
    assert.deepStrictEqual(thrifty, { tier: "cheap", tierBasis: "measured" });
  });

  it("falls back to the next score metric and puts unscored models last", () => {
    const result = rankModelsForTrigger({
      trigger: "slices",
      candidates: [
        model("unscored", { scores: {}, outputPriceUsd: 0.1 }),
        model("a", { scores: { "benchLm:overall": 70 } }),
        model("b", { scores: { "benchLm:overall": 90 }, outputPriceUsd: 3 }),
      ],
    });
    assert.equal(result.scoreKey, "benchLm:overall");
    assert.deepStrictEqual(order(result), ["b", "a", "unscored"]);
  });

  it("handles an empty list", () => {
    assert.deepStrictEqual(rankModelsForTrigger({ trigger: "review", candidates: [] }), {
      scoreKey: null,
      ranked: [],
      skipped: [],
    });
  });
});

describe("candidateFromBenchmarks", () => {
  it("merges every source's values and takes the first output price", () => {
    const candidate = candidateFromBenchmarks(
      { providerInstanceId: "p", model: "m", quotaLeftPercent: 40 },
      [
        { entry: { values: { "benchLm:overall": 80, "aa:price:output": 3 } } },
        { entry: { values: { "aa:index": 55, "benchLm:price:output": 2 } } },
      ],
    );
    assert.deepStrictEqual(candidate, {
      providerInstanceId: "p",
      model: "m",
      scores: {
        "benchLm:overall": 80,
        "aa:price:output": 3,
        "aa:index": 55,
        "benchLm:price:output": 2,
      },
      outputPriceUsd: 2,
      quotaLeftPercent: 40,
    });
  });

  it("leaves price and quota out when unknown", () => {
    assert.deepStrictEqual(candidateFromBenchmarks({ providerInstanceId: "p", model: "m" }, []), {
      providerInstanceId: "p",
      model: "m",
      scores: {},
    });
  });
});
