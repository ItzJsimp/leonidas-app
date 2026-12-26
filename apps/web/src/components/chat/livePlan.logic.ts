import { firstOpenGate, groupSubSteps, type PlanGate } from "@t3tools/shared/livePlan";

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

/** The last lines of the model's reasoning. `clipped` is true when earlier text is hidden. */
export function reasoningTail(text: string, max = 3) {
  const lines = text
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
  const tail = lines.slice(-max).join("\n");
  // shortcut: one very long paragraph is one line, so cap by characters too.
  const clipped = lines.length > max || tail.length > 240;
  return { tail: tail.length > 240 ? `…${tail.slice(-240)}` : tail, clipped };
}

/** Where each run's plan card sits in the chat: the last to-do list the run wrote. */
export function planCardRuns<R extends string>(
  plans: ReadonlyArray<{
    readonly id: string;
    readonly kind: string;
    readonly runId: R | null;
    readonly steps?: ReadonlyArray<unknown>;
  }>,
): ReadonlyMap<R, string> {
  const cards = new Map<R, string>();
  for (const plan of plans) {
    if (plan.kind === "todo_list" && plan.steps?.length && plan.runId !== null) {
      cards.set(plan.runId, plan.id);
    }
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

/** Card gates on top, agent steps nested under them. Without gates the steps stand alone. */
export function gateTree(
  gates: ReadonlyArray<PlanGate>,
  steps: ReadonlyArray<LiveStep>,
): ReadonlyArray<{ readonly gate: PlanGate; readonly steps: ReadonlyArray<LiveStep> }> {
  const open = firstOpenGate(gates)?.item ?? gates.at(-1)?.item ?? 1;
  const groups = groupSubSteps(steps, gates.length, open);
  return gates.map((gate) => ({ gate, steps: groups.get(gate.item) ?? [] }));
}

/** The steering message for a step menu action. The agent changes its own plan. */
export function steerText(action: "skip" | "next", index: number, text: string): string {
  return `${action === "skip" ? "Skip" : "Do next"} step ${index + 1}: ${text}`;
}

export function formatElapsed(ms: number): string {
  const seconds = Math.max(0, Math.round(ms / 1000));
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.floor(seconds / 60);
  return minutes < 60
    ? `${minutes}m ${seconds % 60}s`
    : `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
}
