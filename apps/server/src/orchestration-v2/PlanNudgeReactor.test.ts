import { assert, it } from "@effect/vitest";
import type { OrchestrationV2DomainEvent } from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import * as Orchestrator from "./Orchestrator.ts";
import * as PlanNudge from "./PlanNudgeReactor.ts";
import * as ProjectionStore from "./ProjectionStore.ts";

const toolCall = (n: number) =>
  ({
    type: "turn-item.updated",
    threadId: "thread-1",
    payload: { type: "command_execution", id: `item-${n}`, runId: "run-1" },
  }) as unknown as OrchestrationV2DomainEvent;

const dispatchesFor = (plans: ReadonlyArray<unknown>) =>
  Effect.gen(function* () {
    const sent: Array<{ dispatchMode: { type: string } }> = [];
    const layer = PlanNudge.layer.pipe(
      Layer.provide(
        Layer.mock(Orchestrator.OrchestratorV2)({
          dispatch: (command) =>
            Effect.sync(() => {
              sent.push(command as never);
              return {} as never;
            }),
        }),
      ),
      Layer.provide(
        Layer.mock(ProjectionStore.ProjectionStoreV2)({
          getThreadRecords: () =>
            Effect.succeed({
              thread: { lineage: { relationshipToParent: "fork" } },
              runs: [
                { id: "run-1", status: "running", userMessageId: "m", providerInstanceId: "p" },
              ],
              plans,
              messages: [{ id: "m", text: "build the whole feature ".repeat(8) }],
              providerSessions: [
                {
                  providerInstanceId: "p",
                  capabilities: { turns: { supportsActiveSteering: true } },
                },
              ],
            } as never),
        }),
      ),
    );
    yield* Effect.gen(function* () {
      const reactor = yield* PlanNudge.PlanNudgeReactor;
      for (let n = 1; n <= 8; n++) yield* reactor.handle(toolCall(n));
    }).pipe(Effect.provide(layer));
    return sent;
  });

it.effect("asks once after five tool calls with no plan", () =>
  Effect.gen(function* () {
    const sent = yield* dispatchesFor([]);
    assert.equal(sent.length, 1);
    assert.equal(sent[0]!.dispatchMode.type, "steer_active");
  }),
);

it.effect("stays quiet when the run has a plan", () =>
  Effect.gen(function* () {
    const sent = yield* dispatchesFor([
      { kind: "todo_list", runId: "run-1", status: "active", steps: [{}] },
    ]);
    assert.equal(sent.length, 0);
  }),
);
