import * as NodeServices from "@effect/platform-node/NodeServices";
import { expect, it } from "@effect/vitest";
import { ProviderInstanceId } from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import { McpServer } from "effect/ai";

import { Calendar } from "../calendar/Calendar.ts";
import { spawnGateServices } from "../mcp/spawnGate.test-fixtures.ts";
import { DeviceService } from "../device/DeviceService.ts";
import { GitVcsDriver } from "../vcs/GitVcsDriver.ts";
import { GitWorkflowService } from "../git/GitWorkflowService.ts";
import { HardwareWatch } from "../hardwareWatch/HardwareWatch.ts";
import { LocalModelsService } from "../localModels/LocalModelsService.ts";
import { LocalVmService } from "../localVm/LocalVmService.ts";
import { Mail } from "../mail/Mail.ts";
import { ManagedProjectFolders } from "../project/ManagedProjectFolders.ts";
import { ModelBenchmarks } from "../benchmarks/ModelBenchmarks.ts";
import { OrchestratorV2 } from "../orchestration-v2/Orchestrator.ts";
import { RestartPauseService } from "../orchestration-v2/RestartPauseService.ts";
import { PreviewAutomationBroker } from "../mcp/PreviewAutomationBroker.ts";
import { PreviewBrowser } from "../preview/PreviewBrowser.ts";
import { PreviewManager } from "../preview/Manager.ts";
import { ProjectService } from "../project/ProjectService.ts";
import { ProjectSetupScriptRunner } from "../project/ProjectSetupScriptRunner.ts";
import { ProviderAdapterRegistryV2 } from "../orchestration-v2/ProviderAdapterRegistry.ts";
import { ProviderRegistry } from "./ProviderRegistry.ts";
import { ReviewService } from "../review/ReviewService.ts";
import * as McpProviderSessions from "@t3tools/provider-core/server/McpProviderSessions";
import * as PullRequestReviewGuideService from "../pullRequest/PullRequestReviewGuideService.ts";
import { SavedItemExecution } from "../savedItems/SavedItemExecution.ts";
import { SavedItemService } from "../savedItems/SavedItemService.ts";
import { ScheduledTaskService } from "../scheduledTasks/ScheduledTaskService.ts";
import { SecretRequests } from "../secrets/SecretRequests.ts";
import { ScribeEngine } from "../scribe/ScribeEngine.ts";
import { ServerEnvironment } from "../environment/ServerEnvironment.ts";
import { ServerSecretStore } from "../auth/ServerSecretStore.ts";
import { ServerSettingsService } from "../serverSettings.ts";
import { SourceControlRepositoryService } from "../sourceControl/SourceControlRepositoryService.ts";
import { TaskBoardService } from "../taskBoard/TaskBoardService.ts";
import { ThreadLaunchService } from "../orchestration-v2/ThreadLaunchService.ts";
import { ThreadManagementService } from "../orchestration-v2/ThreadManagementService.ts";
import { ThreadSearch } from "../orchestration-v2/ThreadSearch.ts";
import { VcsStatusBroadcaster } from "../vcs/VcsStatusBroadcaster.ts";
import { ServerConfig } from "../config.ts";
import * as McpHttpServer from "../mcp/McpHttpServer.ts";
import {
  CLAUDE_PROVIDER,
  makeClaudeQueryOptions,
} from "../orchestration-v2/Adapters/ClaudeAdapterV2.ts";
import { buildCodexAdditionalContext } from "./CodexDeveloperInstructions.ts";
import { ImageService } from "../images/ImageService.ts";
import budget from "./agentContextBudget.json" with { type: "json" };

// Registration only stores tool definitions, so the handlers' services are never called.
const toolHandlerServices = Layer.mergeAll(
  spawnGateServices,
  Layer.mock(ImageService)({}),
  Layer.mock(Calendar)({}),
  Layer.mock(DeviceService)({}),
  Layer.mock(GitVcsDriver)({}),
  Layer.mock(GitWorkflowService)({}),
  Layer.mock(HardwareWatch)({}),
  Layer.mock(LocalModelsService)({}),
  Layer.mock(LocalVmService)({}),
  Layer.mock(Mail)({}),
  Layer.mock(ScribeEngine)({}),
  Layer.mock(ManagedProjectFolders)({ namedProjectsRoot: "" }),
  Layer.mock(ModelBenchmarks)({}),
  McpProviderSessions.layer,
  Layer.mock(PullRequestReviewGuideService.PullRequestReviewGuideService)({}),
  Layer.mock(OrchestratorV2)({}),
  Layer.mock(RestartPauseService)({}),
  Layer.mock(PreviewAutomationBroker)({}),
  Layer.mock(PreviewBrowser)({}),
  Layer.mock(PreviewManager)({}),
  Layer.mock(ProjectService)({}),
  Layer.mock(ProjectSetupScriptRunner)({}),
  Layer.mock(ProviderAdapterRegistryV2)({}),
  Layer.mock(ProviderRegistry)({}),
  Layer.mock(ReviewService)({}),
  Layer.mock(SavedItemExecution)({}),
  Layer.mock(SavedItemService)({}),
  Layer.mock(ScheduledTaskService)({}),
  Layer.mock(SecretRequests)({}),
  Layer.mock(ServerEnvironment)({}),
  Layer.mock(ServerSecretStore)({}),
  Layer.mock(ServerSettingsService)({}),
  Layer.mock(SourceControlRepositoryService)({}),
  Layer.mock(TaskBoardService)({}),
  Layer.mock(ThreadLaunchService)({}),
  Layer.mock(ThreadManagementService)({}),
  Layer.mock(ThreadSearch)({}),
  Layer.mock(VcsStatusBroadcaster)({}),
  ServerConfig.layerTest(process.cwd(), { prefix: "t3-agent-context-budget-" }),
).pipe(Layer.provideMerge(NodeServices.layer));

const utf8Bytes = (text: string) => Buffer.byteLength(text, "utf8");

const claudeSystemAppend = () => {
  const { systemPrompt } = makeClaudeQueryOptions({
    modelSelection: {
      instanceId: ProviderInstanceId.make(CLAUDE_PROVIDER),
      model: "claude-opus-5-5",
    },
    nativeThreadId: "context-budget",
    resume: false,
    cwd: null,
    mcpServers: { leonidas: { type: "http", url: "http://127.0.0.1/mcp" } },
    // A Claude config folder that does not exist: the user's own plugins (ponytail) must not
    // change the measure.
    environment: { CLAUDE_CONFIG_DIR: "t3-agent-context-budget-missing-claude-config" },
  });
  return typeof systemPrompt === "object" && "append" in systemPrompt ? systemPrompt.append : "";
};

const codexAdditionalContext = () =>
  Object.values(
    buildCodexAdditionalContext(
      { model: "gpt-6.1-sol", modelName: "GPT-6.1 Sol", reasoningEffort: "high" },
      { browser: true, device: true },
    ),
  )
    .map((entry) => entry.value)
    .join("");

// Growth needs a reason: lower the values in agentContextBudget.json when the text shrinks.
it.effect("agent context matches the committed budget", () =>
  Effect.gen(function* () {
    const mcp = yield* McpServer.McpServer;
    const measured = {
      claudeSystemAppendBytes: utf8Bytes(claudeSystemAppend()),
      codexAdditionalContextBytes: utf8Bytes(codexAdditionalContext()),
      // The model sees these fields. outputSchema and annotations are protocol metadata.
      mcpToolListJsonBytes: utf8Bytes(
        JSON.stringify(
          mcp.tools.map(({ tool }) => ({
            name: tool.name,
            description: tool.description,
            inputSchema: tool.inputSchema,
          })),
        ),
      ),
    };
    expect(measured).toEqual(budget);
    // Claude must see the plan tool without a tool search, or its chats get no plan card.
    expect(mcp.tools.find(({ tool }) => tool.name === "leo_plan_update")?.tool._meta).toEqual({
      "anthropic/alwaysLoad": true,
    });
  }).pipe(
    Effect.provide(
      McpHttpServer.layerTools.pipe(
        Layer.provideMerge(McpServer.McpServer.layer),
        Layer.provide(toolHandlerServices),
      ),
    ),
  ),
);
