import { OrchestratorMcpFailure, ReleaseControlResult } from "@t3tools/contracts";
import * as Schema from "effect/Schema";
import { Tool, Toolkit } from "effect/ai";
import * as LocalModelsService from "#server/localModels/LocalModelsService.ts";
import * as RestartPauseService from "#server/orchestration-v2/RestartPauseService.ts";
import * as ThreadManagementService from "#server/orchestration-v2/ThreadManagementService.ts";
import * as ScribeEngine from "#server/scribe/ScribeEngine.ts";
import * as McpInvocationContext from "../../McpInvocationContext.ts";

const shared = { failure: OrchestratorMcpFailure, failureMode: "return" as const };

const ScribeDictionaryAddTool = Tool.make("leo_scribe_dictionary_add", {
  ...shared,
  dependencies: [
    McpInvocationContext.McpInvocationContext,
    ThreadManagementService.ThreadManagementService,
    ScribeEngine.ScribeEngine,
  ],
  description:
    "Add one heard-to-meant pair to the Scribe voice dictionary, such as heard `Lite LLM`, meant `LiteLLM`. A heard phrase that is already mapped is never overwritten. Each call is logged.",
  parameters: Schema.Struct({
    heard: Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(80)),
    meant: Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(80)),
  }),
  success: Schema.Struct({ added: Schema.Boolean, correct: Schema.String }),
})
  .annotate(Tool.Readonly, false)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, true);

const LocalModelsRunTool = Tool.make("leo_local_models_run", {
  ...shared,
  dependencies: [
    McpInvocationContext.McpInvocationContext,
    ThreadManagementService.ThreadManagementService,
    LocalModelsService.LocalModelsService,
  ],
  description:
    "Run one prompt (up to 4000 chars) on one INSTALLED local model. Returns text, tokens per second and seconds. It never downloads or deletes a model. Pick one with `leo_local_models_advice`.",
  parameters: Schema.Struct({
    model: Schema.String.check(Schema.isMinLength(1)),
    prompt: Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(4000)),
  }),
  success: Schema.Struct({
    text: Schema.String,
    tokensPerSecond: Schema.NullOr(Schema.Number),
    seconds: Schema.Number,
  }),
})
  .annotate(Tool.Readonly, false)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, false);

const ReleaseControlTool = Tool.make("leo_release_control", {
  ...shared,
  dependencies: [
    McpInvocationContext.McpInvocationContext,
    ThreadManagementService.ThreadManagementService,
  ],
  description:
    "Steer the Leonidas Code release batch. `status` reads the pause flag and the commits waiting. `pause` and `resume` set the flag. `ship_now` asks for an early release, which starts only for a `Release-Urgent` commit. The repo is fixed.",
  parameters: Schema.Struct({
    action: Schema.Literals(["status", "pause", "resume", "ship_now"]),
  }),
  success: ReleaseControlResult,
})
  .annotate(Tool.Readonly, false)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, false);

const RestartReadyTool = Tool.make("leo_restart_ready", {
  ...shared,
  dependencies: [
    McpInvocationContext.McpInvocationContext,
    ThreadManagementService.ThreadManagementService,
    RestartPauseService.RestartPauseService,
  ],
  description: "Wait at a safe point for an app restart. Call it only when Leonidas asks.",
  parameters: Tool.EmptyParams,
  success: Schema.Struct({ message: Schema.String }),
})
  .annotate(Tool.Readonly, true)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, true);

export const ActionToolkit = Toolkit.make(
  ScribeDictionaryAddTool,
  LocalModelsRunTool,
  ReleaseControlTool,
  RestartReadyTool,
);
