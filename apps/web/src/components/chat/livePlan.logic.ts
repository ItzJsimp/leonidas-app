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

/** The newest non-superseded to-do list with steps. Older ones follow, newest first. */
export function selectPlans<T extends LivePlan>(
  plans: ReadonlyArray<T>,
): { readonly current: T; readonly older: ReadonlyArray<T> } | null {
  const live = plans.filter(
    (plan) => plan.kind === "todo_list" && plan.status !== "superseded" && plan.steps.length > 0,
  );
  const current = live.at(-1);
  return current === undefined ? null : { current, older: live.slice(0, -1).toReversed() };
}

/** Maps the latest run status to what the running step shows. Approvals and questions are "waiting". */
export function planState(
  steps: ReadonlyArray<Pick<LiveStep, "status">>,
  runStatus: string | null,
): PlanState {
  if (steps.every((step) => step.status === "completed")) return "done";
  if (runStatus === "waiting") return "waiting";
  if (runStatus === "interrupted" || runStatus === "failed" || runStatus === "cancelled") {
    return "stopped";
  }
  return "active";
}

const STATE_LABEL: Record<PlanState, string | null> = {
  active: null,
  waiting: "Waiting",
  stopped: "Stopped",
  done: null,
};

/** The step the line talks about: the running one, else the first pending one. */
export function currentStepIndex(steps: ReadonlyArray<Pick<LiveStep, "status">>): number {
  const running = steps.findIndex((step) => step.status === "running");
  return running >= 0 ? running : steps.findIndex((step) => step.status === "pending");
}

/** "Step 2 of 5: wire the button", with " · Waiting" or " · Stopped" when it applies. */
export function stepLine(steps: ReadonlyArray<LiveStep>, state: PlanState): string {
  if (state === "done") return `Plan done, ${steps.length} steps`;
  const index = currentStepIndex(steps);
  if (index < 0) return `Plan done, ${steps.length} steps`;
  const label = STATE_LABEL[state];
  return `Step ${index + 1} of ${steps.length}: ${steps[index]!.text}${label ? ` · ${label}` : ""}`;
}

/**
 * Files each item under the step that was running when it started. A step runs from its own
 * start to the start of the next started step. Items before the first start belong to no step.
 */
export function attributeToSteps<T extends { readonly at: string }>(
  steps: ReadonlyArray<LiveStep>,
  items: ReadonlyArray<T>,
): ReadonlyMap<string, ReadonlyArray<T>> {
  const starts = steps
    .flatMap((step) =>
      step.durationAnchorAt === undefined
        ? []
        : [{ id: step.id, at: Date.parse(step.durationAnchorAt) }],
    )
    .filter((start) => Number.isFinite(start.at))
    .toSorted((a, b) => a.at - b.at);
  const result = new Map<string, T[]>();
  for (const item of items) {
    const at = Date.parse(item.at);
    const owner = starts.findLast((start) => start.at <= at);
    if (owner !== undefined) result.set(owner.id, [...(result.get(owner.id) ?? []), item]);
  }
  return result;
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

export const SAVE_AS_TASK_MIN_STEPS = 8;

/** The steering message for a step menu action. The agent changes its own plan. */
export function steerText(action: "skip" | "next", index: number, text: string): string {
  return `${action === "skip" ? "Skip" : "Do next"} step ${index + 1}: ${text}`;
}

/** Card body for "Save as task": the steps become Done when lines. */
export function planCardBody(steps: ReadonlyArray<Pick<LiveStep, "text" | "status">>): string {
  const lines = steps.map((step) => `- [${step.status === "completed" ? "x" : " "}] ${step.text}`);
  return ["## Done when", "", ...lines].join("\n");
}

export function formatElapsed(ms: number): string {
  const seconds = Math.max(0, Math.round(ms / 1000));
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.floor(seconds / 60);
  return minutes < 60
    ? `${minutes}m ${seconds % 60}s`
    : `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
}
