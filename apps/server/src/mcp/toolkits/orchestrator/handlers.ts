import { OrchestratorMcpFailure, type SavedItemError } from "@t3tools/contracts";
import { OrchestratorToolkit } from "./tools.ts";
import * as Effect from "effect/Effect";

import * as ModelBenchmarks from "../../../benchmarks/ModelBenchmarks.ts";
import { candidateFromBenchmarks, rankModelsForTrigger } from "../../../benchmarks/modelRanking.ts";
import { readCaller } from "../../threadAccess.ts";
import * as McpInvocationContext from "../../McpInvocationContext.ts";
import * as McpToolAccess from "../../McpToolAccess.ts";
import * as OrchestratorMcpService from "../../OrchestratorMcpService.ts";
import * as ThreadMetadataMcpService from "../../ThreadMetadataMcpService.ts";
import * as SavedItems from "../../../savedItems/SavedItemService.ts";
import * as SavedItemExecution from "../../../savedItems/SavedItemExecution.ts";

const MAX_RANKED_ROWS = 10;

const savedItemCall = <A, R>(effect: Effect.Effect<A, SavedItemError, R>) =>
  Effect.gen(function* () {
    const { scope } = yield* readCaller();
    return yield* effect.pipe(
      Effect.provideService(SavedItems.SavedItemCaller, {
        actor: "agent",
        threadId: scope.thread?.threadId ?? null,
      }),
      Effect.mapError(
        (error) =>
          new OrchestratorMcpFailure({
            code:
              error.reason === "agent_limit"
                ? "capability_denied"
                : error.reason === "storage" || error.reason === "execution"
                  ? "orchestration_error"
                  : "invalid_request",
            message: error.message,
          }),
      ),
    );
  });

const handlers = {
  leo_saved_item_list: McpToolAccess.reads((input) =>
    savedItemCall(Effect.flatMap(SavedItems.SavedItemService, (service) => service.list(input))),
  ),
  leo_saved_item_get: McpToolAccess.reads((input) =>
    savedItemCall(
      Effect.flatMap(SavedItems.SavedItemService, (service) =>
        service.get(input.id, input.workspaceId),
      ),
    ),
  ),
  leo_saved_item_create: McpToolAccess.writes((input) =>
    savedItemCall(Effect.flatMap(SavedItems.SavedItemService, (service) => service.create(input))),
  ),
  leo_saved_item_update: McpToolAccess.writes((input) =>
    savedItemCall(Effect.flatMap(SavedItems.SavedItemService, (service) => service.update(input))),
  ),
  leo_saved_item_transition: McpToolAccess.writes((input) =>
    savedItemCall(
      Effect.flatMap(SavedItems.SavedItemService, (service) => service.transition(input)),
    ),
  ),
  leo_saved_item_import: McpToolAccess.writes((input) =>
    savedItemCall(
      Effect.flatMap(SavedItems.SavedItemService, (service) => service.importMarkdown(input)),
    ),
  ),
  leo_saved_item_launch: McpToolAccess.startsThreads(
    (input) => input,
    (input) =>
      savedItemCall(
        Effect.flatMap(SavedItemExecution.SavedItemExecution, (service) => service.launch(input)),
      ),
  ),
  leo_saved_item_schedule: McpToolAccess.startsThreads(
    (input) => input,
    (input) =>
      savedItemCall(
        Effect.flatMap(SavedItemExecution.SavedItemExecution, (service) => service.schedule(input)),
      ),
  ),
  leo_saved_item_save_task: McpToolAccess.writes((input) =>
    savedItemCall(
      Effect.flatMap(SavedItemExecution.SavedItemExecution, (service) => service.saveTask(input)),
    ),
  ),
  leo_orchestrator_capabilities: McpToolAccess.reads((input) =>
    Effect.gen(function* () {
      const scope = yield* McpInvocationContext.McpInvocationContext;
      const service = yield* OrchestratorMcpService.OrchestratorMcpService;
      return yield* service.capabilities(scope, input);
    }),
  ),
  leo_delegate_task: McpToolAccess.actsAsCaller((input) =>
    Effect.gen(function* () {
      const scope = yield* McpInvocationContext.McpInvocationContext;
      const service = yield* OrchestratorMcpService.OrchestratorMcpService;
      return yield* service.delegateTask(scope, input);
    }),
  ),
  leo_task_status: McpToolAccess.actsAsCaller(({ taskId }) =>
    Effect.gen(function* () {
      const scope = yield* McpInvocationContext.McpInvocationContext;
      const service = yield* OrchestratorMcpService.OrchestratorMcpService;
      return yield* service.taskStatus(scope, taskId);
    }),
  ),
  leo_task_cancel: McpToolAccess.actsAsCaller((input) =>
    Effect.gen(function* () {
      const scope = yield* McpInvocationContext.McpInvocationContext;
      const service = yield* OrchestratorMcpService.OrchestratorMcpService;
      return yield* service.cancelTask(scope, input);
    }),
  ),
  leo_workflow_stop: McpToolAccess.writesThreads(
    (input) => [input.threadId],
    (input) =>
      Effect.gen(function* () {
        const { threads } = yield* readCaller();
        return yield* threads.stopWorkflow(input).pipe(
          Effect.as({}),
          Effect.mapError(
            (cause) =>
              new OrchestratorMcpFailure({
                code:
                  cause.reason === "unavailable" || cause.reason === "stop-failed"
                    ? "orchestration_error"
                    : "invalid_request",
                message: cause.message,
              }),
          ),
        );
      }),
  ),
  leo_schedule_task: McpToolAccess.either(
    (input) => input.scheduledTaskId === undefined,
    McpToolAccess.startsThreads(
      () => ({}),
      ({ prompt, schedule, ...input }) =>
        Effect.gen(function* () {
          if (prompt === undefined || schedule === undefined) {
            return yield* new OrchestratorMcpFailure({
              code: "invalid_request",
              message: "A new scheduled task needs `prompt` and `schedule`.",
            });
          }
          const scope = yield* McpInvocationContext.McpInvocationContext;
          const service = yield* OrchestratorMcpService.OrchestratorMcpService;
          return yield* service.scheduleTask(scope, { ...input, prompt, schedule });
        }),
    ),
    McpToolAccess.writes(
      ({ scheduledTaskId, prompt, title, schedule, enabled, bindToCurrentThread }) =>
        Effect.gen(function* () {
          if (scheduledTaskId === undefined) return yield* Effect.die("unreachable");
          const scope = yield* McpInvocationContext.McpInvocationContext;
          const service = yield* OrchestratorMcpService.OrchestratorMcpService;
          return yield* service.updateScheduledTask(scope, {
            scheduledTaskId,
            prompt,
            title,
            schedule,
            enabled,
            bindToCurrentThread,
          });
        }),
    ),
  ),
  leo_list_scheduled_tasks: McpToolAccess.reads((input) =>
    Effect.gen(function* () {
      const scope = yield* McpInvocationContext.McpInvocationContext;
      const service = yield* OrchestratorMcpService.OrchestratorMcpService;
      return yield* service.listScheduledTasks(scope, input);
    }),
  ),
  leo_delete_scheduled_task: McpToolAccess.writes((input) =>
    Effect.gen(function* () {
      const scope = yield* McpInvocationContext.McpInvocationContext;
      const service = yield* OrchestratorMcpService.OrchestratorMcpService;
      return yield* service.deleteScheduledTask(scope, input);
    }),
  ),
  leo_board_task_list: McpToolAccess.reads((input) =>
    Effect.gen(function* () {
      const scope = yield* McpInvocationContext.McpInvocationContext;
      const service = yield* OrchestratorMcpService.OrchestratorMcpService;
      return yield* service.boardTaskList(scope, input);
    }),
  ),
  leo_board_task_get: McpToolAccess.reads((input) =>
    Effect.gen(function* () {
      const scope = yield* McpInvocationContext.McpInvocationContext;
      const service = yield* OrchestratorMcpService.OrchestratorMcpService;
      return yield* service.boardTaskGet(scope, input);
    }),
  ),
  leo_board_task_update: McpToolAccess.writes((input) =>
    Effect.gen(function* () {
      const scope = yield* McpInvocationContext.McpInvocationContext;
      const service = yield* OrchestratorMcpService.OrchestratorMcpService;
      return yield* service.boardTaskUpdate(scope, input);
    }),
  ),
  leo_board_task_create: McpToolAccess.writes((input) =>
    Effect.gen(function* () {
      const scope = yield* McpInvocationContext.McpInvocationContext;
      const service = yield* OrchestratorMcpService.OrchestratorMcpService;
      return yield* service.boardTaskCreate(scope, input);
    }),
  ),
  leo_event_emit: McpToolAccess.writes((input) =>
    Effect.gen(function* () {
      const scope = yield* McpInvocationContext.McpInvocationContext;
      const service = yield* OrchestratorMcpService.OrchestratorMcpService;
      return yield* service.eventEmit(scope, input);
    }),
  ),
  leo_focus_list: McpToolAccess.reads((input) =>
    Effect.gen(function* () {
      const scope = yield* McpInvocationContext.McpInvocationContext;
      const service = yield* OrchestratorMcpService.OrchestratorMcpService;
      return yield* service.focusList(scope, input);
    }),
  ),
  leo_focus_check: McpToolAccess.writes((input) =>
    Effect.gen(function* () {
      const scope = yield* McpInvocationContext.McpInvocationContext;
      const service = yield* OrchestratorMcpService.OrchestratorMcpService;
      return yield* service.focusCheck(scope, input);
    }),
  ),
  leo_request_secret: McpToolAccess.actsAsCaller((input) =>
    Effect.gen(function* () {
      const scope = yield* McpInvocationContext.McpInvocationContext;
      const service = yield* OrchestratorMcpService.OrchestratorMcpService;
      return yield* service.requestSecret(scope, input);
    }),
  ),
  leo_ask_user: McpToolAccess.actsAsCaller((input) =>
    Effect.gen(function* () {
      const scope = yield* McpInvocationContext.McpInvocationContext;
      const service = yield* OrchestratorMcpService.OrchestratorMcpService;
      return yield* service.askUser(scope, input);
    }),
  ),
  leo_plan_update: McpToolAccess.actsAsCaller((input) =>
    Effect.gen(function* () {
      const scope = yield* McpInvocationContext.McpInvocationContext;
      const service = yield* OrchestratorMcpService.OrchestratorMcpService;
      return yield* service.planUpdate(scope, input);
    }),
  ),
  leo_create_threads: McpToolAccess.actsAsCaller((input) =>
    Effect.gen(function* () {
      const scope = yield* McpInvocationContext.McpInvocationContext;
      const service = yield* OrchestratorMcpService.OrchestratorMcpService;
      return yield* service.createThreads(scope, input);
    }),
  ),
  leo_thread_list: McpToolAccess.reads((input) =>
    Effect.gen(function* () {
      const scope = yield* McpInvocationContext.McpInvocationContext;
      const service = yield* OrchestratorMcpService.OrchestratorMcpService;
      return yield* service.listThreads(scope, input);
    }),
  ),
  leo_thread_read: McpToolAccess.reads((input) =>
    Effect.gen(function* () {
      const scope = yield* McpInvocationContext.McpInvocationContext;
      const service = yield* OrchestratorMcpService.OrchestratorMcpService;
      return yield* service.readThread(scope, input);
    }),
  ),
  leo_thread_update: McpToolAccess.writesThreads(
    (input) => [input.threadId],
    (input) =>
      Effect.gen(function* () {
        const scope = yield* McpInvocationContext.McpInvocationContext;
        const service = yield* ThreadMetadataMcpService.ThreadMetadataMcpService;
        return yield* service.update(scope, input);
      }),
  ),
  leo_thread_send: McpToolAccess.writesThreads(
    (input) => [input.threadId],
    (input) =>
      Effect.gen(function* () {
        const scope = yield* McpInvocationContext.McpInvocationContext;
        const service = yield* OrchestratorMcpService.OrchestratorMcpService;
        return yield* service.sendToThread(scope, input);
      }),
  ),
  leo_thread_wait: McpToolAccess.reads((input) =>
    Effect.gen(function* () {
      const scope = yield* McpInvocationContext.McpInvocationContext;
      const service = yield* OrchestratorMcpService.OrchestratorMcpService;
      return yield* service.waitForThread(scope, input);
    }),
  ),
  leo_thread_interrupt: McpToolAccess.writesThreads(
    (input) => [input.threadId],
    (input) =>
      Effect.gen(function* () {
        const scope = yield* McpInvocationContext.McpInvocationContext;
        const service = yield* OrchestratorMcpService.OrchestratorMcpService;
        return yield* service.interruptThread(scope, input);
      }),
  ),
  leo_model_benchmarks: McpToolAccess.reads(({ models }) =>
    Effect.flatMap(ModelBenchmarks.ModelBenchmarks, (benchmarks) => benchmarks.report(models)),
  ),
  leo_rank_models: McpToolAccess.reads(({ trigger }) =>
    Effect.gen(function* () {
      const scope = yield* McpInvocationContext.McpInvocationContext;
      const service = yield* OrchestratorMcpService.OrchestratorMcpService;
      const benchmarks = yield* ModelBenchmarks.ModelBenchmarks;
      const inputs = yield* service.rankingInputs(scope);
      const report = yield* benchmarks.report(
        inputs.models.map(({ model }) => ({ modelId: model })),
      );
      const measured = new Map(inputs.measuredCosts.map((cost) => [cost.model, cost]));
      const candidates = inputs.models.map((base, index) => {
        const cost = measured.get(base.model);
        return {
          ...candidateFromBenchmarks(base, report.rows[index]?.matches ?? []),
          ...(cost === undefined
            ? {}
            : { runs: cost.runs, medianCostUsdPerRun: cost.medianCostUsdPerRun }),
        };
      });
      const result = rankModelsForTrigger({
        trigger,
        candidates,
        overrides: { banned: inputs.banned, pinned: inputs.pinned },
      });
      const priceOf = (candidate: (typeof candidates)[number]) => candidate.outputPriceUsd ?? null;
      return {
        trigger,
        scoreKey: result.scoreKey,
        ranked: result.ranked.slice(0, MAX_RANKED_ROWS).map((row) => ({
          providerInstanceId: row.candidate.providerInstanceId,
          model: row.candidate.model,
          tier: row.tier,
          tierBasis: row.tierBasis,
          pinned: row.pinned,
          fit: row.fit,
          score: row.score ?? null,
          outputPriceUsdPerMillion: priceOf(row.candidate),
        })),
        skipped: result.skipped.map(({ candidate, reason }) => ({
          providerInstanceId: candidate.providerInstanceId,
          model: candidate.model,
          reason,
        })),
        note: "Scores share one metric (scoreKey), so rows compare. A null score means BenchLM and Artificial Analysis do not know the model. Credit BenchLM.ai.",
      };
    }),
  ),
} satisfies McpToolAccess.Handlers<typeof OrchestratorToolkit.tools>;

export const layer = McpToolAccess.toLayer(OrchestratorToolkit, handlers);
