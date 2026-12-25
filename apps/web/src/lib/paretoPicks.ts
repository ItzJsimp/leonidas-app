/**
 * Which of the user's connected models are worth their cost. A model is "on the line" when no other
 * connected model scores as high for less (the Pareto line of score against cost). Pure functions
 * over the benchmark catalog, so a new model or price moves the marks as soon as the catalog does.
 */
import type { ModelBenchmarkCatalog, ModelBenchmarkEntry } from "@t3tools/contracts";
import {
  benchmarkEffortEntries,
  canonicalModelKey,
  indexBenchmarkEntries,
  matchBenchmarks,
  splitEffort,
} from "@t3tools/shared/modelBenchmarkMatch";

import { paretoFront } from "./benchmarkWindow";

type ValueSource = "artificialAnalysis" | "benchLm";

/** A model the user can run, with the effort levels its provider offers (none when it has no choice). */
export interface ValueModel {
  readonly key: string;
  readonly modelId: string;
  readonly displayName: string;
  readonly efforts: ReadonlyArray<string>;
}

export interface ParetoPicks {
  readonly source: ValueSource;
  /** Keys of the models on the line. */
  readonly onLine: ReadonlySet<string>;
  /** Model key to the effort option with the best score for its cost. Only measured efforts qualify. */
  readonly bestEffort: ReadonlyMap<string, string>;
}

export const NO_PARETO_PICKS: ParetoPicks = {
  source: "benchLm",
  onLine: new Set(),
  bestEffort: new Map(),
};

/** Older numbers than this may miss a new model or price, so the marks go away instead of misleading. */
const MAX_AGE_MS = 24 * 60 * 60 * 1000;

interface ValuePoint {
  readonly x: number;
  readonly y: number;
}

/** Score against cost on one source's own scale. Null when either number is missing. */
function valuePoint(entry: ModelBenchmarkEntry): ValuePoint | null {
  const { values } = entry;
  let x: number | undefined;
  let y: number | undefined;
  if (entry.source === "artificialAnalysis") {
    x = values["aa:cost-per-task"];
    y = values["aa:index"];
  } else {
    const input = values["benchLm:price:input"];
    const output = values["benchLm:price:output"];
    // Three input tokens for each output token, the usual blend for comparing list prices.
    if (input !== undefined && output !== undefined) x = (3 * input + output) / 4;
    y = values["benchLm:overall"];
  }
  // A zero price means "not published" more often than free, and it would win every comparison.
  return x === undefined || y === undefined || x <= 0 ? null : { x, y };
}

/** Points of score the whole market pays for with each doubling of cost, end to end along its line. */
function scorePerDoubling(points: ReadonlyArray<ValuePoint>): number {
  const front = paretoFront(points, false);
  const first = front[0];
  const last = front.at(-1);
  if (!first || !last || last.x <= first.x) return 0;
  return (last.y - first.y) / Math.log2(last.x / first.x);
}

interface Run extends ValuePoint {
  readonly model: ValueModel;
  readonly entry: ModelBenchmarkEntry;
  /** The provider's option id; null when the model has no effort choice. */
  readonly effort: string | null;
}

function paretoPicksFrom(
  source: ValueSource,
  entries: ReadonlyArray<ModelBenchmarkEntry>,
  models: ReadonlyArray<ValueModel>,
): ParetoPicks | null {
  const own = entries.filter((entry) => entry.source === source);
  const index = indexBenchmarkEntries(own);
  const runs: Run[] = [];
  for (const model of models) {
    const query = { modelId: model.modelId, displayName: model.displayName };
    const add = (entry: ModelBenchmarkEntry | undefined, effort: string | null) => {
      const point = entry ? valuePoint(entry) : null;
      if (entry && point) runs.push({ ...point, model, entry, effort });
    };
    // BenchLM has one score per model, so it can rank models but never effort levels.
    if (source === "benchLm" || model.efforts.length === 0) {
      add(matchBenchmarks(query, index)[0]?.entry, null);
      continue;
    }
    const measured = benchmarkEffortEntries(query, index, source);
    for (const effort of model.efforts) {
      add(
        // The source lists the run with no reasoning without an effort; providers call it "none".
        measured.find((entry) => entry.effort === (effort === "none" ? undefined : effort)),
        effort,
      );
    }
  }
  if (runs.length === 0) return null;

  // Two accounts can offer the same model: compare each benchmark run once, then mark both.
  const front = paretoFront([...new Map(runs.map((run) => [run.entry, run])).values()], false);
  const frontEntries = new Set(front.map((run) => run.entry));
  const byModel = new Map<string, Run[]>();
  for (const run of runs) {
    const list = byModel.get(run.model.key);
    if (list) list.push(run);
    else byModel.set(run.model.key, [run]);
  }
  // A line through one model says nothing about value against the others.
  const comparable = new Set(
    runs.map((run) => canonicalModelKey(splitEffort(run.entry.name).base)),
  );

  const rate = scorePerDoubling(own.flatMap((entry) => valuePoint(entry) ?? []));
  const worth = (run: Run) => run.y - rate * Math.log2(run.x);
  const onLine = new Set<string>();
  const bestEffort = new Map<string, string>();
  for (const [key, all] of byModel) {
    const onFront = all.filter((run) => frontEntries.has(run.entry));
    if (onFront.length > 0 && comparable.size > 1) onLine.add(key);
    // One measured effort has nothing to be better than.
    if (all.length < 2) continue;
    const best = (onFront.length > 0 ? onFront : all).reduce((a, b) =>
      worth(b) > worth(a) ? b : a,
    );
    if (best.effort !== null) bestEffort.set(key, best.effort);
  }
  return { source, onLine, bestEffort };
}

/**
 * Marks for the user's models. Artificial Analysis wins when a key is saved, because it measures what
 * each effort level costs to finish a task. Without it, BenchLM scores and list prices mark models only.
 * The two sources are never mixed on one line.
 */
export function paretoPicks(
  catalog: Pick<ModelBenchmarkCatalog, "entries" | "sources">,
  models: ReadonlyArray<ValueModel>,
  nowMs: number,
): ParetoPicks {
  const fresh = (source: ValueSource) => {
    const fetchedAt = catalog.sources.find((item) => item.source === source)?.fetchedAt;
    return fetchedAt !== undefined && nowMs - Date.parse(fetchedAt) < MAX_AGE_MS;
  };
  for (const source of ["artificialAnalysis", "benchLm"] as const) {
    const value = fresh(source) ? paretoPicksFrom(source, catalog.entries, models) : null;
    if (value) return value;
  }
  return NO_PARETO_PICKS;
}
