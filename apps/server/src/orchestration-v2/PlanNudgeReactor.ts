import {
  CommandId,
  MessageId,
  type OrchestrationV2DomainEvent,
  type RunId,
  type ThreadId,
} from "@t3tools/contracts";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import type * as Scope from "effect/Scope";
import * as Stream from "effect/Stream";

import { forkParked } from "../serverActivation.ts";
import * as Orchestrator from "./Orchestrator.ts";
import * as ProjectionStore from "./ProjectionStore.ts";

/** Tool calls in one run before an unplanned run is asked for a plan. */
const PLAN_NUDGE_AFTER_TOOL_CALLS = 5;
// Shorter prompts are quick questions, which need no plan.
const MIN_PROMPT_CHARS = 80;
const TOOL_TYPES: ReadonlySet<string> = new Set([
  "command_execution",
  "file_change",
  "dynamic_tool",
  "file_search",
  "web_search",
]);
const SETTLED: ReadonlySet<string> = new Set(["completed", "failed", "cancelled", "interrupted"]);

export const planNudgeCommand = (threadId: ThreadId, runId: RunId) => {
  const key = `${threadId}:${runId}`;
  return {
    type: "message.dispatch" as const,
    commandId: CommandId.make(`server:plan-nudge:${key}`),
    threadId,
    messageId: MessageId.make(`message:plan-nudge:${key}`),
    text: "This work has no step plan. Call your plan tool now (leo_plan_update if you have no other), mark the finished steps, then continue the work. Do not restart or repeat completed work.",
    notification: {
      source: { kind: "system" as const },
      outcome: "updated" as const,
      summary: "Asked the agent for a step plan",
    },
    attachments: [],
    dispatchMode: { type: "steer_active" as const, targetRunId: runId },
    createdBy: "system" as const,
    creationSource: "server" as const,
  };
};

export class PlanNudgeReactor extends Context.Service<
  PlanNudgeReactor,
  {
    readonly start: () => Effect.Effect<void, never, Scope.Scope>;
    readonly handle: (event: OrchestrationV2DomainEvent) => Effect.Effect<void>;
  }
>()("t3/orchestration-v2/PlanNudgeReactor") {}

const make = Effect.gen(function* () {
  const engine = yield* Orchestrator.OrchestratorV2;
  const projections = yield* ProjectionStore.ProjectionStoreV2;
  // Tool item ids per live run. "done" means this run was already judged.
  const counts = new Map<RunId, Set<string> | "done">();

  const handle: PlanNudgeReactor["Service"]["handle"] = Effect.fnUntraced(
    function* (event) {
      if (event.type === "run.updated") {
        if (SETTLED.has(event.payload.status)) counts.delete(event.payload.id);
        return;
      }
      if (event.type !== "turn-item.updated" || !TOOL_TYPES.has(event.payload.type)) return;
      const runId = event.payload.runId;
      if (runId === null) return;
      const seen = counts.get(runId) ?? new Set<string>();
      if (seen === "done") return;
      seen.add(event.payload.id);
      counts.set(runId, seen);
      if (seen.size < PLAN_NUDGE_AFTER_TOOL_CALLS) return;
      counts.set(runId, "done");

      const records = yield* projections.getThreadRecords(event.threadId, [
        "runs",
        "plans",
        "messages",
        "providerSessions",
      ]);
      // Delegated children report to their parent, whose plan is the one the user watches.
      // A forked chat has a parent too, and the user watches it directly.
      if (records.thread.lineage.relationshipToParent === "subagent") return;
      const run = records.runs.find((candidate) => candidate.id === runId);
      if (run?.status !== "running") return;
      const planned = records.plans.some(
        (plan) =>
          plan.kind === "todo_list" &&
          plan.steps.length > 0 &&
          (plan.runId === runId || plan.status === "active"),
      );
      if (planned) return;
      const prompt = records.messages.find((message) => message.id === run.userMessageId);
      if ((prompt?.text.trim().length ?? 0) < MIN_PROMPT_CHARS) return;
      // Without live steering the dispatch would interrupt and restart the run.
      const steerable = records.providerSessions.some(
        (session) =>
          session.providerInstanceId === run.providerInstanceId &&
          session.capabilities.turns.supportsActiveSteering,
      );
      if (!steerable) return;
      yield* engine.dispatch(planNudgeCommand(event.threadId, runId));
    },
    (effect, event) =>
      effect.pipe(
        Effect.catchCause((cause) =>
          Effect.logWarning("asking for a step plan failed", { threadId: event.threadId, cause }),
        ),
      ),
  );

  const start: PlanNudgeReactor["Service"]["start"] = () =>
    forkParked(
      Stream.runForEach(engine.streamDomainEvents, handle).pipe(
        Effect.catchCause((cause) =>
          Effect.logWarning("plan nudge event stream failed", { cause }),
        ),
      ),
    );

  return { start, handle } satisfies PlanNudgeReactor["Service"];
});

export const layer = Layer.effect(PlanNudgeReactor, make);
