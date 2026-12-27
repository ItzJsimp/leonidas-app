export interface LiveStep {
  readonly id: string;
  readonly text: string;
  readonly status: "pending" | "running" | "completed";
  readonly durationAnchorAt?: string | undefined;
  readonly durationMs?: number | undefined;
}

export interface LivePlan {
  readonly id: string;
  readonly kind: string;
  readonly status: string;
  readonly steps: ReadonlyArray<LiveStep>;
}

export type PlanState = "active" | "waiting" | "stopped" | "done";

/** The newest non-superseded to-do list with steps. */
export function selectPlan<T extends LivePlan>(plans: ReadonlyArray<T>): T | null {
  return (
    plans.findLast(
      (plan) => plan.kind === "todo_list" && plan.status !== "superseded" && plan.steps.length > 0,
    ) ?? null
  );
}

/** The step the counter names: the running one, else the first open one, else the last. */
export function currentStep(steps: ReadonlyArray<Pick<LiveStep, "status">>): number {
  const running = steps.findIndex((step) => step.status === "running");
  const open = running >= 0 ? running : steps.findIndex((step) => step.status !== "completed");
  return open >= 0 ? open + 1 : steps.length;
}

/** Maps the latest run status to what the running step shows. Approvals and questions are "waiting". */
export function planState(
  steps: ReadonlyArray<Pick<LiveStep, "status">>,
  runStatus: string | null,
): PlanState {
  if (steps.every((step) => step.status === "completed")) return "done";
  if (runStatus === "waiting") return "waiting";
  // A finished run with open steps has stopped: nothing is working on them.
  if (["completed", "interrupted", "failed", "cancelled"].includes(runStatus ?? "")) {
    return "stopped";
  }
  return "active";
}

interface CardRun<R extends string> {
  readonly id: R;
  readonly ordinal: number;
  readonly status: string;
  readonly startedAt: unknown;
}

/** The newest turn that has output. A queued message has none yet. */
export function latestStartedRun<T extends CardRun<string>>(runs: ReadonlyArray<T>): T | null {
  let latest: T | null = null;
  for (const run of runs) {
    if (run.startedAt === null || run.status === "rolled_back") continue;
    if (latest === null || run.ordinal > latest.ordinal) latest = run;
  }
  return latest;
}

/**
 * Which run shows which plan card. A finished plan stays in its turn. An unfinished plan has one
 * card only, and it moves to the newest turn.
 */
export function planCardRuns<R extends string>(
  plans: ReadonlyArray<{
    readonly id: string;
    readonly kind: string;
    readonly status: string;
    readonly runId: R | null;
    readonly steps?: ReadonlyArray<Pick<LiveStep, "status">>;
  }>,
  runs: ReadonlyArray<CardRun<R>>,
): ReadonlyMap<R, string> {
  const last = new Map<R, (typeof plans)[number]>();
  for (const plan of plans) {
    if (plan.kind === "todo_list" && plan.steps?.length && plan.runId !== null) {
      last.set(plan.runId, plan);
    }
  }
  const current = plans.findLast(
    (plan) => plan.kind === "todo_list" && plan.status !== "superseded" && plan.steps?.length,
  );
  const open = (plan: (typeof plans)[number]) =>
    plan.steps!.some((step) => step.status !== "completed");
  const cards = new Map<R, string>();
  for (const [runId, plan] of last) {
    if (!open(plan)) cards.set(runId, plan.id);
  }
  if (current && open(current)) {
    const host = latestStartedRun(runs)?.id ?? current.runId;
    if (host !== null) cards.set(host, current.id);
  }
  return cards;
}

/**
 * Puts one plan card in each run's output. A running run keeps its card at the end of the stream,
 * so the card follows the work. A finished run keeps it above the final answer.
 */
export function placePlanCards<R, C>(
  rows: ReadonlyArray<R>,
  cards: ReadonlyMap<string, C>,
  runningRunId: string | null,
  at: (row: R) => { readonly runId: string | null; readonly answer: boolean },
): ReadonlyArray<R | C> {
  if (cards.size === 0) return rows;
  const spot = new Map<string, number>();
  const answers = new Set<string>();
  for (const [index, row] of rows.entries()) {
    const { runId, answer } = at(row);
    if (runId === null || !cards.has(runId) || answers.has(runId)) continue;
    spot.set(runId, answer ? index : index + 1);
    if (answer) answers.add(runId);
  }
  if (runningRunId !== null && cards.has(runningRunId)) spot.set(runningRunId, rows.length);
  if (spot.size === 0) return rows;
  const out: Array<R | C> = [];
  for (let index = 0; index <= rows.length; index++) {
    for (const [runId, where] of spot) if (where === index) out.push(cards.get(runId)!);
    if (index < rows.length) out.push(rows[index]!);
  }
  return out;
}

/** The steering message for a step menu action. The agent changes its own plan. */
export function steerText(action: "skip" | "next", index: number, text: string): string {
  return `${action === "skip" ? "Skip" : "Do next"} step ${index + 1}: ${text}`;
}
