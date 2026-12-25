import type { ModelBenchmarkCatalog, ModelBenchmarkEntry } from "@t3tools/contracts";
import { describe, expect, it } from "vite-plus/test";

import { paretoPicks, type ValueModel } from "./paretoPicks";

const NOW = Date.parse("2026-12-24T12:00:00Z");

const aa = (name: string, effort: string | null, score: number, cost: number) =>
  ({
    source: "artificialAnalysis",
    sourceModelKey: `${name}-${effort}`,
    name: effort ? `${name} (${effort})` : name,
    ...(effort ? { effort } : {}),
    values: { "aa:index": score, "aa:cost-per-task": cost },
  }) satisfies ModelBenchmarkEntry;

const lm = (name: string, score: number, input: number, output: number) =>
  ({
    source: "benchLm",
    sourceModelKey: name,
    name,
    values: {
      "benchLm:overall": score,
      "benchLm:price:input": input,
      "benchLm:price:output": output,
    },
  }) satisfies ModelBenchmarkEntry;

const model = (
  modelId: string,
  efforts: ReadonlyArray<string> = [],
  account = "a",
): ValueModel => ({
  key: `${account}:${modelId}`,
  modelId,
  displayName: modelId,
  efforts,
});

const catalog = (
  entries: ReadonlyArray<ModelBenchmarkEntry>,
  fetchedAt = "2026-12-24T11:30:00Z",
): Pick<ModelBenchmarkCatalog, "entries" | "sources"> => ({
  entries,
  sources: (["benchLm", "artificialAnalysis"] as const).map((source) => ({
    source,
    state: "ready",
    fetchedAt,
    attribution: "x",
    url: "https://example.com",
  })),
});

const OPUS = [
  aa("Opus 5", "low", 46, 0.8),
  aa("Opus 5", "medium", 52, 1.5),
  aa("Opus 5", "high", 55, 3.5),
  aa("Opus 5", "max", 59, 10),
];
const LUNA = aa("Luna 6", null, 22, 0.02);
const SOL = aa("Sol 6", "max", 57, 0.5);
const WEAK = [aa("Weak 1", "low", 20, 2), aa("Weak 1", "high", 40, 4)];
const EFFORTS = ["low", "medium", "high", "max"];

describe("paretoPicks", () => {
  it("marks models on the line and the effort that buys the most score for its cost", () => {
    const value = paretoPicks(
      catalog([...OPUS, LUNA, ...WEAK]),
      [model("opus-5", EFFORTS), model("luna-6"), model("weak-1", ["low", "high"])],
      NOW,
    );
    expect(value.source).toBe("artificialAnalysis");
    expect([...value.onLine]).toEqual(["a:opus-5", "a:luna-6"]);
    expect(value.bestEffort.get("a:opus-5")).toBe("medium");
    // Off the line, a model still gets its own best effort.
    expect(value.bestEffort.get("a:weak-1")).toBe("high");
  });

  it("draws the line through connected models only", () => {
    const entries = catalog([...OPUS, LUNA, SOL]);
    const opus = model("opus-5", EFFORTS);
    // Sol beats every Opus effort but max, so only max stays on the line once Sol is connected.
    expect(paretoPicks(entries, [opus, model("luna-6")], NOW).bestEffort.get(opus.key)).toBe(
      "medium",
    );
    const withSol = paretoPicks(entries, [opus, model("luna-6"), model("sol-6", ["max"])], NOW);
    expect(withSol.bestEffort.get(opus.key)).toBe("max");
    expect(withSol.onLine.has("a:sol-6")).toBe(true);
  });

  it("moves the marks when a new model appears", () => {
    const models = [model("opus-5", EFFORTS), model("luna-6"), model("nova-1")];
    expect(paretoPicks(catalog([...OPUS, LUNA]), models, NOW).onLine.has("a:opus-5")).toBe(true);
    const next = paretoPicks(catalog([...OPUS, LUNA, aa("Nova 1", null, 70, 0.5)]), models, NOW);
    expect([...next.onLine]).toEqual(["a:luna-6", "a:nova-1"]);
  });

  it("marks the same model on every account that offers it", () => {
    const value = paretoPicks(
      catalog([...OPUS, LUNA]),
      [model("opus-5", EFFORTS), model("opus-5", EFFORTS, "b"), model("luna-6")],
      NOW,
    );
    expect(value.onLine.has("a:opus-5") && value.onLine.has("b:opus-5")).toBe(true);
  });

  it("never marks an effort the provider does not offer or nobody measured", () => {
    const value = paretoPicks(
      catalog([...OPUS, LUNA]),
      [model("opus-5", ["low", "high", "xhigh"]), model("luna-6")],
      NOW,
    );
    expect(["low", "high"]).toContain(value.bestEffort.get("a:opus-5"));
  });

  it("reads the provider's no thinking option from the run without an effort", () => {
    const value = paretoPicks(
      catalog([aa("Haiku 5", null, 50, 0.1), aa("Haiku 5", "high", 51, 5), LUNA, ...OPUS]),
      [model("haiku-5", ["none", "high"]), model("luna-6")],
      NOW,
    );
    expect(value.bestEffort.get("a:haiku-5")).toBe("none");
  });

  it("falls back to list prices without an Artificial Analysis key, with no effort marks", () => {
    const value = paretoPicks(
      catalog([lm("Opus 5", 90, 5, 25), lm("Luna 6", 60, 0.1, 0.4), lm("Weak 1", 50, 3, 15)]),
      [model("opus-5", EFFORTS), model("luna-6"), model("weak-1")],
      NOW,
    );
    expect(value.source).toBe("benchLm");
    expect([...value.onLine]).toEqual(["a:opus-5", "a:luna-6"]);
    expect(value.bestEffort.size).toBe(0);
  });

  it("marks no row when there is one model to compare, and nothing from day-old numbers", () => {
    const opus = [model("opus-5", EFFORTS)];
    const alone = paretoPicks(catalog(OPUS), opus, NOW);
    expect(alone.onLine.size).toBe(0);
    expect(alone.bestEffort.size).toBe(1);
    const old = paretoPicks(catalog(OPUS, "2026-12-22T11:00:00Z"), opus, NOW);
    expect(old.bestEffort.size).toBe(0);
    expect(paretoPicks(catalog([]), [], NOW).onLine.size).toBe(0);
  });
});
