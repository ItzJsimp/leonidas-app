import {
  DEFAULT_SUBAGENT_FREE_TIER_MODELS,
  ModelSelection,
  OrchestrationV2AppThread,
  ProjectId,
  ProviderInstanceId,
  type RuntimeMode,
} from "@t3tools/contracts";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

import { resolveProjectSettings } from "@t3tools/shared/projectSettings";
import * as ProviderInstanceRegistry from "../provider/ProviderInstanceRegistry.ts";
import * as ProviderAdapter from "@t3tools/provider-core/server/ProviderAdapter";
import { loadReplyStyle } from "@t3tools/provider-core/server/replyStyles";
import * as ServerSettings from "../serverSettings.ts";
import { homeAgentBlock } from "../subagents/homeAgentInstructions.ts";
import { PROJECT_CHAT_BLOCK } from "../subagents/projectChatDelegation.ts";
import { listSubagents, subagentSources } from "../subagents/subagentCatalog.ts";
import * as ProjectStore from "./ProjectStore.ts";

export class RuntimePolicyResolveError extends Schema.TaggedError<RuntimePolicyResolveError>()(
  "RuntimePolicyResolveError",
  {
    projectId: ProjectId,
    providerInstanceId: ProviderInstanceId,
    cause: Schema.optional(Schema.Defect()),
  },
) {
  override get message(): string {
    return `Failed to resolve runtime policy for provider instance ${this.providerInstanceId} in project ${this.projectId}.`;
  }
}

export const RuntimePolicyV2Error = Schema.Union([RuntimePolicyResolveError]);
export type RuntimePolicyV2Error = typeof RuntimePolicyV2Error.Type;

export const RuntimePolicyV2Override = Schema.Struct({
  cwd: Schema.optional(Schema.String),
  approvalPolicy: Schema.optional(Schema.Unknown),
  sandboxPolicy: Schema.optional(Schema.Unknown),
  reasoningEffort: Schema.optional(Schema.String),
});
export type RuntimePolicyV2Override = typeof RuntimePolicyV2Override.Type;

export interface RuntimePolicyV2Shape {
  readonly resolve: (input: {
    readonly thread: OrchestrationV2AppThread;
    readonly modelSelection: ModelSelection;
  }) => Effect.Effect<ProviderAdapter.ProviderAdapterV2RuntimePolicy, RuntimePolicyV2Error>;
}

export class RuntimePolicyV2 extends Context.Service<RuntimePolicyV2, RuntimePolicyV2Shape>()(
  "t3/orchestration-v2/RuntimePolicy/RuntimePolicyV2",
) {}

export const layer: Layer.Layer<RuntimePolicyV2> = Layer.succeed(RuntimePolicyV2, {
  resolve: (input) =>
    Effect.succeed({
      runtimeMode: input.thread.runtimeMode,
      interactionMode: input.thread.interactionMode,
      cwd: input.thread.worktreePath,
    }),
});

/** Agents run at the top of the folder, or of their own copy of it, and look here first. */
const startInBlock = (startIn: string) =>
  `<project_folder>This project's work is in the \`${startIn}\` folder of your working directory. Begin there: read its AGENTS.md if it has one, and put new files there. You can still use the rest of the working directory.</project_folder>`;

function providerRuntimeMode(
  runtimeMode: RuntimeMode,
  supportedRuntimeModes: ReadonlyArray<RuntimeMode> | undefined,
): RuntimeMode {
  return supportedRuntimeModes === undefined ||
    supportedRuntimeModes.length === 0 ||
    supportedRuntimeModes.includes(runtimeMode)
    ? runtimeMode
    : "approval-required";
}

export const layerFromProjectStore: Layer.Layer<
  RuntimePolicyV2,
  never,
  | ProjectStore.ProjectStoreV2
  | ProviderInstanceRegistry.ProviderInstanceRegistry
  | ServerSettings.ServerSettingsService
  | FileSystem.FileSystem
> = Layer.effect(
  RuntimePolicyV2,
  Effect.gen(function* () {
    const projects = yield* ProjectStore.ProjectStoreV2;
    const providerInstances = yield* ProviderInstanceRegistry.ProviderInstanceRegistry;
    const serverSettings = yield* ServerSettings.ServerSettingsService;
    const fileSystem = yield* FileSystem.FileSystem;
    return RuntimePolicyV2.of({
      resolve: Effect.fn("RuntimePolicyV2.resolve")(function* (input) {
        const instance = yield* providerInstances.getInstance(input.modelSelection.instanceId);
        const supportedRuntimeModes =
          instance === undefined
            ? undefined
            : (yield* instance.snapshot.getSnapshot).supportedRuntimeModes;
        const resolveError = (cause: unknown) =>
          new RuntimePolicyResolveError({
            projectId: input.thread.projectId,
            providerInstanceId: input.modelSelection.instanceId,
            cause,
          });
        const project = yield* projects
          .get(input.thread.projectId)
          .pipe(Effect.mapError(resolveError), Effect.map(Option.getOrUndefined));
        const cwd = input.thread.worktreePath ?? project?.workspaceRoot;
        if (cwd === undefined) return yield* resolveError("Project not found.");
        // Chat choice, then project choice, then the environment default (Leonidas).
        const replyStyleSlug =
          input.thread.replyStyle ??
          (yield* serverSettings.getSettings.pipe(
            Effect.map(
              (settings) =>
                resolveProjectSettings(settings, input.thread.projectId).settings.replyStyle,
            ),
            Effect.orElseSucceed(() => null),
          ));
        const replyStyle = yield* loadReplyStyle({ workspace: cwd, slug: replyStyleSlug }).pipe(
          Effect.provideService(FileSystem.FileSystem, fileSystem),
        );
        if (replyStyle.notice !== undefined) {
          yield* Effect.logWarning("Reply style preset fell back to Leonidas.", replyStyle.notice);
        }
        // Only the Home chat gets its team list. A folder or file error leaves the block out, not the turn.
        const homeAgent =
          input.thread.role === "home"
            ? yield* serverSettings.getSettings.pipe(
                Effect.map((settings) => settings.subagentFreeTierModels),
                Effect.orElseSucceed(() => DEFAULT_SUBAGENT_FREE_TIER_MODELS),
                Effect.flatMap((appFreeModels) =>
                  Effect.try(() =>
                    homeAgentBlock(
                      listSubagents({
                        sources: subagentSources({ aiosRoot: cwd, projects: [] }),
                        appFreeModels,
                      }),
                    ),
                  ),
                ),
                Effect.orElseSucceed(() => undefined),
              )
            : undefined;
        return ProviderAdapter.ProviderAdapterV2RuntimePolicy.make({
          runtimeMode: providerRuntimeMode(input.thread.runtimeMode, supportedRuntimeModes),
          interactionMode: input.thread.interactionMode,
          cwd,
          replyStyle: replyStyle.body,
          ...(project?.startIn ? { projectContext: startInBlock(project.startIn) } : {}),
          // The same block slot: a chat is the Home chat or a Project chat, never both.
          ...(input.thread.projectChat === true &&
          (yield* serverSettings.getSettings.pipe(
            Effect.map((settings) => settings.projectChatEnabled),
            Effect.orElseSucceed(() => false),
          ))
            ? { homeAgent: PROJECT_CHAT_BLOCK, projectChat: true }
            : homeAgent === undefined
              ? {}
              : { homeAgent }),
        });
      }),
    });
  }),
);

export function layerWithOverride(
  override: RuntimePolicyV2Override,
): Layer.Layer<RuntimePolicyV2, never, RuntimePolicyV2> {
  return Layer.effect(
    RuntimePolicyV2,
    Effect.gen(function* () {
      const base = yield* RuntimePolicyV2;
      return {
        resolve: (input) =>
          base.resolve(input).pipe(
            Effect.map((policy) =>
              ProviderAdapter.ProviderAdapterV2RuntimePolicy.make({
                ...policy,
                ...(override.cwd === undefined ? {} : { cwd: override.cwd }),
                ...(override.approvalPolicy === undefined
                  ? {}
                  : { approvalPolicy: override.approvalPolicy }),
                ...(override.sandboxPolicy === undefined
                  ? {}
                  : { sandboxPolicy: override.sandboxPolicy }),
                ...(override.reasoningEffort === undefined
                  ? {}
                  : { reasoningEffort: override.reasoningEffort }),
              }),
            ),
          ),
      } satisfies RuntimePolicyV2Shape;
    }),
  );
}
