import {
  DevPreviewError,
  ImagesError,
  OrchestrationDispatchCommandError,
  ScribeEngineError,
  TaskBoardReadError,
} from "@t3tools/contracts";
import * as DevPreviewService from "./devPreview/DevPreviewService.ts";
import * as ImageService from "./images/ImageService.ts";
import * as LocalModelsService from "./localModels/LocalModelsService.ts";
import * as RestartPauseService from "./orchestration-v2/RestartPauseService.ts";
import * as AttachmentArchive from "./files/AttachmentArchive.ts";
import * as SubagentRuns from "./subagents/SubagentRuns.ts";
import * as SubagentDraftLive from "./subagents/subagentDraftLive.ts";
import { readDailyReview, reopenProofClose } from "./taskBoard/dailyReview.ts";
import { isPathInRoot } from "./taskBoard/aiosWorkspaces.ts";
import * as WorkspacePictures from "./taskBoard/workspacePictures.ts";
import * as TaskBoardService from "./taskBoard/TaskBoardService.ts";
import { makeWorkspaceVersioner } from "./taskBoard/workspaceVersion.ts";
import * as AreaSyncService from "./areaSync/AreaSyncService.ts";
import { syncTeachStatus } from "./teachStatus/teachStatus.ts";
import { SpawnApprovals } from "./subagents/SpawnApprovals.ts";
import { ThreadBlockCopyRepository } from "./persistence/ThreadBlockCopies.ts";
import { wakeThreadAfterLateSpawnApproval } from "./subagents/wakeAfterSpawnApproval.ts";
import { readAiosModelTiersNear } from "./subagents/spawnTiers.ts";
import { listSubagents, subagentSources } from "./subagents/subagentCatalog.ts";
import { subagentWorkspaceProjects } from "./subagents/workspaceProjects.ts";
import {
  createStudioSubagent,
  deleteStudioSubagent,
  duplicateStudioSubagent,
  updateStudioSubagent,
} from "./subagents/subagentStudioWrites.ts";
import { appendDraft, feedStream } from "./events/eventsRpc.ts";
import * as AutomationService from "./automations/AutomationService.ts";
import * as DutyService from "./duties/DutyService.ts";
import { makeFreeStepsReader } from "./automations/freeSteps.ts";
import { answerHelp } from "./help/helpAnswer.ts";
import { answerWords } from "./help/wordsAnswer.ts";
import * as PushService from "./push/PushService.ts";
import * as MarketingRpc from "./marketing/marketingRpc.ts";
import * as ContentRpc from "./content/contentRpc.ts";
import * as HardwareWatch from "./hardwareWatch/HardwareWatch.ts";
import * as SystemCare from "./hardwareWatch/SystemCare.ts";
import * as PromptPrediction from "./workspace/PromptPrediction.ts";
import * as VoiceDictation from "./scribe/VoiceDictation.ts";
import * as VoiceKeyStore from "./scribe/VoiceKeyStore.ts";
import * as ScribeEngine from "./scribe/ScribeEngine.ts";
import * as VoiceLogMemory from "./scribe/VoiceLogMemory.ts";
import * as ScribeStats from "./scribe/scribeStats.ts";
import * as ScribeStatus from "./scribe/ScribeStatus.ts";
import * as ScribeSupervisor from "./scribe/ScribeSupervisor.ts";
import { readLayaUsage } from "./laya/layaUsage.ts";
import { readPonytailUsage } from "./ponytail/ponytailUsage.ts";
import { mergeByDriver, readProviderTotals } from "./ponytail/providerTotals.ts";
import { codexPonytailHooks } from "./provider/CodexPonytailHooks.ts";
import {
  codexHomeOf,
  isPonytailPluginEnabled,
  readCodexPonytailState,
} from "./provider/PonytailEnsure.ts";
import { readGameModeStatus, runGameModeAction } from "./gameMode/gameMode.ts";
import { readReleaseStatus } from "./releaseStatus/releaseStatus.ts";
import { homeNews, homeWeather } from "./taskBoard/homeFeeds.ts";
import { appendTradingEvents } from "./trading/appendTradingEvents.ts";
import { crewResult, makeCrewRunner } from "./trading/crewRunner.ts";
import { saveTradingSettings } from "./trading/tradingSettings.ts";
import { readTradingState, requireTradingRoot } from "./trading/readTradingState.ts";
import { readTradingRiskRules } from "./trading/tradingRiskRules.ts";
import { savePackConsent } from "./trading/tradingPack.ts";
import {
  importTradingExport,
  listTradingImports,
  makeTradingImportWatch,
} from "./trading/tradingImports.ts";
import { addManualTrade } from "./trading/tradingManualTrade.ts";
import { readDayNote, saveDayNote } from "./trading/tradingDays.ts";
import { readScreenshot, saveScreenshot } from "./trading/tradingScreenshots.ts";
import {
  listResources,
  readLibraryIndex,
  readLibraryPage,
  saveResource,
  searchLibrary,
} from "./trading/tradingLibrary.ts";
import * as PromptSuggestion from "./workspace/PromptSuggestion.ts";
import * as SkillPick from "./workspace/SkillPick.ts";
import { isListedSkillFile, isSkillRoot, readSkillDetail } from "./workspace/SkillDetail.ts";
import { skillSaveFolders, writeSkill } from "./workspace/SkillSave.ts";
import * as TextGeneration from "./textGeneration/TextGeneration.ts";
import * as Crypto from "effect/Crypto";
import * as ArchiveRetro from "./orchestration-v2/ArchiveRetro.ts";
import * as Orchestrator from "./orchestration-v2/Orchestrator.ts";

import * as Clock from "effect/Clock";
import * as DateTime from "effect/DateTime";
import * as Duration from "effect/Duration";
import * as Base64 from "effect/encoding/Base64";
import * as Effect from "effect/Effect";
import { layaStatus, startLayaInstall, wireLayaProject } from "./laya/layaSetup.ts";
import { makeThreadHandoff, makeThreadSweep } from "./laya/threadSweepService.ts";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Path from "effect/Path";
import * as HostProcess from "@t3tools/shared/HostProcess";
import { readCoreSkillUpdate, takeCoreSkill } from "./provider/CoreSkillLinks.ts";
import * as Queue from "effect/Queue";
import * as Ref from "effect/Ref";
import * as Schema from "effect/Schema";
import * as Result from "effect/Result";
import * as Stream from "effect/Stream";
import { rpcInitialItems } from "./rpcInitialItems.ts";
import { subscribeChatGptHandoff } from "./provider/CodexChatGptHandoff.ts";
import { subscribeCodexAuthCallback } from "./provider/CodexAuthCallback.ts";
import {
  DEFAULT_SUBAGENT_FREE_TIER_MODELS,
  SubagentEditError,
  SkillCreateError,
  AcpRegistryOperationError,
  CommandId,
  authScopeResponse,
  AuthAccessStreamError,
  type AuthAccessStreamEvent,
  AuthOrchestrationOperateScope,
  type AuthEnvironmentScope,
  type ScheduledTaskListResult,
  AuthSessionId,
  ClientConnectionMethod,
  ClientDeviceType,
  ClientOs,
  ClientSurface,
  ClientWebDeployment,
  type DiscoveredLocalServerList,
  type EditorId,
  type FileManagerRevealKind,
  type OrchestrationClientOrigin,
  type OrchestrationV2Command,
  type GitActionProgressEvent,
  type GitManagerServiceError,
  type MessageId,
  type AcpRegistryImportSessionInput,
  type AcpRegistryDeleteSessionInput,
  type AcpRegistryDisableProviderInput,
  type AcpRegistryListProvidersInput,
  type AcpRegistryListSessionsInput,
  type AcpRegistrySetProviderInput,
  OrchestrationGetFullThreadDiffError,
  OrchestrationSearchThreadsError,
  OrchestrationV2SearchThreadError,
  OrchestrationGetTurnDiffError,
  ORCHESTRATION_V2_WS_METHODS,
  ORCHESTRATION_PROTOCOL_QUERY_PARAM,
  ORCHESTRATION_PROTOCOL_VERSION,
  OrchestrationV2DispatchCommandError,
  OrchestrationV2GetShellSnapshotError,
  OrchestrationV2GetThreadProjectionError,
  OrchestrationV2ThreadLaunchError,
  type OrchestrationProjectShell,
  type OrchestrationV2ShellSnapshot,
  type OrchestrationV2ThreadStreamItem,
  type ProjectEntriesFailure,
  type ProjectFileFailure,
  type ProjectFileOperation,
  type ProjectMutation,
  ProjectListEntriesError,
  InstructionFileError,
  type InstructionFileReadInput,
  ProjectReadFileError,
  ProjectSearchContentsError,
  ProjectSearchEntriesError,
  ProjectWriteFileError,
  ProjectMutationError,
  ProviderUploadFeedbackError,
  ProviderSetupError,
  RelayClientInstallFailedError,
  type RelayClientInstallProgressEvent,
  type ServerConfig as ClientServerConfig,
  hashServerProviderMetadata,
  type ServerConfigStreamEvent,
  type ServerLifecycleStreamEvent,
  type FilesystemBrowseFailure,
  FilesystemBrowseError,
  AssetWorkspaceContextNotFoundError,
  AssetWorkspaceContextResolutionError,
  ChatAttachmentId,
  PersistChatAttachmentsError,
  RpcClientId,
  EnvironmentAuthorizationError,
  type Project,
  type ProjectId,
  type ProviderDriverKind,
  type ProviderInstanceId,
  ThreadId,
  type TerminalMetadataStreamEvent,
  type PullRequestRef,
  WS_METHODS,
  WsRpcGroup,
} from "@t3tools/contracts";
import {
  HttpRouter,
  HttpServerRequest,
  HttpServerRespondable,
  HttpServerResponse,
} from "effect/http";
import { RpcSerialization, RpcServer } from "effect/rpc";
import type * as RpcGroup from "effect/rpc/RpcGroup";
import type * as ServerSecretStore from "./auth/ServerSecretStore.ts";
import type * as ProjectFaviconResolver from "./project/ProjectFaviconResolver.ts";

import * as CheckpointDiffQuery from "./checkpointing/CheckpointDiffQuery.ts";
import * as ServerConfig from "./config.ts";
import * as EnvironmentTheme from "./environmentTheme.ts";
import * as Keybindings from "./keybindings.ts";
import * as ExternalLauncher from "./process/externalLauncher.ts";
import * as ThreadManagementService from "./orchestration-v2/ThreadManagementService.ts";
import * as CommandOutputHub from "./orchestration-v2/CommandOutputHub.ts";
import * as McpAppRequests from "./mcpApps/McpAppRequests.ts";
import * as ProviderSessionManager from "./orchestration-v2/ProviderSessionManager.ts";
import {
  queryThreadContextBreakdown,
  reconnectThreadMcpServer,
} from "./orchestration-v2/contextBreakdown.ts";
import * as ThreadLaunchService from "./orchestration-v2/ThreadLaunchService.ts";
import * as ThreadMessageIntake from "./orchestration-v2/ThreadMessageIntake.ts";
import * as IdAllocator from "@t3tools/provider-core/server/IdAllocator";
import * as ScheduledTasks from "./scheduledTasks/ScheduledTaskService.ts";
import * as SavedItems from "./savedItems/SavedItemService.ts";
import * as SavedItemExecution from "./savedItems/SavedItemExecution.ts";
import * as SecretRequests from "./secrets/SecretRequests.ts";
import {
  archivedShellStreamItemFromThreadShell,
  buildActiveShellSnapshot,
  bufferShellLiveStream,
  coalesceShellApplicationEvents,
  coalesceStoredThreadEvents,
  composeShellStreamWithEnrichment,
  dedupeShellEnrichment,
  loadShellSnapshotParts,
  shellStreamItemFromEnrichmentRefresh,
  shellStreamItemFromThreadShell,
  shellStreamItemsFromInitialSnapshot,
  shellStreamItemsFromResumeSnapshot,
  skipUnchangedThreadShells,
  toShellApplicationEvent,
  type ShellApplicationEvent,
} from "./orchestration-v2/ShellStream.ts";
import { ORCHESTRATION_V2_PROJECTION_SCHEMA_VERSION } from "./orchestration-v2/ProjectionStore.ts";
import { bufferLiveStream } from "./orchestration-v2/LiveStreamBudget.ts";
import { coalesceThreadLiveStream } from "./orchestration-v2/ThreadLiveEventCoalescer.ts";
import {
  buildBoundedThreadStreamSnapshot,
  decideThreadResume,
  isThreadReplayRawPayloadSafe,
  threadReplayEncodedBytes,
  THREAD_RESUME_MAX_REPLAY_EVENTS,
} from "./orchestration-v2/ThreadStream.ts";
import {
  buildBoundedThreadProjection,
  THREAD_HISTORY_PAGE_POLICY,
  THREAD_HISTORY_SNAPSHOT_ROW_LIMIT,
} from "./orchestration-v2/threadHistoryPaging.ts";
import {
  makeLiveBodyDeduper,
  projectDomainEventForWire,
  projectThreadProjectionForWire,
} from "./orchestration-v2/WireProjection.ts";
import { dedupeSnapshotBodies } from "@t3tools/shared/orchestrationV2DedupedBodies";
import * as ProjectStore from "./orchestration-v2/ProjectStore.ts";
import * as ThreadSearch from "./orchestration-v2/ThreadSearch.ts";
import * as OrchestrationEventStore from "./persistence/OrchestrationEventStore.ts";
import { userFacingDispatchErrorMessage } from "./orchestration-v2/UserFacingErrors.ts";
import * as ProviderRegistry from "./provider/ProviderRegistry.ts";
import * as ProviderInstanceRegistry from "./provider/ProviderInstanceRegistry.ts";
import * as AcpRegistrySupport from "@t3tools/provider-acp-registry/server/AcpRegistrySupport";
import * as AcpRegistryRuntimeCoordinator from "@t3tools/provider-acp-registry/server/AcpRegistryRuntimeCoordinator";
import * as ModelManifest from "./provider/ModelManifest.ts";
import * as ProviderLatestVersions from "@t3tools/provider-core/server/ProviderLatestVersions";
import { LEONIDAS_REPLY_STYLE } from "@t3tools/provider-core/server/outputStandard";
import {
  listAlsoLoads,
  readInstructionFile,
  resolveInstructionFile,
  writeInstructionFile,
} from "./project/InstructionFiles.ts";
import type { InstructionFileScope, InstructionFileTarget } from "./project/InstructionFiles.ts";
import { listReplyStyles } from "@t3tools/provider-core/server/replyStyles";
import { latestProviderVersionCacheKeys } from "@t3tools/provider-core/server/maintenanceResolver";
import * as ProviderMaintenanceRunner from "./provider/providerMaintenanceRunner.ts";
import * as ProviderAuthService from "./provider/ProviderAuthService.ts";
import { makeProviderInstallation } from "./provider/providerInstallation.ts";
import * as ServerSelfUpdate from "./cloud/selfUpdate.ts";
import * as ServerLifecycleEvents from "./serverLifecycleEvents.ts";
import * as ServerRuntimeStartup from "./serverRuntimeStartup.ts";
import * as ServerSettings from "./serverSettings.ts";
import * as DatabaseStorage from "./persistence/DatabaseStorage.ts";
import * as StorageCleanup from "./storageCleanup.ts";
import * as TerminalManager from "./terminal/Manager.ts";
import { terminalOutputStream, withTerminalOutputWindow } from "./terminal/OutputProtocol.ts";
import * as PreviewAutomationBroker from "./mcp/PreviewAutomationBroker.ts";
import * as ServerBrowser from "./preview/ServerBrowser.ts";
import * as LocalVmService from "./localVm/LocalVmService.ts";
import * as DeviceService from "./device/DeviceService.ts";
import { remoteSshDeviceHosts } from "./device/localSshDeviceHost.ts";
import * as PreviewManager from "./preview/Manager.ts";
import { issueAssetUrl } from "./assets/AssetAccess.ts";
import {
  attachmentRelativePath,
  chatAttachmentStableKey,
  createDeterministicAttachmentId,
} from "./attachmentStore.ts";
import { parseBase64DataUrl } from "./imageMime.ts";
import { deletePendingAttachment, issueAttachmentUploadUrl } from "./assets/AttachmentUpload.ts";
import * as PortScanner from "./preview/PortScanner.ts";
import * as WorkspaceEntries from "./workspace/WorkspaceEntries.ts";
import * as KnownWorkspaces from "./workspace/KnownWorkspaces.ts";
import * as WorkspaceFileSystem from "./workspace/WorkspaceFileSystem.ts";
import { readWorkflowScript } from "./orchestration-v2/workflowScriptQuery.ts";
import * as WorkspacePaths from "./workspace/WorkspacePaths.ts";
import * as VcsStatusBroadcaster from "./vcs/VcsStatusBroadcaster.ts";
import * as VcsProvisioningService from "./vcs/VcsProvisioningService.ts";
import * as GitWorkflowService from "./git/GitWorkflowService.ts";
import { refreshPushedPullRequests } from "./git/refreshPushedPullRequests.ts";
import { linkCreatedPullRequest } from "./git/linkCreatedPullRequest.ts";
import * as ReviewService from "./review/ReviewService.ts";
import * as ProjectEnrichmentService from "./project/ProjectEnrichmentService.ts";
import * as ProjectService from "./project/ProjectService.ts";
import { threadWorkspaceRoot } from "./project/threadWorkspaceRoot.ts";
import * as ManagedProjectFolders from "./project/ManagedProjectFolders.ts";
import { projectMutationOperation } from "./project/ProjectMutation.ts";
import { describeProjectMutationFailure } from "./project/projectMutationMessage.ts";
import * as ProjectCloneTracker from "./project/ProjectCloneTracker.ts";
import * as RepositoryIdentityResolver from "./project/RepositoryIdentityResolver.ts";
import * as WorktreeSetupTracker from "./project/WorktreeSetupTracker.ts";
import * as ServerEnvironment from "./environment/ServerEnvironment.ts";
import * as DirectEndpoints from "./environment/DirectEndpoints.ts";
import * as RemoteOpenTargets from "./environment/RemoteOpenTargets.ts";
import * as DefectReporter from "./observability/DefectReporter.ts";
import * as EventLoopMonitor from "./observability/EventLoopMonitor.ts";
import * as BackgroundPolicy from "./background/BackgroundPolicy.ts";
import * as EnvironmentAuth from "./auth/EnvironmentAuth.ts";
import { requiredScopeForDeviceList, rpcAuthorizationError } from "./auth/RpcAuthorization.ts";
import * as RpcAuthorization from "./auth/RpcAuthorization.ts";
import { RpcInstrumentation, rpcInstrumentationLayer } from "./observability/RpcInstrumentation.ts";
import * as ProcessDiagnostics from "./diagnostics/ProcessDiagnostics.ts";
import * as ProcessResourceMonitor from "./diagnostics/ProcessResourceMonitor.ts";
import * as ResourceTelemetry from "./resourceTelemetry/ResourceTelemetry.ts";
import * as HostResources from "./resourceTelemetry/HostResources.ts";
import * as AnalyticsService from "./telemetry/AnalyticsService.ts";
import { featureUsage } from "./telemetry/FeatureUsage.ts";
import type { TelemetryOwner } from "./telemetry/Identify.ts";
import { readChatQuota } from "./usage/ChatQuotaLog.ts";
import * as UsageService from "./usage/UsageService.ts";
import { HttpClient } from "effect/http";
import { testApiKey } from "./apiKeys/testApiKey.ts";
import * as ModelBenchmarks from "./benchmarks/ModelBenchmarks.ts";
import * as Calendar from "./calendar/Calendar.ts";
import * as Mail from "./mail/Mail.ts";
import { readModelRunStats } from "./benchmarks/ModelRunStats.ts";
import * as TraceDiagnostics from "./diagnostics/TraceDiagnostics.ts";
import * as PullRequestService from "./pullRequest/PullRequestService.ts";
import * as PullRequestReviewGuideService from "./pullRequest/PullRequestReviewGuideService.ts";
import { listLinkedPullRequestThreads } from "./pullRequest/linkedThreads.ts";
import { pullRequestSyncKey } from "./pullRequest/pullRequestSyncKey.ts";
import * as SqlClient from "effect/sql/SqlClient";
import * as PullRequestSyncReactor from "./orchestration-v2/PullRequestSyncReactor.ts";
import * as SourceControlDiscovery from "./sourceControl/SourceControlDiscovery.ts";
import * as OtlpEndpointCheck from "./observability/OtlpEndpointCheck.ts";
import * as SourceControlRepositoryService from "./sourceControl/SourceControlRepositoryService.ts";
import * as SourceControlBuiltInDrivers from "./sourceControl/builtInDrivers.ts";
import * as SourceControlProviderRegistry from "./sourceControl/SourceControlProviderRegistry.ts";
import * as GitVcsDriver from "./vcs/GitVcsDriver.ts";
import * as VcsDriverRegistry from "./vcs/VcsDriverRegistry.ts";
import * as VcsProjectConfig from "./vcs/VcsProjectConfig.ts";
import * as PairingGrantStore from "./auth/PairingGrantStore.ts";
import * as SessionStore from "./auth/SessionStore.ts";
import { failEnvironmentAuthInvalid, failEnvironmentInternal } from "./auth/http.ts";
import * as RelayClient from "@t3tools/shared/relayClient";
import { isTelemetryIdHash } from "@t3tools/shared/telemetryId";
import { onlyCardsLinkedTo, onlyProjectCards } from "@t3tools/shared/taskPresence";
import {
  sameUsageLimitCommandCoverage,
  withUsageLimitsCommands,
} from "@t3tools/shared/usageLimits";
import * as AgentSessionScanner from "./project/AgentSessionScanner.ts";
import * as AgentSessionImporter from "./project/AgentSessionImporter.ts";
import * as UsageLimitSources from "./usage/UsageLimitSources.ts";
import { makeHandlerContext, type HandlerMap } from "./wsRpcHandlers.ts";

const CONFIG_DISCOVERY_TIMEOUT = Duration.seconds(5);
const isProviderUploadFeedbackError = Schema.is(ProviderUploadFeedbackError);

const resolveDiscoveryForConfig = <A, E, R>(
  discovery: Effect.Effect<A, E, R>,
  onTimeout: () => A,
) =>
  discovery.pipe(
    Effect.timeoutOption(CONFIG_DISCOVERY_TIMEOUT),
    Effect.map(Option.getOrElse(onTimeout)),
  );

export const resolveAvailableEditorsForConfig = <A, E, R>(
  discovery: Effect.Effect<ReadonlyArray<A>, E, R>,
) => resolveDiscoveryForConfig(discovery, () => []);

const resolveFileManagerRevealKindForConfig = <E, R>(
  discovery: Effect.Effect<FileManagerRevealKind | undefined, E, R>,
) => resolveDiscoveryForConfig(discovery, () => undefined);

type EditorDiscovery = Pick<
  ExternalLauncher.ExternalLauncher["Service"],
  "resolveAvailableEditors" | "resolveFileManagerRevealKind"
>;

const resolveEditorConfig = Effect.fn("ws.resolveEditorConfig")(function* <E, R>(
  availableEditors: ReadonlyArray<EditorId>,
  revealKind: Effect.Effect<FileManagerRevealKind | undefined, E, R>,
) {
  const fileManagerRevealKind = availableEditors.includes("file-manager")
    ? yield* revealKind
    : undefined;
  return {
    availableEditors,
    ...(fileManagerRevealKind === undefined
      ? {}
      : {
          shellRevealInFileManager: true,
          shellRevealInFileManagerKind: fileManagerRevealKind,
        }),
  };
});

/** Puts the lists `stripHeavyProviderStartupMetadata` removed back from `previous`. */
function restoreHeavyProviderMetadata(
  previous: ClientServerConfig["providers"],
  next: ClientServerConfig["providers"],
): ClientServerConfig["providers"] {
  const byInstanceId = new Map(previous.map((provider) => [provider.instanceId, provider]));
  return next.map((provider) => {
    const known = byInstanceId.get(provider.instanceId);
    if (!known) return provider;
    return {
      ...provider,
      skills: known.skills,
      slashCommands: known.slashCommands,
      ...(known.workspaceSnapshots ? { workspaceSnapshots: known.workspaceSnapshots } : {}),
    };
  });
}

export const withLateEditorConfig = <E, R>(
  config: ClientServerConfig,
  liveUpdates: Stream.Stream<ServerConfigStreamEvent, E, R>,
  launcher: EditorDiscovery,
) => {
  const lateEditorConfig = Stream.fromEffect(launcher.resolveAvailableEditors()).pipe(
    Stream.filter(
      (editors) =>
        editors.join() !== config.availableEditors.join() ||
        (editors.includes("file-manager") && config.shellRevealInFileManagerKind === undefined),
    ),
    // Unbounded, unlike the snapshot: the reveal-kind probe is not shared, so
    // a timeout here would cancel a probe that outlasts it every time.
    Stream.mapEffect((editors) =>
      resolveEditorConfig(editors, launcher.resolveFileManagerRevealKind()),
    ),
    Stream.filter(
      (editorConfig) =>
        editorConfig.availableEditors.join() !== config.availableEditors.join() ||
        editorConfig.shellRevealInFileManagerKind !== config.shellRevealInFileManagerKind,
    ),
    Stream.map((editorConfig) => ({ type: "editorsResolved" as const, editorConfig })),
  );

  return Stream.merge(liveUpdates, lateEditorConfig).pipe(
    Stream.mapAccum(
      (): ClientServerConfig => config,
      (current, event): readonly [ClientServerConfig, ReadonlyArray<ServerConfigStreamEvent>] => {
        switch (event.type) {
          case "editorsResolved": {
            const {
              availableEditors: _editors,
              shellRevealInFileManager: _reveal,
              shellRevealInFileManagerKind: _revealKind,
              ...rest
            } = current;
            const next = { ...rest, ...event.editorConfig };
            return [next, [{ version: 1, type: "snapshot", config: next }]];
          }
          case "keybindingsUpdated":
            return [{ ...current, ...event.payload }, [event]];
          case "providerStatuses": {
            // A stripped update must not empty the lists a late snapshot resends.
            const providers = event.providersMetadataUnchanged
              ? restoreHeavyProviderMetadata(current.providers, event.payload.providers)
              : event.payload.providers;
            return [{ ...current, providers }, [event]];
          }
          case "settingsUpdated":
            return [{ ...current, settings: event.payload.settings }, [event]];
          // Themes and usage-limit sources never ride in a snapshot; clients
          // carry their projected values across one.
          default:
            return [current, [event]];
        }
      },
    ),
  );
};

function unexpectedCompatibilityError(error: never): never {
  throw new Error(`Unhandled compatibility error: ${String(error)}`);
}

const persistChatAttachments = Effect.fn("ws.assets.persistChatAttachments")(function* (input: {
  readonly threadId: ThreadId;
  readonly messageId: MessageId;
  readonly attachments: ReadonlyArray<{
    readonly type: "image";
    readonly name: string;
    readonly mimeType: string;
    readonly sizeBytes: number;
    readonly dataUrl: string;
  }>;
}) {
  const config = yield* ServerConfig.ServerConfig;
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  return yield* Effect.forEach(
    input.attachments.map((attachment, index) => ({ attachment, index })),
    Effect.fn("ws.assets.persistChatAttachment")(function* ({ attachment, index }) {
      const parsed = parseBase64DataUrl(attachment.dataUrl);
      if (parsed === null || parsed.mimeType !== attachment.mimeType.toLowerCase()) {
        return yield* new PersistChatAttachmentsError({
          message: `Attachment ${attachment.name} has an invalid image payload.`,
        });
      }
      const bytes = yield* Effect.fromResult(Base64.decode(parsed.base64)).pipe(
        Effect.mapError(
          (cause) =>
            new PersistChatAttachmentsError({
              message: `Attachment ${attachment.name} is not valid base64.`,
              cause,
            }),
        ),
      );
      if (bytes.byteLength !== attachment.sizeBytes) {
        return yield* new PersistChatAttachmentsError({
          message: `Attachment ${attachment.name} size does not match its payload.`,
        });
      }
      const rawId = createDeterministicAttachmentId(
        input.threadId,
        chatAttachmentStableKey(input.messageId, index, bytes),
      );
      if (rawId === null) {
        return yield* new PersistChatAttachmentsError({
          message: "Could not allocate an attachment identifier.",
        });
      }
      const persisted = {
        type: "image" as const,
        id: ChatAttachmentId.make(rawId),
        name: attachment.name,
        mimeType: attachment.mimeType,
        sizeBytes: attachment.sizeBytes,
      };
      yield* fileSystem
        .writeFile(path.join(config.attachmentsDir, attachmentRelativePath(persisted)!), bytes)
        .pipe(
          Effect.mapError(
            (cause) =>
              new PersistChatAttachmentsError({
                message: `Could not persist attachment ${attachment.name}.`,
                cause,
              }),
          ),
        );
      return persisted;
    }),
    { concurrency: 2 },
  );
});

function projectEntriesFailureContext(error: WorkspaceEntries.WorkspaceEntriesError): {
  readonly failure: ProjectEntriesFailure;
  readonly normalizedCwd?: string;
  readonly timeout?: string;
  readonly detail?: string;
} {
  switch (error._tag) {
    case "WorkspaceRootNotExistsError":
      return {
        failure: "workspace_root_not_found",
        normalizedCwd: error.normalizedWorkspaceRoot,
      };
    case "WorkspaceRootCreateFailedError":
      return {
        failure: "workspace_root_create_failed",
        normalizedCwd: error.normalizedWorkspaceRoot,
      };
    case "WorkspaceRootStatFailedError":
      return {
        failure: "workspace_root_stat_failed",
        normalizedCwd: error.normalizedWorkspaceRoot,
        detail: error.phase,
      };
    case "WorkspaceRootNotDirectoryError":
      return {
        failure: "workspace_root_not_directory",
        normalizedCwd: error.normalizedWorkspaceRoot,
      };
    case "WorkspaceEntriesReadDirectoryError":
      return {
        failure: "directory_list_failed",
        ...(error.cwd !== undefined ? { normalizedCwd: error.cwd } : {}),
        detail: error.message,
      };
    case "WorkspaceSearchIndexCreateFailed":
      return {
        failure: "search_index_create_failed",
        normalizedCwd: error.cwd,
        detail: error.reason,
      };
    case "WorkspaceSearchIndexScanTimedOut":
      return {
        failure: "search_index_scan_timed_out",
        normalizedCwd: error.cwd,
        timeout: error.timeout,
      };
    case "WorkspaceSearchIndexSearchFailed":
      return {
        failure: "search_index_search_failed",
        normalizedCwd: error.cwd,
        detail: error.reason,
      };
    default:
      return unexpectedCompatibilityError(error);
  }
}

function filesystemBrowseFailureContext(error: WorkspaceEntries.WorkspaceEntriesBrowseError): {
  readonly failure: FilesystemBrowseFailure;
  readonly parentPath?: string;
  readonly platform?: string;
} {
  switch (error._tag) {
    case "WorkspaceEntriesWindowsPathUnsupportedError":
      return { failure: "windows_path_unsupported", platform: error.platform };
    case "WorkspaceEntriesCurrentProjectRequiredError":
      return { failure: "current_project_required" };
    case "WorkspaceEntriesReadDirectoryError":
      return { failure: "read_directory_failed", parentPath: error.parentPath };
    default:
      return unexpectedCompatibilityError(error);
  }
}

function projectFileFailureContext(
  error:
    | WorkspaceFileSystem.WorkspaceFileSystemError
    | WorkspacePaths.WorkspacePathOutsideRootError
    | KnownWorkspaces.UnknownWorkspaceError,
): {
  readonly failure: ProjectFileFailure;
  readonly resolvedPath?: string;
  readonly resolvedWorkspaceRoot?: string;
  readonly operation?: ProjectFileOperation;
  readonly operationPath?: string;
} {
  switch (error._tag) {
    case "WorkspacePathOutsideRootError":
    case "UnknownWorkspaceError":
      return { failure: "workspace_path_outside_root" };
    case "WorkspaceFileSystemOperationError":
      return {
        failure: "operation_failed",
        resolvedPath: error.resolvedPath,
        operation: error.operation,
        operationPath: error.operationPath,
      };
    case "WorkspaceFilePathEscapeError":
      return {
        failure: "resolved_path_outside_root",
        resolvedPath: error.resolvedPath,
        resolvedWorkspaceRoot: error.resolvedWorkspaceRoot,
      };
    case "WorkspacePathNotFileError":
      return { failure: "path_not_file", resolvedPath: error.resolvedPath };
    case "WorkspaceBinaryFileError":
      return { failure: "binary_file", resolvedPath: error.resolvedPath };
    case "WorkspacePathExistsError":
      return { failure: "path_exists", resolvedPath: error.resolvedPath };
    case "WorkspaceFileChangedError":
      return { failure: "file_changed", resolvedPath: error.resolvedPath };
    default:
      return unexpectedCompatibilityError(error);
  }
}

const PROVIDER_STATUS_DEBOUNCE_MS = 200;
const INITIAL_PROVIDER_METADATA_DELAY_MS = 1_800;

function stripHeavyProviderStartupMetadata(
  providers: ClientServerConfig["providers"],
): ClientServerConfig["providers"] {
  let stripped = false;
  const next = providers.map((provider) => {
    const hasSkills = (provider.skills?.length ?? 0) > 0;
    const hasSlashCommands = (provider.slashCommands?.length ?? 0) > 0;
    const hasWorkspaceSnapshots = (provider.workspaceSnapshots?.length ?? 0) > 0;
    if (!hasSkills && !hasSlashCommands && !hasWorkspaceSnapshots) {
      return provider;
    }
    stripped = true;
    return {
      ...provider,
      ...(hasSkills ? { skills: [] } : {}),
      ...(hasSlashCommands ? { slashCommands: [] } : {}),
      ...(hasWorkspaceSnapshots ? { workspaceSnapshots: [] } : {}),
    };
  });
  return stripped ? next : providers;
}

// Middleware added later wraps middleware added earlier, so instrumentation wraps authorization.
const ServerWsRpcGroup = WsRpcGroup.middleware(RpcInstrumentation);
type WsRpcHandlerServices =
  | Crypto.Crypto
  | FileSystem.FileSystem
  | OrchestrationEventStore.OrchestrationEventStore
  | Orchestrator.OrchestratorV2
  | Path.Path
  | ProjectEnrichmentService.ProjectEnrichmentService
  | ProjectFaviconResolver.ProjectFaviconResolver
  | ProjectService.ProjectService
  | ProjectStore.ProjectStoreV2
  | ServerConfig.ServerConfig
  | ServerSecretStore.ServerSecretStore
  | SqlClient.SqlClient
  | ThreadManagementService.ThreadManagementService
  | TraceDiagnostics.TraceDiagnostics
  | WorkspacePaths.WorkspacePaths;
type WsRpcHandlers = HandlerMap<RpcGroup.Rpcs<typeof ServerWsRpcGroup>, WsRpcHandlerServices>;
// Shared by every connection, so two clients on one board compare against one copy.
const versionWorkspaceReply = makeWorkspaceVersioner();

// Replaying each intervening event costs a shell refetch; past this gap a
// single O(active-threads) snapshot is cheaper and bounded.
const SHELL_RESUME_MAX_GAP = 1_000;
// Row count alone does not bound replay memory: a few events with large tool
// payloads can decode to gigabytes. Before replaying, sum the serialized
// payload bytes of the range in SQL and reset with a snapshot past this budget.
const ORCHESTRATION_REPLAY_PAYLOAD_BUDGET_BYTES = 8 * 1024 * 1024;

function toAuthAccessStreamEvent(
  change: PairingGrantStore.BootstrapCredentialChange | SessionStore.SessionCredentialChange,
  revision: number,
  currentSessionId: AuthSessionId,
): AuthAccessStreamEvent {
  switch (change.type) {
    case "pairingLinkUpserted":
      return {
        version: 1,
        revision,
        type: "pairingLinkUpserted",
        payload: { ...change.pairingLink, ...authScopeResponse(change.pairingLink.scopes) },
      };
    case "pairingLinkRemoved":
      return {
        version: 1,
        revision,
        type: "pairingLinkRemoved",
        payload: { id: change.id },
      };
    case "clientUpserted":
      return {
        version: 1,
        revision,
        type: "clientUpserted",
        payload: {
          ...change.clientSession,
          ...authScopeResponse(change.clientSession.scopes),
          current: change.clientSession.sessionId === currentSessionId,
        },
      };
    case "clientRemoved":
      return {
        version: 1,
        revision,
        type: "clientRemoved",
        payload: { sessionId: change.sessionId },
      };
  }
}

const isClientSurface = Schema.is(ClientSurface);
const isClientConnectionMethod = Schema.is(ClientConnectionMethod);
const isClientDeviceType = Schema.is(ClientDeviceType);
const isClientOs = Schema.is(ClientOs);
const isClientWebDeployment = Schema.is(ClientWebDeployment);
const MAX_CLIENT_APP_VERSION_LENGTH = 64;
const MAX_CLIENT_BROWSER_LENGTH = 64;
const MAX_CLIENT_DEVICE_MODEL_LENGTH = 80;

export function hasCompatibleOrchestrationProtocol(url: URL): boolean {
  return (
    url.searchParams.get(ORCHESTRATION_PROTOCOL_QUERY_PARAM) ===
    String(ORCHESTRATION_PROTOCOL_VERSION)
  );
}

export function shouldUseBoundedThreadSnapshot(input: {
  readonly acceptBoundedSnapshot?: boolean;
}): boolean {
  return input.acceptBoundedSnapshot === true;
}

function readClientConnectionOrigin(
  request: HttpServerRequest.HttpServerRequest,
): OrchestrationClientOrigin {
  const url = HttpServerRequest.toURL(request);
  if (Option.isNone(url)) {
    return {};
  }
  const surface = url.value.searchParams.get("clientSurface");
  const appVersion = url.value.searchParams.get("clientAppVersion")?.trim() ?? "";
  return {
    ...(isClientSurface(surface) ? { surface } : {}),
    ...(appVersion !== "" && appVersion.length <= MAX_CLIENT_APP_VERSION_LENGTH
      ? { appVersion }
      : {}),
  };
}

// Client telemetry stays in this socket's RPC layer. It must not become a
// server-global "current client" because several client types can connect at once.
function readClientAnalyticsProps(request: HttpServerRequest.HttpServerRequest) {
  const url = HttpServerRequest.toURL(request);
  if (Option.isNone(url)) {
    return {};
  }

  const surface = url.value.searchParams.get("clientSurface");
  const appVersion = url.value.searchParams.get("clientAppVersion")?.trim() ?? "";
  const deviceType = url.value.searchParams.get("clientDeviceType");
  const os = url.value.searchParams.get("clientOs");
  const webDeployment = url.value.searchParams.get("clientWebDeployment");
  const browser = url.value.searchParams.get("clientBrowser")?.trim() ?? "";
  const connectionMethod = url.value.searchParams.get("connectionMethod");
  const rawOsMajorVersion = url.value.searchParams.get("clientOsMajorVersion") ?? "";
  const osMajorVersion = Number(rawOsMajorVersion);
  const deviceModel = url.value.searchParams.get("clientDeviceModel")?.trim() ?? "";
  const isMobile = surface === "mobile";
  const hasOsMajorVersion =
    isMobile && rawOsMajorVersion !== "" && Number.isInteger(osMajorVersion) && osMajorVersion > 0;
  const hasDeviceModel =
    isMobile && deviceModel !== "" && deviceModel.length <= MAX_CLIENT_DEVICE_MODEL_LENGTH;

  return {
    ...(isClientSurface(surface) ? { surface } : {}),
    ...(appVersion !== "" && appVersion.length <= MAX_CLIENT_APP_VERSION_LENGTH
      ? { appVersion, clientAppVersion: appVersion }
      : {}),
    ...(isClientOs(os)
      ? {
          clientOs: os,
          ...(isMobile && (os === "iOS" || os === "Android") ? { os } : {}),
        }
      : {}),
    ...(isClientDeviceType(deviceType) ? { clientDeviceType: deviceType } : {}),
    ...(surface === "web" && isClientWebDeployment(webDeployment) ? { webDeployment } : {}),
    ...(surface === "web" && browser !== "" && browser.length <= MAX_CLIENT_BROWSER_LENGTH
      ? { clientBrowser: browser }
      : {}),
    ...(hasOsMajorVersion ? { osMajorVersion, clientOsMajorVersion: osMajorVersion } : {}),
    ...(hasDeviceModel ? { deviceModel, clientDeviceModel: deviceModel } : {}),
    ...(isClientConnectionMethod(connectionMethod) ? { connectionMethod } : {}),
  };
}

/**
 * Owners a connecting client reports: its hashed T3 Connect account and its
 * hashed device id. Only hashes are accepted, so a raw id never reaches analytics.
 */
function readClientOwners(
  request: HttpServerRequest.HttpServerRequest,
): ReadonlyArray<TelemetryOwner> {
  const url = HttpServerRequest.toURL(request);
  if (Option.isNone(url)) {
    return [];
  }
  const params = url.value.searchParams;
  return (
    [
      ["connect", params.get("clientOwner")],
      ["device", params.get("clientDevice")],
    ] as const
  ).flatMap(([source, ownerId]) =>
    ownerId !== null && isTelemetryIdHash(ownerId) ? [{ source, ownerId }] : [],
  );
}

const canReplayPersistedRange = Effect.fnUntraced(function* (
  afterSequence: number,
  headSequence: number,
  maxGap: number,
) {
  const applicationEvents = yield* OrchestrationEventStore.OrchestrationEventStore;

  const replayGap = headSequence - afterSequence;
  if (replayGap < 0 || replayGap > maxGap) {
    return false;
  }
  const stats = yield* applicationEvents.getReplayStats({
    afterSequence,
    throughSequence: headSequence,
  });
  if (stats.rawPayloadBytes > ORCHESTRATION_REPLAY_PAYLOAD_BUDGET_BYTES) {
    yield* Effect.logDebug("orchestration replay replaced by snapshot", {
      afterSequence,
      headSequence,
      replayGap,
      eventCount: stats.eventCount,
      payloadBytes: stats.rawPayloadBytes,
      payloadBudgetBytes: ORCHESTRATION_REPLAY_PAYLOAD_BUDGET_BYTES,
    });
    return false;
  }
  return true;
});

const enrichProjectShells = Effect.fn("ws.orchestrationV2.enrichProjectShells")(
  (projects: ReadonlyArray<OrchestrationProjectShell>) =>
    Effect.flatMap(ProjectEnrichmentService.ProjectEnrichmentService, (projectEnrichment) =>
      Effect.forEach(
        projects,
        (project) =>
          projectEnrichment.getAvailable(project.workspaceRoot).pipe(
            Effect.map((enrichment) => ({
              project: {
                ...project,
                repositoryIdentity: enrichment.repositoryIdentity,
              },
              repositoryIdentityResolved: enrichment.repositoryIdentityResolved,
            })),
          ),
        { concurrency: 16 },
      ).pipe(
        Effect.map((enriched) => ({
          projects: enriched.map((entry) => entry.project),
          resolvedRepositoryIdentityRoots: enriched
            .filter((entry) => entry.repositoryIdentityResolved)
            .map((entry) => entry.project.workspaceRoot),
        })),
      ),
    ),
);

export const subscribeOrchestrationV2Thread = Effect.fn("ws.orchestrationV2.subscribeThread")(
  function* (input: {
    readonly threadId: ThreadId;
    readonly afterSequence?: number;
    readonly requestCompletionMarker?: boolean;
    readonly acceptBoundedSnapshot?: boolean;
    readonly acceptCompactTurnItems?: boolean;
    readonly acceptDedupedBodies?: boolean;
  }) {
    const threadManagement = yield* ThreadManagementService.ThreadManagementService;
    const dedupeBodies = input.acceptDedupedBodies === true;
    // Replay, snapshot, and live tail share one deduper: it must see every delivered record.
    const withLiveDedupe = <E, R>(stream: Stream.Stream<OrchestrationV2ThreadStreamItem, E, R>) =>
      dedupeBodies ? Stream.suspend(() => Stream.map(stream, makeLiveBodyDeduper())) : stream;
    const applicationEvents = yield* OrchestrationEventStore.OrchestrationEventStore;

    yield* Effect.annotateCurrentSpan({
      "orchestration_v2.thread_id": input.threadId,
    });
    yield* threadManagement.ensureLegacyTranscript(input.threadId).pipe(
      Effect.mapError(
        (cause) =>
          new OrchestrationV2GetThreadProjectionError({
            threadId: input.threadId,
            message: `Failed to hydrate migrated thread ${input.threadId}`,
            cause,
          }),
      ),
    );

    const eventStreamFrom = (afterSequence: number) =>
      threadManagement
        .streamStoredEventsFrom({
          threadId: input.threadId,
          afterSequence,
        })
        .pipe(
          Stream.map((stored) => ({
            kind: "event" as const,
            sequence: stored.sequence,
            event: projectDomainEventForWire(stored.event),
          })),
          coalesceThreadLiveStream,
          Stream.mapError(
            (cause) =>
              new OrchestrationV2GetThreadProjectionError({
                threadId: input.threadId,
                message: `Failed while streaming orchestration V2 thread ${input.threadId}`,
                cause,
              }),
          ),
        );

    const loadReplayThrough = (afterSequence: number, throughSequence: number) =>
      applicationEvents
        .readAgentEvents({
          threadId: input.threadId,
          afterSequence,
          throughSequence,
          limit: THREAD_RESUME_MAX_REPLAY_EVENTS + 1,
          // A row a newer build wrote (e.g. after a downgrade) must not fail
          // every resubscribe. The live tail resumes from `highWater`, so a
          // dropped row never hides later events.
          skipUnknownEventTypes: true,
        })
        .pipe(
          Stream.map((stored) => ({
            kind: "event" as const,
            sequence: stored.sequence,
            event: projectDomainEventForWire(stored.event),
          })),
          Stream.runCollect,
          Effect.map((items) => Array.from(items)),
          Effect.mapError(
            (cause) =>
              new OrchestrationV2GetThreadProjectionError({
                threadId: input.threadId,
                message: `Failed while replaying orchestration V2 thread ${input.threadId}`,
                cause,
              }),
          ),
        );

    const completionMarker =
      input.requestCompletionMarker === true
        ? Stream.make({ kind: "synchronized" as const })
        : Stream.empty;

    const snapshotThenLive = Effect.fn("ws.orchestrationV2.threadSnapshotThenLive")(function* () {
      const useBoundedSnapshot = shouldUseBoundedThreadSnapshot(input);
      const snapshot = yield* (
        useBoundedSnapshot
          ? threadManagement.getThreadSnapshotWindow(input.threadId, {
              rowLimit: THREAD_HISTORY_SNAPSHOT_ROW_LIMIT,
              userTurnLimit: THREAD_HISTORY_PAGE_POLICY.maxUserTurns,
            })
          : threadManagement.getThreadSnapshot(input.threadId)
      ).pipe(
        Effect.mapError(
          (cause) =>
            new OrchestrationV2GetThreadProjectionError({
              threadId: input.threadId,
              message: `Failed to load orchestration V2 thread ${input.threadId}`,
              cause,
            }),
        ),
      );
      const { snapshotSequence } = snapshot;
      const snapshotItem = useBoundedSnapshot
        ? buildBoundedThreadStreamSnapshot({
            ...snapshot,
            compactTurnItems: input.acceptCompactTurnItems === true,
            dedupeBodies,
          })
        : (() => {
            const projection = projectThreadProjectionForWire(snapshot.projection);
            return {
              kind: "snapshot" as const,
              snapshotSequence,
              projection: dedupeBodies ? dedupeSnapshotBodies(projection) : projection,
            };
          })();
      return withLiveDedupe(
        Stream.concat(
          Stream.concat(rpcInitialItems([snapshotItem]), completionMarker),
          eventStreamFrom(snapshotSequence),
        ),
      );
    });

    // The event sink subscribes to live events before reading the persisted
    // tail, so no event published during the replay window is lost; overlapping
    // events are deduped by sequence on the client.
    if (input.afterSequence !== undefined) {
      const highWater = yield* applicationEvents.latestAgentSequence(input.threadId).pipe(
        Effect.mapError(
          (cause) =>
            new OrchestrationV2GetThreadProjectionError({
              threadId: input.threadId,
              message: `Failed to prepare orchestration V2 thread ${input.threadId} replay`,
              cause,
            }),
        ),
      );
      if (input.afterSequence > highWater) {
        return yield* snapshotThenLive();
      }
      const stats = yield* applicationEvents
        .getAgentReplayStats({
          threadId: input.threadId,
          afterSequence: input.afterSequence,
          throughSequence: highWater,
          maxEvents: THREAD_RESUME_MAX_REPLAY_EVENTS,
        })
        .pipe(
          Effect.mapError(
            (cause) =>
              new OrchestrationV2GetThreadProjectionError({
                threadId: input.threadId,
                message: `Failed to measure orchestration V2 thread ${input.threadId} replay`,
                cause,
              }),
          ),
        );
      // Bound stored JSON before decoding, then check projected event
      // size separately. Neither byte count is a bound on process memory.
      if (
        stats.eventCount > THREAD_RESUME_MAX_REPLAY_EVENTS ||
        !isThreadReplayRawPayloadSafe(stats.rawPayloadBytes)
      ) {
        return yield* snapshotThenLive();
      }
      if (stats.hasCreateEvent) {
        const shell = yield* threadManagement.getThreadShell(input.threadId).pipe(
          Effect.mapError(
            (cause) =>
              new OrchestrationV2GetThreadProjectionError({
                threadId: input.threadId,
                message: `Failed to locate recreated orchestration V2 thread ${input.threadId}`,
                cause,
              }),
          ),
        );
        // A retained creation can belong to a thread already deleted.
        // Only replace its bounded replay when a snapshot can exist.
        if (shell !== null) return yield* snapshotThenLive();
      }
      const replay = yield* loadReplayThrough(input.afterSequence, highWater);
      const plan = decideThreadResume({
        afterSequence: input.afterSequence,
        highWater,
        replayEventCount: replay.length,
        replayEncodedBytes: threadReplayEncodedBytes(replay),
      });
      if (plan.mode === "snapshot") {
        return yield* snapshotThenLive();
      }
      return withLiveDedupe(
        Stream.concat(
          Stream.concat(rpcInitialItems(replay), completionMarker),
          eventStreamFrom(highWater),
        ),
      );
    }

    return yield* snapshotThenLive();
  },
);

export const subscribeOrchestrationV2Shell = Effect.fn("ws.orchestrationV2.subscribeShell")(
  function* (input: {
    readonly afterSequence?: number;
    readonly requestCompletionMarker?: boolean;
  }) {
    const sql = yield* SqlClient.SqlClient;
    const threadManagement = yield* ThreadManagementService.ThreadManagementService;
    const applicationEvents = yield* OrchestrationEventStore.OrchestrationEventStore;
    const projects = yield* ProjectStore.ProjectStoreV2;
    const projectService = yield* ProjectService.ProjectService;
    const projectEnrichment = yield* ProjectEnrichmentService.ProjectEnrichmentService;

    const enrichmentChanges = yield* projectEnrichment.subscribeChanges;
    const loadProjectMetadataSnapshot = Effect.fn("ws.orchestrationV2.loadProjectMetadataSnapshot")(
      function* (snapshotSequence: number) {
        const enriched = yield* enrichProjectShells(yield* projects.listShells());
        return {
          snapshot: {
            schemaVersion: ORCHESTRATION_V2_PROJECTION_SCHEMA_VERSION,
            snapshotSequence,
            projects: enriched.projects,
            threads: [],
            archivedThreads: [],
          } as OrchestrationV2ShellSnapshot,
          resolvedRepositoryIdentityRoots: enriched.resolvedRepositoryIdentityRoots,
        };
      },
    );
    const loadSnapshot = Effect.fn("ws.orchestrationV2.loadShellSnapshot")(function* () {
      const base = buildActiveShellSnapshot(
        yield* loadShellSnapshotParts({
          sql,
          readThreads: threadManagement.readShellSnapshot({ location: "active" }),
          listProjects: projects.listShells(),
          latestSequence: applicationEvents.latestApplicationSequence,
        }),
      );
      const enriched = yield* enrichProjectShells(base.projects);
      return {
        snapshot: { ...base, projects: enriched.projects } as OrchestrationV2ShellSnapshot,
        resolvedRepositoryIdentityRoots: enriched.resolvedRepositoryIdentityRoots,
      };
    });
    const projectItem = Effect.fn("ws.orchestrationV2.projectShellItem")(function* (
      stored: Extract<ShellApplicationEvent, { readonly aggregateKind: "project" }>,
    ) {
      if (stored.type === "project.deleted") {
        return {
          kind: "project.removed" as const,
          sequence: stored.sequence,
          projectId: stored.aggregateId,
        };
      }
      const project = yield* projectService.getShell(stored.aggregateId);
      return Option.match(project, {
        onNone: () => ({
          kind: "project.removed" as const,
          sequence: stored.sequence,
          projectId: stored.aggregateId,
        }),
        onSome: (value) => ({
          kind: "project.updated" as const,
          sequence: stored.sequence,
          project: value,
        }),
      });
    });

    const projectShellItems = Effect.fn("ws.orchestrationV2.projectShellItems")(function* (
      events: ReadonlyArray<ShellApplicationEvent>,
    ) {
      return yield* Effect.forEach(
        coalesceShellApplicationEvents(events),
        (stored) =>
          Effect.gen(function* () {
            if ("aggregateKind" in stored) {
              return yield* projectItem(stored);
            }
            const shell = yield* threadManagement.getThreadShell(stored.event.threadId);
            return shellStreamItemFromThreadShell({ stored, shell });
          }),
        { concurrency: 8 },
      );
    });

    const toShellStream = <E, R>(stream: Stream.Stream<ShellApplicationEvent, E, R>) =>
      stream.pipe(
        Stream.groupedWithin(512, Duration.millis(50)),
        Stream.mapEffect((events) => projectShellItems(Array.from(events))),
        Stream.flatMap(Stream.fromIterable),
        skipUnchangedThreadShells,
      );

    const liveFrom = (afterSequence: number) =>
      bufferShellLiveStream(
        toShellStream(
          applicationEvents.streamProjectedApplicationEvents({
            afterSequence,
            project: toShellApplicationEvent,
          }),
        ),
      );

    const enrichmentRefreshes = Stream.fromSubscription(enrichmentChanges).pipe(
      Stream.filter((change) => change.repositoryIdentityResolved),
      Stream.groupedWithin(64, Duration.millis(25)),
      Stream.mapEffect((changes) =>
        Effect.gen(function* () {
          const identities = new Map(
            Array.from(changes, (change) => [
              change.workspaceRoot,
              change.enrichment.repositoryIdentity,
            ]),
          );
          const snapshotSequence = yield* applicationEvents.latestApplicationSequence;
          const changedProjects = (yield* projects.listShells()).flatMap((project) =>
            identities.has(project.workspaceRoot)
              ? [{ ...project, repositoryIdentity: identities.get(project.workspaceRoot) ?? null }]
              : [],
          );
          return shellStreamItemFromEnrichmentRefresh({
            snapshot: {
              schemaVersion: ORCHESTRATION_V2_PROJECTION_SCHEMA_VERSION,
              snapshotSequence,
              projects: changedProjects,
              threads: [],
              archivedThreads: [],
            } as OrchestrationV2ShellSnapshot,
            changes: Array.from(changes),
          });
        }),
      ),
    );

    // Always attach the enrichment subscription before the first load so
    // completions that race HTTP snapshot fetch still push a refresh. We still
    // emit one compact metadata refresh up front: getAvailable may have been
    // cold on the HTTP path (null identity), and enrichment PubSub events
    // published before this subscribe attached are dropped.
    const completionMarker =
      input.requestCompletionMarker === true
        ? Stream.make({ kind: "synchronized" as const })
        : Stream.empty;
    const initialSnapshotItems = (loaded: {
      readonly snapshot: OrchestrationV2ShellSnapshot;
      readonly resolvedRepositoryIdentityRoots: ReadonlyArray<string>;
    }) =>
      rpcInitialItems(
        shellStreamItemsFromInitialSnapshot({
          snapshot: loaded.snapshot,
          resolvedRepositoryIdentityRoots: loaded.resolvedRepositoryIdentityRoots,
        }),
      );
    const initialEnrichmentItems = (loaded: {
      readonly snapshot: OrchestrationV2ShellSnapshot;
      readonly resolvedRepositoryIdentityRoots: ReadonlyArray<string>;
    }) =>
      rpcInitialItems(
        shellStreamItemsFromResumeSnapshot({
          snapshot: loaded.snapshot,
          resolvedRepositoryIdentityRoots: loaded.resolvedRepositoryIdentityRoots,
        }),
      );
    // Initial unmarked (+ optional same-load marked) always drains first.
    // Enrichment merges only with the post-prefix tail so a ready marked
    // refresh cannot interleave before the authoritative initial frame.
    const completionThenLive = (afterSequence: number) =>
      Stream.concat(completionMarker, liveFrom(afterSequence));

    const stream = yield* Effect.gen(function* () {
      if (input.afterSequence === undefined) {
        const loaded = yield* loadSnapshot();
        return composeShellStreamWithEnrichment({
          initial: initialSnapshotItems(loaded),
          tail: completionThenLive(loaded.snapshot.snapshotSequence),
          enrichment: enrichmentRefreshes,
        });
      }

      const highWater = yield* applicationEvents.latestApplicationSequence;
      if (!(yield* canReplayPersistedRange(input.afterSequence, highWater, SHELL_RESUME_MAX_GAP))) {
        const loaded = yield* loadSnapshot();
        return composeShellStreamWithEnrichment({
          initial: initialSnapshotItems(loaded),
          tail: completionThenLive(loaded.snapshot.snapshotSequence),
          enrichment: enrichmentRefreshes,
        });
      }

      const loaded = yield* loadProjectMetadataSnapshot(highWater);
      const replay = toShellStream(
        applicationEvents.readApplicationEvents({
          afterSequence: input.afterSequence,
          throughSequence: highWater,
          // A row a newer build wrote (e.g. after a downgrade) must not fail
          // every shell resubscribe. The live tail below resumes from
          // highWater, so a dropped row never hides later events.
          skipUnknownEventTypes: true,
        }),
      );
      return composeShellStreamWithEnrichment({
        initial: initialEnrichmentItems(loaded),
        tail: Stream.concat(Stream.concat(replay, completionMarker), liveFrom(highWater)),
        enrichment: enrichmentRefreshes,
      });
    }).pipe(
      Effect.mapError(
        (cause) =>
          new OrchestrationV2GetShellSnapshotError({
            message: "Failed to prepare the application shell stream",
            cause,
          }),
      ),
    );

    return stream.pipe(
      dedupeShellEnrichment,
      Stream.mapError(
        (cause) =>
          new OrchestrationV2GetShellSnapshotError({
            message: "Failed while streaming the application shell",
            cause,
          }),
      ),
    );
  },
);

export const layerWsRpc = (
  currentSession: EnvironmentAuth.AuthenticatedSession,
  clientOrigin: OrchestrationClientOrigin,
  clientAnalyticsProps: Readonly<Record<string, unknown>>,
  previewAutomationBroker: PreviewAutomationBroker.PreviewAutomationBroker["Service"],
  serverBrowser: ServerBrowser.ServerBrowser["Service"],
) =>
  Layer.effectContext(
    Effect.gen(function* () {
      const currentSessionId = currentSession.sessionId;
      const sql = yield* SqlClient.SqlClient;
      const threadManagement = yield* ThreadManagementService.ThreadManagementService;
      const intakeContext = yield* Effect.context<
        | ThreadManagementService.ThreadManagementService
        | ThreadLaunchService.ThreadLaunchService
        | FileSystem.FileSystem
        | ServerConfig.ServerConfig
        | ServerSettings.ServerSettingsService
      >();
      const applicationEvents = yield* OrchestrationEventStore.OrchestrationEventStore;
      const projectStore = yield* ProjectStore.ProjectStoreV2;
      const projectService = yield* ProjectService.ProjectService;
      const managedFolders = yield* ManagedProjectFolders.ManagedProjectFolders;
      const eventLoopMonitor = yield* EventLoopMonitor.EventLoopMonitor;
      const threadSearch = yield* ThreadSearch.ThreadSearch;

      const providerSessionsV2 = yield* ProviderSessionManager.ProviderSessionManagerV2;
      const mcpAppRequests = yield* McpAppRequests.McpAppRequests;
      const analytics = yield* AnalyticsService.AnalyticsService;
      const originProps = clientAnalyticsProps;
      const recordClientCommandAnalytics = (command: OrchestrationV2Command) => {
        switch (command.type) {
          case "message.dispatch":
            return analytics.record("client.turn.requested", originProps).pipe(Effect.ignore);
          default:
            return Effect.void;
        }
      };
      const threadLaunch = yield* ThreadLaunchService.ThreadLaunchService;
      const commandOutputHub = yield* CommandOutputHub.CommandOutputHub;
      const providerSessionManager = yield* ProviderSessionManager.ProviderSessionManagerV2;
      const scheduledTasks = yield* ScheduledTasks.ScheduledTaskService;
      const savedItems = yield* SavedItems.SavedItemService;
      const savedItemExecution = yield* SavedItemExecution.SavedItemExecution;
      const secretRequests = yield* SecretRequests.SecretRequests;
      const pullRequests = yield* PullRequestService.PullRequestService;
      const reviewGuides = yield* PullRequestReviewGuideService.PullRequestReviewGuideService;
      const pullRequestSync = yield* PullRequestSyncReactor.PullRequestSyncReactor;
      const localVmService = yield* LocalVmService.LocalVmService;
      const scribeStatus = yield* ScribeStatus.ScribeStatus;
      const scribeEngine = yield* ScribeEngine.ScribeEngine;
      const scribeStats = ScribeStats.makeScribeStats(scribeEngine);
      const voiceLogMemory = yield* VoiceLogMemory.VoiceLogMemory;
      const scribeSupervisor = yield* ScribeSupervisor.ScribeSupervisor;
      const voice = yield* VoiceDictation.VoiceDictation;
      const voiceKeys = yield* VoiceKeyStore.VoiceKeyStore;
      const automations = yield* AutomationService.AutomationService;
      const duties = yield* DutyService.DutyService;
      const freeSteps = yield* makeFreeStepsReader;
      const push = yield* PushService.PushService;
      const deviceService = yield* DeviceService.DeviceService;
      const deviceHostContext =
        yield* Effect.context<Effect.Services<ReturnType<typeof remoteSshDeviceHosts>>>();
      const orchestrationEngine = yield* Orchestrator.OrchestratorV2;
      const archiveRetro = yield* ArchiveRetro.make;
      const crypto = yield* Crypto.Crypto;
      const serverCommandId = (tag: string) =>
        crypto.randomUUIDv4().pipe(
          Effect.orDie,
          Effect.map((id) => CommandId.make(`server:${tag}:${id}`)),
        );
      const resolvePullRequestSyncKey = (reference: PullRequestRef) =>
        reference.host !== undefined && reference.repository.includes("/")
          ? Effect.succeed(pullRequestSyncKey(reference))
          : projectService.getShell(reference.projectId).pipe(
              Effect.map((project) =>
                pullRequestSyncKey(reference, Option.getOrUndefined(project)?.repositoryIdentity),
              ),
              Effect.orElseSucceed(() => null),
            );
      const usage = yield* UsageService.UsageService;
      const chatQuotaFileSystem = yield* FileSystem.FileSystem;
      const chatQuotaPath = yield* Path.Path;
      const modelBenchmarks = yield* ModelBenchmarks.ModelBenchmarks;
      const calendar = yield* Calendar.Calendar;
      const mail = yield* Mail.Mail;
      const apiKeyHttpClient = yield* HttpClient.HttpClient;
      const usageLimitSources = yield* UsageLimitSources.UsageLimitSources;
      const worktreeSetupTracker = yield* WorktreeSetupTracker.WorktreeSetupTracker;
      const projectCloneTracker = yield* ProjectCloneTracker.ProjectCloneTracker;
      const repositoryIdentityResolver =
        yield* RepositoryIdentityResolver.RepositoryIdentityResolver;
      const projectEnrichment = yield* ProjectEnrichmentService.ProjectEnrichmentService;
      const agentSessionScanner = yield* AgentSessionScanner.AgentSessionScanner;
      const agentSessionImporter = yield* AgentSessionImporter.AgentSessionImporter;
      const checkpointDiffQuery = yield* CheckpointDiffQuery.CheckpointDiffQuery;
      const keybindings = yield* Keybindings.Keybindings;
      const environmentTheme = yield* EnvironmentTheme.EnvironmentThemeService;
      const externalLauncher = yield* ExternalLauncher.ExternalLauncher;
      const remoteOpenTargets = yield* RemoteOpenTargets.RemoteOpenTargets;
      const directEndpoints = yield* DirectEndpoints.DirectEndpoints;
      const gitWorkflow = yield* GitWorkflowService.GitWorkflowService;
      const review = yield* ReviewService.ReviewService;
      const vcsProvisioning = yield* VcsProvisioningService.VcsProvisioningService;
      const vcsStatusBroadcaster = yield* VcsStatusBroadcaster.VcsStatusBroadcaster;
      const terminalManager = yield* TerminalManager.TerminalManager;
      const previewManager = yield* PreviewManager.PreviewManager;
      const portDiscovery = yield* PortScanner.PortDiscovery;
      const providerRegistry = yield* ProviderRegistry.ProviderRegistry;
      const hostEnvironment = yield* HostProcess.Environment;
      const corePath = yield* Path.Path;
      // The unpacked core skills the desktop ships. Null in dev builds and tests.
      const coreSkillsDir = Effect.sync(() => {
        const pluginDir = hostEnvironment.LEONIDAS_CORE_SKILLS_PLUGIN_DIR?.trim();
        return pluginDir ? corePath.join(pluginDir, "skills") : null;
      });
      const modelManifest = yield* ModelManifest.ModelManifest;
      const providerLatestVersions = yield* ProviderLatestVersions.ProviderLatestVersions;
      const providerInstances = yield* ProviderInstanceRegistry.ProviderInstanceRegistry;
      const acpRegistryCatalog = yield* AcpRegistrySupport.AcpRegistryCatalog;
      const acpRegistryRuntimeCoordinator =
        yield* AcpRegistryRuntimeCoordinator.AcpRegistryRuntimeCoordinator;
      const providerMaintenanceRunner = yield* ProviderMaintenanceRunner.ProviderMaintenanceRunner;
      const providerAuth = yield* ProviderAuthService.ProviderAuthService;
      const providerInstallation = yield* makeProviderInstallation();
      const serverSelfUpdate = yield* ServerSelfUpdate.ServerSelfUpdate;
      const config = yield* ServerConfig.ServerConfig;
      const lifecycleEvents = yield* ServerLifecycleEvents.ServerLifecycleEvents;
      const storageCleanup = yield* StorageCleanup.StorageCleanup;
      const databaseStorage = yield* DatabaseStorage.DatabaseStorage;
      const serverSettings = yield* ServerSettings.ServerSettingsService;
      const startup = yield* ServerRuntimeStartup.ServerRuntimeStartup;
      const workspaceEntries = yield* WorkspaceEntries.WorkspaceEntries;
      const workspaceFileSystem = yield* WorkspaceFileSystem.WorkspaceFileSystem;
      const taskBoard = yield* TaskBoardService.TaskBoardService;
      const areaSync = yield* AreaSyncService.AreaSyncService;
      const spawnApprovals = yield* SpawnApprovals;
      const blockCopies = yield* ThreadBlockCopyRepository;
      yield* spawnApprovals.keepStatsIn(`${config.stateDir}/subagent-stats.json`);
      const hardwareWatch = yield* HardwareWatch.HardwareWatch;
      const systemCare = yield* SystemCare.SystemCare;
      // Studio writes see only the request's workspace: its root and the projects inside it.
      const studioWriteScope = (workspaceId: string | undefined) =>
        Effect.gen(function* () {
          const allProjects = yield* allTaskBoardProjects.pipe(Effect.orElseSucceed(() => []));
          const aiosRoot = yield* taskBoard.aiosRoot(allProjects, workspaceId);
          if (workspaceId !== undefined && aiosRoot === null) {
            return yield* new SubagentEditError({ message: "That workspace is not available." });
          }
          const projects =
            workspaceId === undefined
              ? allProjects
              : allProjects.filter(
                  (project) => aiosRoot !== null && isPathInRoot(aiosRoot, project.workspaceRoot),
                );
          const appFreeModels = yield* serverSettings.getSettings.pipe(
            Effect.map((settings) => settings.subagentFreeTierModels),
            Effect.orElseSucceed(() => DEFAULT_SUBAGENT_FREE_TIER_MODELS),
          );
          return { aiosRoot, projects, appFreeModels };
        });

      // Resolves a project and provider instance to one instruction file. A client sends a kind only.
      const withInstructionFile = Effect.fn("ws.withInstructionFile")(function* <A>(
        input: InstructionFileReadInput,
        use: (scope: InstructionFileScope, target: InstructionFileTarget) => Promise<A>,
      ) {
        const project = yield* projectService
          .getById(input.projectId)
          .pipe(
            Effect.mapError(
              (cause) => new InstructionFileError({ message: "Project not found.", cause }),
            ),
          );
        if (Option.isNone(project)) {
          return yield* new InstructionFileError({ message: "Project not found." });
        }
        const instance = (yield* providerInstances.listInstances.pipe(
          Effect.orElseSucceed(() => []),
        )).find((candidate) => String(candidate.instanceId) === input.providerInstanceId);
        if (!instance) {
          return yield* new InstructionFileError({ message: "Provider not found." });
        }
        const key = instance.continuationIdentity.continuationKey;
        const scope: InstructionFileScope = {
          driver: String(instance.driverKind),
          workspaceRoot: project.value.workspaceRoot,
          providerHome: /^(claude|codex):home:/.test(key)
            ? key.slice(key.indexOf(":home:") + 6)
            : "",
        };
        const target = resolveInstructionFile(scope, input.kind);
        if (!target) {
          return yield* new InstructionFileError({
            message: "This provider has no file of that kind.",
          });
        }
        return yield* Effect.tryPromise({
          try: () => use(scope, target),
          catch: (cause) =>
            new InstructionFileError({ message: "Could not use the instruction file.", cause }),
        });
      });

      const withTaskBoardProject = <A, E, R>(
        projectId: ProjectId,
        use: (project: Project) => Effect.Effect<A, E, R>,
      ) =>
        Effect.gen(function* () {
          const project = yield* projectService
            .getById(projectId)
            .pipe(
              Effect.mapError(
                (cause) => new TaskBoardReadError({ reason: "project_not_found", cause }),
              ),
            );
          if (Option.isNone(project)) {
            return yield* new TaskBoardReadError({ reason: "project_not_found", cause: projectId });
          }
          return yield* use(project.value);
        });
      const allTaskBoardProjects = projectService.snapshot.pipe(
        Effect.map((snapshot) => snapshot.projects),
        Effect.mapError((cause) => new TaskBoardReadError({ reason: "project_not_found", cause })),
      );
      /** The workspace that holds `deals/`, found the same way as Marketing. */
      const contentRoot = (workspaceId: string | undefined) =>
        allTaskBoardProjects.pipe(
          Effect.orElseSucceed(() => []),
          Effect.flatMap((projects) => taskBoard.aiosRoot(projects, workspaceId)),
        );
      const devPreview = yield* DevPreviewService.DevPreviewService;
      const withDevPreviewProject = <A, E, R>(
        projectId: ProjectId,
        use: (project: Project) => Effect.Effect<A, E, R>,
      ) =>
        Effect.gen(function* () {
          const project = yield* projectService
            .getById(projectId)
            .pipe(
              Effect.mapError(
                (cause) => new DevPreviewError({ reason: "project_not_found", cause }),
              ),
            );
          if (Option.isNone(project)) {
            return yield* new DevPreviewError({ reason: "project_not_found", cause: projectId });
          }
          return yield* use(project.value);
        });
      const images = yield* ImageService.ImageService;
      const imageTextGeneration = yield* TextGeneration.TextGeneration;
      const localModels = yield* LocalModelsService.LocalModelsService;
      const restartPause = yield* RestartPauseService.RestartPauseService;
      const attachmentArchive = yield* AttachmentArchive.AttachmentArchive;
      const subagentRuns = yield* SubagentRuns.SubagentRuns;
      // The creator draft reads the AIOS model map, so a model it marks free needs no confirm.
      const subagentDraft = yield* SubagentDraftLive.make({
        cwd: config.cwd,
        aiosTiers: studioWriteScope(undefined).pipe(
          Effect.map(({ aiosRoot }) =>
            aiosRoot === null ? null : readAiosModelTiersNear(`${aiosRoot}/.agents/subagents/x.md`),
          ),
          Effect.orElseSucceed(() => null),
        ),
      });
      const withImagesProject = <A, E, R>(
        projectId: ProjectId,
        use: (project: Project) => Effect.Effect<A, E, R>,
      ) =>
        Effect.gen(function* () {
          const project = yield* projectService
            .getById(projectId)
            .pipe(
              Effect.mapError(
                (cause) => new ImagesError({ reason: "project_not_found", detail: String(cause) }),
              ),
            );
          if (Option.isNone(project)) {
            return yield* new ImagesError({ reason: "project_not_found", detail: projectId });
          }
          return yield* use(project.value);
        });
      const sweepDeps = {
        threadManagement,
        textGeneration: yield* TextGeneration.TextGeneration,
        serverSettings,
      };
      const threadSweep = makeThreadSweep(sweepDeps);
      const threadHandoff = makeThreadHandoff(sweepDeps);
      const promptPrediction = yield* PromptPrediction.PromptPrediction;
      const promptSuggestion = PromptSuggestion.make(
        yield* TextGeneration.TextGeneration,
        serverSettings,
      );
      const skillTextGeneration = yield* TextGeneration.TextGeneration;
      const skillPick = SkillPick.make(skillTextGeneration, serverSettings, {
        groqKey: voiceKeys.get,
      });
      const serverEnvironment = yield* ServerEnvironment.ServerEnvironment;
      const backgroundPolicy = yield* BackgroundPolicy.BackgroundPolicy;
      const tradingImports = makeTradingImportWatch();
      yield* Effect.addFinalizer(() => Effect.sync(tradingImports.close));
      const crewFs = yield* FileSystem.FileSystem;
      const crewPath = yield* Path.Path;
      const crewScope = yield* Effect.scope;
      // Crew sync runs its Git commands through the Git workflow service. Never a password prompt.
      const crewSync = makeCrewRunner({
        scope: crewScope,
        provide: (effect) =>
          effect.pipe(
            Effect.provideService(FileSystem.FileSystem, crewFs),
            Effect.provideService(Path.Path, crewPath),
          ),
        run: (cwd, args) =>
          gitWorkflow
            .runGit({
              operation: "TradingCrewSync",
              cwd,
              args,
              allowNonZeroExit: true,
              timeoutMs: 60_000,
              env: { GIT_TERMINAL_PROMPT: "0", GCM_INTERACTIVE: "never" },
            })
            .pipe(
              Effect.map((result) => ({
                exitCode: Number(result.exitCode),
                stdout: result.stdout,
                stderr: result.stderr,
              })),
              // A Git error reads as a failed command, so the sync reports it and carries on.
              Effect.catch((cause) =>
                Effect.succeed({ exitCode: 1, stdout: "", stderr: String(cause) }),
              ),
            ),
      });
      const rpcClientIds = yield* Ref.make(new Set<RpcClientId>());
      yield* Effect.addFinalizer(() =>
        Ref.get(rpcClientIds).pipe(
          Effect.flatMap((clientIds) =>
            Effect.forEach(
              clientIds,
              (clientId) => backgroundPolicy.removeRpcClient(currentSessionId, clientId),
              {
                discard: true,
              },
            ),
          ),
          Effect.ignore,
        ),
      );
      const serverAuth = yield* EnvironmentAuth.EnvironmentAuth;
      const sourceControlDiscovery = yield* SourceControlDiscovery.SourceControlDiscovery;
      const otlpEndpointCheck = yield* OtlpEndpointCheck.OtlpEndpointCheck;
      const sourceControlRepositories =
        yield* SourceControlRepositoryService.SourceControlRepositoryService;
      const withPullRequestViewer = pullRequests.withRoutingCredential;
      const bootstrapCredentials = yield* PairingGrantStore.PairingGrantStore;
      const sessions = yield* SessionStore.SessionStore;
      const processDiagnostics = yield* ProcessDiagnostics.ProcessDiagnostics;
      const hostResources = yield* HostResources.HostResources;
      const processResourceMonitor = yield* ProcessResourceMonitor.ProcessResourceMonitor;
      const resourceTelemetry = yield* ResourceTelemetry.ResourceTelemetry;
      const relayClient = yield* RelayClient.RelayClient;
      // A webhook URL starts agent runs, so only sessions that may operate
      // see it; read-only sessions still see the task itself.
      const withVisibleWebhookUrls = (result: ScheduledTaskListResult): ScheduledTaskListResult =>
        currentSession.scopes.includes(AuthOrchestrationOperateScope)
          ? result
          : {
              tasks: result.tasks.map(({ webhook: _webhook, ...task }) => task),
            };
      const authorizeEffect = <A, E, R>(
        requiredScope: AuthEnvironmentScope,
        effect: Effect.Effect<A, E, R>,
      ): Effect.Effect<A, E | EnvironmentAuthorizationError, R> =>
        currentSession.scopes.includes(requiredScope)
          ? effect
          : Effect.fail(rpcAuthorizationError(requiredScope));

      const acpRegistryProject = Effect.fn("ws.acpRegistry.project")(function* (
        projectId: ProjectId,
      ) {
        const project = yield* projectService.getById(projectId).pipe(
          Effect.mapError(
            (cause) =>
              new AcpRegistryOperationError({
                reason: "project_not_found",
                message: `Project ${projectId} is unavailable.`,
                cause,
              }),
          ),
        );
        return yield* Option.match(project, {
          onNone: () =>
            Effect.fail(
              new AcpRegistryOperationError({
                reason: "project_not_found",
                message: `Project ${projectId} was not found.`,
              }),
            ),
          onSome: Effect.succeed,
        });
      });

      const acpSessionManager = Effect.fn("ws.acpRegistry.sessionManager")(function* (
        instanceId: ProviderInstanceId,
      ) {
        const instance = yield* providerInstances.getInstance(instanceId);
        if (instance === undefined) {
          return yield* new AcpRegistryOperationError({
            reason: "instance_not_found",
            message: `Provider instance ${instanceId} was not found.`,
          });
        }
        if (instance.acpSessionManagement === undefined) {
          return yield* new AcpRegistryOperationError({
            reason: "session_list_unsupported",
            message: `Provider instance ${instanceId} does not expose ACP session management.`,
          });
        }
        return { instance, manager: instance.acpSessionManagement };
      });

      const importedAcpThreadId = (input: {
        readonly driver: ProviderDriverKind;
        readonly instanceId: ProviderInstanceId;
        readonly sessionId: string;
      }) =>
        IdAllocator.deriveThreadFromProviderThread({
          driver: input.driver,
          providerInstanceId: input.instanceId,
          nativeThreadId: input.sessionId,
        });

      const listAcpRegistrySessions = Effect.fn("ws.acpRegistry.listSessions")(function* (
        input: AcpRegistryListSessionsInput,
      ) {
        const project = yield* acpRegistryProject(input.projectId);
        const { instance, manager } = yield* acpSessionManager(input.instanceId);
        const listed = yield* manager.listSessions({
          cwd: project.workspaceRoot,
          ...(input.cursor === undefined ? {} : { cursor: input.cursor }),
        });
        const sessions = yield* Effect.forEach(
          listed.sessions,
          (session) => {
            const threadId = importedAcpThreadId({
              driver: instance.driverKind,
              instanceId: input.instanceId,
              sessionId: session.sessionId,
            });
            return threadManagement.getThreadShell(threadId).pipe(
              Effect.map((thread) => ({
                ...session,
                importedThreadId: thread === null ? null : threadId,
              })),
              Effect.mapError(
                (cause) =>
                  new AcpRegistryOperationError({
                    reason: "session_import_failed",
                    message: "Could not inspect existing imported ACP sessions.",
                    cause,
                  }),
              ),
            );
          },
          { concurrency: 16 },
        );
        return { ...listed, sessions };
      });

      const importAcpRegistrySession = Effect.fn("ws.acpRegistry.importSession")(function* (
        input: AcpRegistryImportSessionInput,
      ) {
        return yield* acpRegistryRuntimeCoordinator.withSessionMutation(
          Effect.gen(function* () {
            yield* acpRegistryProject(input.projectId);
            const { instance } = yield* acpSessionManager(input.instanceId);
            const providerSnapshot = yield* instance.snapshot.getSnapshot;
            if (
              providerSnapshot.nativeSessions?.canLoad !== true &&
              providerSnapshot.nativeSessions?.canResume !== true
            ) {
              return yield* new AcpRegistryOperationError({
                reason: "session_resume_unsupported",
                message: "The ACP agent cannot load or resume native sessions.",
              });
            }
            const threadId = importedAcpThreadId({
              driver: instance.driverKind,
              instanceId: input.instanceId,
              sessionId: input.sessionId,
            });
            const existing = yield* threadManagement.getThreadShell(threadId).pipe(
              Effect.mapError(
                (cause) =>
                  new AcpRegistryOperationError({
                    reason: "session_import_failed",
                    message: "Could not inspect the imported ACP session mapping.",
                    cause,
                  }),
              ),
            );
            if (existing !== null) return { threadId, imported: false } as const;

            const provider = (yield* providerRegistry.getProviders).find(
              (candidate) => candidate.instanceId === input.instanceId,
            );
            const model =
              provider?.models.find((candidate) => candidate.isDefault)?.slug ??
              provider?.models[0]?.slug ??
              "default";
            const commandId = CommandId.make(yield* crypto.randomUUIDv4().pipe(Effect.orDie));
            const launched = yield* Effect.result(
              startup.enqueueCommand(
                threadLaunch.launch({
                  commandId,
                  threadId,
                  projectId: input.projectId,
                  title: input.title ?? "Imported ACP session",
                  modelSelection: { instanceId: input.instanceId, model },
                  runtimeMode: "approval-required",
                  interactionMode: "default",
                  workspaceStrategy: { type: "root" },
                  importedNativeThread: {
                    ref: {
                      driver: instance.driverKind,
                      nativeId: input.sessionId,
                      strength: "strong",
                    },
                    metadata: {
                      itemIdentityVersion: 2,
                      ...(input.title === undefined ? {} : { title: input.title }),
                      ...(input.updatedAt === undefined ? {} : { updatedAt: input.updatedAt }),
                    },
                  },
                  createdBy: "user",
                  creationSource: "web",
                }),
              ),
            );
            if (Result.isFailure(launched)) {
              const racedImport = yield* threadManagement.getThreadShell(threadId).pipe(
                Effect.mapError(
                  (cause) =>
                    new AcpRegistryOperationError({
                      reason: "session_import_failed",
                      message: "Could not inspect the imported ACP session after launch failed.",
                      cause,
                    }),
                ),
              );
              if (racedImport !== null) return { threadId, imported: false } as const;
              return yield* new AcpRegistryOperationError({
                reason: "session_import_failed",
                message: "Could not create a chat for the ACP session. Try again.",
                cause: launched.failure,
              });
            }
            return { threadId, imported: true } as const;
          }),
        );
      });

      const deleteAcpRegistrySession = Effect.fn("ws.acpRegistry.deleteSession")(function* (
        input: AcpRegistryDeleteSessionInput,
      ) {
        return yield* acpRegistryRuntimeCoordinator.withSessionMutation(
          Effect.gen(function* () {
            const project = yield* acpRegistryProject(input.projectId);
            const { instance, manager } = yield* acpSessionManager(input.instanceId);
            const snapshot = yield* instance.snapshot.getSnapshot;
            if (snapshot.nativeSessions?.canDelete !== true) {
              return yield* new AcpRegistryOperationError({
                reason: "session_delete_unsupported",
                message: "The ACP agent does not advertise session deletion.",
              });
            }
            const threadId = importedAcpThreadId({
              driver: instance.driverKind,
              instanceId: input.instanceId,
              sessionId: input.sessionId,
            });
            const importedThread = yield* threadManagement.getThreadShell(threadId).pipe(
              Effect.mapError(
                (cause) =>
                  new AcpRegistryOperationError({
                    reason: "session_delete_failed",
                    message: "Could not inspect the imported ACP session mapping.",
                    cause,
                  }),
              ),
            );
            if (importedThread !== null) {
              return yield* new AcpRegistryOperationError({
                reason: "session_delete_failed",
                message:
                  "Delete the imported Leonidas thread before deleting its native ACP session.",
              });
            }
            yield* manager.deleteSession({
              cwd: project.workspaceRoot,
              sessionId: input.sessionId,
            });
            return { deleted: true } as const;
          }),
        );
      });

      const listAcpRegistryProviders = Effect.fn("ws.acpRegistry.listProviders")(function* (
        input: AcpRegistryListProvidersInput,
      ) {
        const project = yield* acpRegistryProject(input.projectId);
        const { instance, manager } = yield* acpSessionManager(input.instanceId);
        const snapshot = yield* instance.snapshot.getSnapshot;
        if (snapshot.configurableProviders !== true) {
          return yield* new AcpRegistryOperationError({
            reason: "providers_unsupported",
            message: "The ACP agent does not advertise provider configuration.",
          });
        }
        return yield* manager.listProviders(project.workspaceRoot);
      });

      const setAcpRegistryProvider = Effect.fn("ws.acpRegistry.setProvider")(function* (
        input: AcpRegistrySetProviderInput,
      ) {
        const project = yield* acpRegistryProject(input.projectId);
        const { manager } = yield* acpSessionManager(input.instanceId);
        if (input.headers !== undefined && Object.keys(input.headers).length > 32) {
          return yield* new AcpRegistryOperationError({
            reason: "provider_configuration_failed",
            message: "ACP provider configuration accepts at most 32 headers.",
          });
        }
        const listed = yield* manager.listProviders(project.workspaceRoot);
        const provider = listed.providers.find(
          (candidate) => candidate.providerId === input.providerId,
        );
        if (provider === undefined || !provider.supported.includes(input.apiType)) {
          return yield* new AcpRegistryOperationError({
            reason: "provider_configuration_failed",
            message: `Provider ${input.providerId} does not support ${input.apiType}.`,
          });
        }
        yield* providerSessionManager.closeInstance(input.instanceId).pipe(
          Effect.mapError(
            (cause) =>
              new AcpRegistryOperationError({
                reason: "provider_configuration_failed",
                message: "Could not stop live sessions before updating the ACP provider.",
                cause,
              }),
          ),
        );
        yield* manager.setProvider({
          cwd: project.workspaceRoot,
          providerId: input.providerId,
          apiType: input.apiType,
          baseUrl: input.baseUrl,
          ...(input.headers === undefined ? {} : { headers: input.headers }),
        });
        yield* providerRegistry.refreshInstance(input.instanceId);
        return { configured: true } as const;
      });

      const disableAcpRegistryProvider = Effect.fn("ws.acpRegistry.disableProvider")(function* (
        input: AcpRegistryDisableProviderInput,
      ) {
        const project = yield* acpRegistryProject(input.projectId);
        const { manager } = yield* acpSessionManager(input.instanceId);
        const listed = yield* manager.listProviders(project.workspaceRoot);
        const provider = listed.providers.find(
          (candidate) => candidate.providerId === input.providerId,
        );
        if (provider === undefined || provider.required) {
          return yield* new AcpRegistryOperationError({
            reason: "provider_configuration_failed",
            message:
              provider === undefined
                ? `Provider ${input.providerId} was not advertised by the ACP agent.`
                : `Provider ${input.providerId} is required and cannot be disabled.`,
          });
        }
        yield* providerSessionManager.closeInstance(input.instanceId).pipe(
          Effect.mapError(
            (cause) =>
              new AcpRegistryOperationError({
                reason: "provider_configuration_failed",
                message: "Could not stop live sessions before disabling the ACP provider.",
                cause,
              }),
          ),
        );
        yield* manager.disableProvider({
          cwd: project.workspaceRoot,
          providerId: input.providerId,
        });
        yield* providerRegistry.refreshInstance(input.instanceId);
        return { disabled: true } as const;
      });
      const loadAuthAccessSnapshot = () =>
        Effect.all({
          pairingLinks: serverAuth.listPairingLinks(),
          clientSessions: serverAuth.listClientSessions(currentSessionId),
        }).pipe(
          Effect.mapError(
            (error) =>
              new AuthAccessStreamError({
                message: error.message,
              }),
          ),
        );

      const loadServerConfig = Effect.fn("ws.loadServerConfig")(function* (options: {
        readonly usageLimitsCommand: boolean;
      }) {
        const {
          keybindingsConfig,
          currentProviders,
          usageSources,
          rawSettings,
          environment,
          auth,
          scratchWorkspaceRoot,
          lastEventLoopStall,
          availableEditors,
          remoteOpenTargetList,
          directEndpointList,
        } = yield* Effect.all(
          {
            keybindingsConfig: keybindings.loadConfigState,
            currentProviders: providerRegistry.getProviders,
            usageSources: options.usageLimitsCommand
              ? usageLimitSources.current
              : Effect.succeed([] as const),
            rawSettings: serverSettings.getSettings,
            environment: serverEnvironment.getDescriptor,
            auth: serverAuth.getDescriptor(),
            scratchWorkspaceRoot: managedFolders.scratchRoot,
            lastEventLoopStall: eventLoopMonitor.latestNoticeableStall,
            availableEditors: resolveAvailableEditorsForConfig(
              externalLauncher.resolveAvailableEditors(),
            ),
            remoteOpenTargetList: resolveAvailableEditorsForConfig(
              remoteOpenTargets.resolveTargets(),
            ),
            directEndpointList: resolveAvailableEditorsForConfig(directEndpoints.resolve()),
          },
          { concurrency: "unbounded" },
        );
        const providers = options.usageLimitsCommand
          ? withUsageLimitsCommands(currentProviders, usageSources)
          : currentProviders;
        const settings = ServerSettings.redactServerSettingsForClient(rawSettings);
        const editorConfig = yield* resolveEditorConfig(
          availableEditors,
          resolveFileManagerRevealKindForConfig(externalLauncher.resolveFileManagerRevealKind()),
        );

        return {
          environment,
          auth,
          cwd: config.cwd,
          keybindingsConfigPath: config.keybindingsConfigPath,
          keybindings: keybindingsConfig.keybindings,
          issues: keybindingsConfig.issues,
          providers,
          ...editorConfig,
          remoteOpenTargets: remoteOpenTargetList,
          directEndpoints: directEndpointList,
          observability: {
            logsDirectoryPath: config.logsDir,
            localTracingEnabled: true,
            ...(config.otlpTracesUrl !== undefined ? { otlpTracesUrl: config.otlpTracesUrl } : {}),
            otlpTracesEnabled: config.otlpTracesUrl !== undefined,
            ...(config.otlpMetricsUrl !== undefined
              ? { otlpMetricsUrl: config.otlpMetricsUrl }
              : {}),
            otlpMetricsEnabled: config.otlpMetricsUrl !== undefined,
            ...(config.otlpLogsUrl !== undefined ? { otlpLogsUrl: config.otlpLogsUrl } : {}),
            otlpLogsEnabled: config.otlpLogsUrl !== undefined,
          },
          settings,
          shellResumeCompletionMarker: true,
          threadResumeCompletionMarker: true,
          threadSnapshotPagination: true,
          threadFind: true,
          threadFindProgressive: true,
          ...Option.match(scratchWorkspaceRoot, {
            onNone: () => ({}),
            onSome: (root) => ({ scratchWorkspaceRoot: root }),
          }),
          newProjectsRoot: managedFolders.namedProjectsRoot,
          ...(lastEventLoopStall === undefined ? {} : { lastEventLoopStall }),
        };
      });

      const refreshGitStatus = (cwd: string) =>
        vcsStatusBroadcaster
          .refreshStatus(cwd)
          .pipe(Effect.ignoreCause({ log: true }), Effect.forkDetach, Effect.asVoid);

      const getOrchestrationV2ArchivedShellSnapshot = Effect.gen(function* () {
        const { threads, projects, snapshotSequence } = yield* loadShellSnapshotParts({
          sql,
          readThreads: threadManagement.readShellSnapshot({ location: "archive" }),
          listProjects: projectStore.listShells(),
          latestSequence: applicationEvents.latestApplicationSequence,
        });
        return {
          schemaVersion: threads.schemaVersion,
          snapshotSequence,
          projects,
          threads: threads.archivedThreads,
        } as const;
      }).pipe(
        Effect.flatMap((snapshot) =>
          enrichProjectShells(snapshot.projects).pipe(
            Effect.map(({ projects }) => ({ ...snapshot, projects })),
          ),
        ),
        Effect.mapError(
          (cause) =>
            new OrchestrationV2GetShellSnapshotError({
              message: "Failed to load archived thread snapshot",
              cause,
            }),
        ),
      );

      const subscribeOrchestrationV2ArchivedShell = Effect.fn(
        "ws.orchestrationV2.subscribeArchivedShell",
      )(function* () {
        const snapshot = yield* getOrchestrationV2ArchivedShellSnapshot;
        const live = threadManagement
          .streamStoredEventsFrom({ afterSequence: snapshot.snapshotSequence })
          .pipe(
            Stream.groupedWithin(512, Duration.millis(50)),
            Stream.mapEffect((events) =>
              Effect.forEach(
                coalesceStoredThreadEvents(Array.from(events)),
                (stored) =>
                  threadManagement
                    .getThreadShell(stored.event.threadId)
                    .pipe(
                      Effect.map((shell) =>
                        archivedShellStreamItemFromThreadShell({ stored, shell }),
                      ),
                    ),
                { concurrency: 8 },
              ),
            ),
            Stream.flatMap(Stream.fromIterable),
            Stream.filterMap((item) => (item === null ? Result.failVoid : Result.succeed(item))),
            (stream) => bufferLiveStream(stream),
            Stream.mapError(
              (cause) =>
                new OrchestrationV2GetShellSnapshotError({
                  message: "Failed while streaming archived threads",
                  cause,
                }),
            ),
          );
        return Stream.concat(rpcInitialItems([{ kind: "snapshot" as const, snapshot }]), live);
      });

      const mutateProject = Effect.fn("ws.projects.mutate")(function* (mutation: ProjectMutation) {
        const result = yield* projectMutationOperation(projectService, mutation);
        if (mutation.type === "project.delete")
          yield* projectCloneTracker.discard(mutation.projectId);
        return result;
      });

      const handlers: WsRpcHandlers = {
        [ORCHESTRATION_V2_WS_METHODS.dispatchCommand]: (command) =>
          Effect.annotateCurrentSpan({
            "orchestration_v2.command_id": command.commandId,
            "orchestration_v2.command_type": command.type,
            "orchestration_v2.thread_id":
              command.type === "thread.fork" || command.type === "thread.merge_back"
                ? command.targetThreadId
                : command.type === "delegated_task.request" ||
                    command.type === "delegated_task.wake-policy" ||
                    command.type === "delegated_task.completion-delivery.acknowledge" ||
                    command.type === "delegated_task.completion-delivery.dispose" ||
                    command.type === "thread.created.record"
                  ? command.parentThreadId
                  : command.threadId,
            ...(command.type === "thread.fork" || command.type === "thread.merge_back"
              ? { "orchestration_v2.source_thread_id": command.sourceThreadId }
              : {}),
          }).pipe(
            Effect.andThen(
              startup
                .enqueueCommand(
                  (() => {
                    const dispatched = (
                      command.type === "prepared-run.retry"
                        ? threadLaunch.retryPreparation(command)
                        : ThreadMessageIntake.dispatchCommand(
                            ThreadManagementService.withCreationProvenance(command, {
                              createdBy: "user",
                              creationSource:
                                "creationSource" in command ? command.creationSource : "web",
                            }),
                          )
                    ).pipe(
                      Effect.provide(intakeContext),
                      Effect.map((result): ArchiveRetro.RetroOutcome => ({
                        sequence: result.sequence,
                      })),
                    );
                    // An archive or settle asks about a retro first when the setting and the chat allow it.
                    return command.type === "thread.archive" || command.type === "thread.settle"
                      ? archiveRetro
                          .handle(command.threadId, command.type, command.retro)
                          .pipe(
                            Effect.flatMap((retro): typeof dispatched =>
                              retro === null ? dispatched : Effect.succeed(retro),
                            ),
                          )
                      : dispatched;
                  })(),
                )
                .pipe(
                  Effect.tap(() => recordClientCommandAnalytics(command)),
                  Effect.map((result) => ({
                    sequence: result.sequence,
                    ...(result.retroFirst ? { retroFirst: true } : {}),
                    ...(result.retroOffer ? { retroOffer: true } : {}),
                  })),
                  Effect.mapError((cause) => {
                    const detail = userFacingDispatchErrorMessage(cause);
                    return new OrchestrationV2DispatchCommandError({
                      commandId: command.commandId,
                      commandType: command.type,
                      message: detail ?? "Failed to dispatch orchestration V2 command",
                      ...(detail === undefined ? {} : { detail }),
                      cause,
                    });
                  }),
                ),
            ),
          ),
        [ORCHESTRATION_V2_WS_METHODS.stopWorkflow]: (input) => threadManagement.stopWorkflow(input),
        [ORCHESTRATION_V2_WS_METHODS.stopBackgroundCommand]: (input) =>
          threadManagement.stopBackgroundCommand(input),
        [ORCHESTRATION_V2_WS_METHODS.backgroundCommand]: (input) =>
          threadManagement.backgroundCommand(input),
        [ORCHESTRATION_V2_WS_METHODS.readBackgroundCommandOutput]: (input) =>
          threadManagement.readBackgroundCommandOutput(input),
        [ORCHESTRATION_V2_WS_METHODS.getWorkflowScript]: (input) =>
          readWorkflowScript({ scriptPath: input.scriptPath }),
        [ORCHESTRATION_V2_WS_METHODS.getTurnItem]: (input) =>
          threadManagement.getTurnItem(input).pipe(
            Effect.mapError(
              (cause) =>
                new OrchestrationV2GetThreadProjectionError({
                  threadId: input.threadId,
                  message: "Failed to load turn item",
                  cause,
                }),
            ),
          ),
        [ORCHESTRATION_V2_WS_METHODS.getTurnDiff]: (input) =>
          checkpointDiffQuery.getTurnDiff(input).pipe(
            Effect.mapError(
              (cause) =>
                new OrchestrationGetTurnDiffError({
                  message: "Failed to load turn diff",
                  cause,
                }),
            ),
          ),
        [ORCHESTRATION_V2_WS_METHODS.getFullThreadDiff]: (input) =>
          checkpointDiffQuery.getFullThreadDiff(input).pipe(
            Effect.mapError(
              (cause) =>
                new OrchestrationGetFullThreadDiffError({
                  message: "Failed to load full thread diff",
                  cause,
                }),
            ),
          ),
        [ORCHESTRATION_V2_WS_METHODS.searchThread]: (input) =>
          threadManagement
            .searchThread(input)
            .pipe(Effect.mapError((cause) => new OrchestrationV2SearchThreadError({ cause }))),
        [ORCHESTRATION_V2_WS_METHODS.searchThreadStream]: (input) =>
          threadManagement
            .searchThreadStream(input)
            .pipe(Stream.mapError((cause) => new OrchestrationV2SearchThreadError({ cause }))),
        [ORCHESTRATION_V2_WS_METHODS.searchThreads]: (input) =>
          threadSearch.search(input).pipe(
            Effect.mapError(
              (cause) =>
                new OrchestrationSearchThreadsError({
                  message: "Failed to search threads",
                  cause,
                }),
            ),
          ),
        [ORCHESTRATION_V2_WS_METHODS.getArchivedShellSnapshot]: (_input) =>
          getOrchestrationV2ArchivedShellSnapshot,
        [ORCHESTRATION_V2_WS_METHODS.getThreadContextBreakdown]: (input) =>
          Effect.annotateCurrentSpan({ "orchestration_v2.thread_id": input.threadId }).pipe(
            Effect.andThen(
              queryThreadContextBreakdown({
                threadId: input.threadId,
                threadManagement,
                providerSessions: providerSessionsV2,
                providerRegistry,
              }),
            ),
          ),
        [ORCHESTRATION_V2_WS_METHODS.reconnectThreadMcpServer]: (input) =>
          reconnectThreadMcpServer({
            threadId: input.threadId,
            serverName: input.serverName,
            threadManagement,
            providerSessions: providerSessionsV2,
          }),
        [ORCHESTRATION_V2_WS_METHODS.getThreadProjection]: (input) =>
          Effect.annotateCurrentSpan({ "orchestration_v2.thread_id": input.threadId }).pipe(
            Effect.andThen(
              // Pre-pagination clients still call this compatibility endpoint.
              // Keep stale clients from materializing an unbounded transcript.
              threadManagement
                .getThreadSnapshotWindow(input.threadId, {
                  rowLimit: THREAD_HISTORY_SNAPSHOT_ROW_LIMIT,
                })
                .pipe(
                  Effect.map((snapshot) =>
                    projectThreadProjectionForWire(
                      buildBoundedThreadProjection({
                        projection: snapshot.projection,
                        snapshotSequence: snapshot.snapshotSequence,
                      }).projection,
                    ),
                  ),
                  Effect.mapError(
                    (cause) =>
                      new OrchestrationV2GetThreadProjectionError({
                        threadId: input.threadId,
                        message: `Failed to load orchestration V2 thread ${input.threadId}`,
                        cause,
                      }),
                  ),
                ),
            ),
          ),
        [ORCHESTRATION_V2_WS_METHODS.launchThread]: (input) =>
          Effect.annotateCurrentSpan({
            "orchestration_v2.command_id": input.commandId,
            "orchestration_v2.project_id": input.projectId,
          }).pipe(
            Effect.andThen(
              startup
                .enqueueCommand(
                  ThreadMessageIntake.launchThread({
                    commandId: input.commandId,
                    ...(input.threadId === undefined ? {} : { threadId: input.threadId }),
                    ...(input.reuseExistingThread === undefined
                      ? {}
                      : { reuseExistingThread: input.reuseExistingThread }),
                    projectId: input.projectId,
                    title: input.title,
                    ...(input.generateTitle === undefined
                      ? {}
                      : { generateTitle: input.generateTitle }),
                    modelSelection: input.modelSelection,
                    runtimeMode: input.runtimeMode,
                    interactionMode: input.interactionMode,
                    workspaceStrategy: input.workspaceStrategy,
                    ...(input.replyStyle === undefined ? {} : { replyStyle: input.replyStyle }),
                    ...(input.initialMessage === undefined
                      ? {}
                      : {
                          initialMessage: {
                            ...(input.initialMessage.messageId === undefined
                              ? {}
                              : { messageId: input.initialMessage.messageId }),
                            text: input.initialMessage.text,
                            attachments: input.initialMessage.attachments,
                            ...(input.initialMessage.context === undefined
                              ? {}
                              : { context: input.initialMessage.context }),
                          },
                        }),
                    createdBy: "user",
                    creationSource: input.creationSource ?? "web",
                  }).pipe(Effect.provide(intakeContext)),
                )
                .pipe(
                  Effect.tap(() =>
                    analytics
                      .record("client.thread.started", originProps)
                      .pipe(
                        Effect.andThen(
                          input.initialMessage === undefined
                            ? Effect.void
                            : analytics.record("client.turn.requested", originProps),
                        ),
                        Effect.ignore,
                      ),
                  ),
                  Effect.map((result) => ({
                    ...result,
                    projection: projectThreadProjectionForWire(result.projection),
                  })),
                  Effect.catchTags({
                    AttachmentClaimError: (cause) =>
                      new OrchestrationV2ThreadLaunchError({
                        commandId: input.commandId,
                        projectId: input.projectId,
                        message: cause.message,
                        cause,
                      }),
                    ThreadLaunchError: (cause) =>
                      new OrchestrationV2ThreadLaunchError({
                        commandId: input.commandId,
                        projectId: input.projectId,
                        message: "Failed to launch thread",
                        cause,
                      }),
                    ServerRuntimeStartupError: (cause) =>
                      new OrchestrationV2ThreadLaunchError({
                        commandId: input.commandId,
                        projectId: input.projectId,
                        message: "Failed to launch thread",
                        cause,
                      }),
                    ThreadManagementProviderInstanceDisabledError: (cause) =>
                      new OrchestrationV2ThreadLaunchError({
                        commandId: input.commandId,
                        projectId: input.projectId,
                        message: cause.message,
                        cause,
                      }),
                  }),
                ),
            ),
          ),
        [ORCHESTRATION_V2_WS_METHODS.subscribeArchivedShell]: (_input) =>
          Stream.unwrap(subscribeOrchestrationV2ArchivedShell()),
        [ORCHESTRATION_V2_WS_METHODS.subscribeShell]: (input) =>
          Stream.unwrap(subscribeOrchestrationV2Shell(input)),
        [ORCHESTRATION_V2_WS_METHODS.subscribeThread]: (input) =>
          Stream.unwrap(
            Effect.annotateCurrentSpan({ "orchestration_v2.thread_id": input.threadId }).pipe(
              Effect.andThen(subscribeOrchestrationV2Thread(input)),
            ),
          ),
        [ORCHESTRATION_V2_WS_METHODS.subscribeCommandOutput]: (input) =>
          Stream.unwrap(
            Effect.annotateCurrentSpan({ "orchestration_v2.thread_id": input.threadId }).pipe(
              Effect.as(commandOutputHub.subscribe(input)),
            ),
          ),
        [WS_METHODS.scheduledTasksList]: (_input) =>
          scheduledTasks.list().pipe(Effect.map(withVisibleWebhookUrls)),
        [WS_METHODS.savedItemsList]: (input) => savedItems.list(input),
        [WS_METHODS.savedItemsGet]: (input) => savedItems.get(input.id, input.workspaceId),
        [WS_METHODS.savedItemsCreate]: (input) => savedItems.create(input),
        [WS_METHODS.savedItemsUpdate]: (input) => savedItems.update(input),
        [WS_METHODS.savedItemsTransition]: (input) => savedItems.transition(input),
        [WS_METHODS.savedItemsImport]: (input) => savedItems.importMarkdown(input),
        [WS_METHODS.savedItemsLaunch]: (input) => savedItemExecution.launch(input),
        [WS_METHODS.savedItemsSchedule]: (input) => savedItemExecution.schedule(input),
        [WS_METHODS.savedItemsSaveTask]: (input) => savedItemExecution.saveTask(input),
        [WS_METHODS.scheduledTasksSubscribe]: (_input) =>
          scheduledTasks.subscribeList().pipe(Stream.map(withVisibleWebhookUrls)),
        [WS_METHODS.scheduledTasksUpsert]: (input) => scheduledTasks.upsert(input),
        [WS_METHODS.scheduledTasksSetEnabled]: (input) =>
          Effect.annotateCurrentSpan({ "scheduled_task.id": input.id }).pipe(
            Effect.andThen(scheduledTasks.setEnabled(input)),
          ),
        [WS_METHODS.scheduledTasksDelete]: (input) =>
          Effect.annotateCurrentSpan({ "scheduled_task.id": input.id }).pipe(
            Effect.andThen(scheduledTasks.delete(input)),
          ),
        [WS_METHODS.scheduledTasksRunNow]: (input) =>
          Effect.annotateCurrentSpan({ "scheduled_task.id": input.id }).pipe(
            Effect.andThen(scheduledTasks.runNow(input)),
          ),
        [WS_METHODS.scheduledTasksRotateWebhookToken]: (input) =>
          Effect.annotateCurrentSpan({ "scheduled_task.id": input.id }).pipe(
            Effect.andThen(scheduledTasks.rotateWebhookToken(input)),
          ),
        [WS_METHODS.secretsAnswerRequest]: (input) =>
          Effect.annotateCurrentSpan({ "orchestration_v2.thread_id": input.threadId }).pipe(
            Effect.andThen(secretRequests.answer(input)),
          ),
        [WS_METHODS.scheduledTasksListWebhookDeliveries]: (input) =>
          Effect.annotateCurrentSpan({ "scheduled_task.id": input.id }).pipe(
            Effect.andThen(scheduledTasks.listWebhookDeliveries(input)),
          ),
        [WS_METHODS.scheduledTasksGetWebhookDelivery]: (input) =>
          Effect.annotateCurrentSpan({ "scheduled_task.id": input.id }).pipe(
            Effect.andThen(scheduledTasks.getWebhookDelivery(input)),
          ),
        [WS_METHODS.serverProbe]: (_input) => Effect.succeed({}),
        [WS_METHODS.serverGetConfig]: (_input) => loadServerConfig({ usageLimitsCommand: false }),
        [WS_METHODS.serverSearchAcpRegistry]: (input) =>
          acpRegistryCatalog
            .search(input)
            .pipe(Effect.mapError(AcpRegistrySupport.toAcpRegistryOperationError)),
        [WS_METHODS.serverPrepareAcpRegistryAgent]: (input) =>
          Effect.annotateCurrentSpan({ "acp_registry.agent_id": input.agentId }).pipe(
            Effect.andThen(
              acpRegistryCatalog
                .prepare(input)
                .pipe(Effect.mapError(AcpRegistrySupport.toAcpRegistryOperationError)),
            ),
          ),
        [WS_METHODS.serverUninstallAcpRegistryManagedBinary]: (input) =>
          Effect.annotateCurrentSpan({ "acp_registry.agent_id": input.agentId }).pipe(
            Effect.andThen(
              acpRegistryCatalog
                .uninstallManagedBinary(input)
                .pipe(Effect.mapError(AcpRegistrySupport.toAcpRegistryOperationError)),
            ),
          ),
        [WS_METHODS.serverAcceptAcpRegistryUrlAuth]: (input) =>
          Effect.annotateCurrentSpan({ "provider.instance_id": input.instanceId }).pipe(
            Effect.andThen(
              acpRegistryRuntimeCoordinator
                .acceptUrlAuthentication(input)
                .pipe(Effect.map((accepted) => ({ accepted }))),
            ),
          ),
        [WS_METHODS.serverListAcpRegistrySessions]: (input) =>
          Effect.annotateCurrentSpan({
            "provider.instance_id": input.instanceId,
            "project.id": input.projectId,
          }).pipe(Effect.andThen(listAcpRegistrySessions(input))),
        [WS_METHODS.serverImportAcpRegistrySession]: (input) =>
          Effect.annotateCurrentSpan({
            "provider.instance_id": input.instanceId,
            "project.id": input.projectId,
          }).pipe(Effect.andThen(importAcpRegistrySession(input))),
        [WS_METHODS.serverDeleteAcpRegistrySession]: (input) =>
          Effect.annotateCurrentSpan({
            "provider.instance_id": input.instanceId,
            "project.id": input.projectId,
          }).pipe(Effect.andThen(deleteAcpRegistrySession(input))),
        [WS_METHODS.serverListAcpRegistryProviders]: (input) =>
          Effect.annotateCurrentSpan({
            "provider.instance_id": input.instanceId,
            "project.id": input.projectId,
          }).pipe(Effect.andThen(listAcpRegistryProviders(input))),
        [WS_METHODS.serverSetAcpRegistryProvider]: (input) =>
          Effect.annotateCurrentSpan({
            "provider.instance_id": input.instanceId,
            "project.id": input.projectId,
          }).pipe(Effect.andThen(setAcpRegistryProvider(input))),
        [WS_METHODS.serverDisableAcpRegistryProvider]: (input) =>
          Effect.annotateCurrentSpan({
            "provider.instance_id": input.instanceId,
            "project.id": input.projectId,
          }).pipe(Effect.andThen(disableAcpRegistryProvider(input))),
        [WS_METHODS.serverLogoutAcpRegistry]: (input) =>
          Effect.annotateCurrentSpan({ "provider.instance_id": input.instanceId }).pipe(
            Effect.andThen(
              Effect.gen(function* () {
                const { instance, manager } = yield* acpSessionManager(input.instanceId);
                const snapshot = yield* instance.snapshot.getSnapshot;
                if (snapshot.auth.canLogout !== true) {
                  return yield* new AcpRegistryOperationError({
                    reason: "logout_unsupported",
                    message: "The ACP agent does not advertise logout.",
                  });
                }
                if (instance.auth) {
                  yield* providerAuth.logout(input).pipe(
                    Effect.mapError(
                      (cause) =>
                        new AcpRegistryOperationError({
                          reason: "logout_failed",
                          message: "Could not sign out of the ACP agent.",
                          cause,
                        }),
                    ),
                  );
                } else {
                  yield* providerSessionManager.closeInstance(input.instanceId).pipe(
                    Effect.mapError(
                      (cause) =>
                        new AcpRegistryOperationError({
                          reason: "logout_failed",
                          message: "Could not stop live sessions before ACP logout.",
                          cause,
                        }),
                    ),
                  );
                  yield* manager.logout(config.cwd);
                }
                yield* providerRegistry.refreshInstance(input.instanceId);
                return { loggedOut: true } as const;
              }),
            ),
          ),
        [WS_METHODS.serverRefreshProviders]:
          /* Request instrumentation already owns the span; keep this helper in that context. */
          Effect.fnUntraced(function* (input) {
            if (input.refreshModels) {
              yield* modelManifest.forceRefresh;
              const instances = yield* providerInstances.listInstances;
              yield* Effect.forEach(
                instances.filter(
                  (instance) =>
                    input.instanceId === undefined || input.instanceId === instance.instanceId,
                ),
                (instance) =>
                  Effect.gen(function* () {
                    yield* instance.invalidateCaches ?? Effect.void;
                    const maintenance = yield* instance.snapshot.resolveMaintenance({
                      fresh:
                        input.instanceId !== undefined &&
                        input.cwd !== undefined &&
                        input.fresh !== true,
                    });
                    yield* Effect.forEach(
                      latestProviderVersionCacheKeys(maintenance),
                      providerLatestVersions.invalidate,
                      { discard: true },
                    );
                  }),
                { concurrency: "unbounded", discard: true },
              );
            }
            // Awaited, not forked: the RPC scope closes on return and would
            // interrupt a fork before the hub answered.
            if (input.instanceId === undefined) {
              yield* usageLimitSources.refresh;
            }
            let providers = yield* input.cwd !== undefined && input.instanceId !== undefined
              ? providerRegistry.refreshWorkspaceSnapshot({
                  instanceId: input.instanceId,
                  cwd: input.cwd,
                  fresh: input.fresh === true,
                })
              : input.instanceId !== undefined
                ? providerRegistry.refreshInstance(input.instanceId)
                : providerRegistry.refresh();
            if (input.refreshModels) {
              const instances = yield* providerInstances.listInstances;
              for (const instance of instances) {
                if (
                  !instance.refreshModels ||
                  (input.instanceId !== undefined && input.instanceId !== instance.instanceId) ||
                  !providers.some(
                    (provider) =>
                      provider.instanceId === instance.instanceId &&
                      provider.enabled &&
                      provider.installed,
                  )
                )
                  continue;
                yield* instance.refreshModels().pipe(
                  Effect.mapError(
                    (error) =>
                      new ProviderSetupError({
                        instanceId: instance.instanceId,
                        operation: "refresh-models",
                        detail: error.detail,
                      }),
                  ),
                );
                providers = yield* providerRegistry.refreshInstance(instance.instanceId);
              }
            }
            return { providers };
          }),
        [WS_METHODS.mcpAppsCallTool]: (input) => mcpAppRequests.callTool(input),
        [WS_METHODS.mcpAppsToolInfo]: (input) => mcpAppRequests.toolInfo(input),
        [WS_METHODS.mcpAppsUpdateModelContext]: (input) => mcpAppRequests.updateModelContext(input),
        [WS_METHODS.mcpAppsReadResource]: (input) => mcpAppRequests.readResource(input),
        [WS_METHODS.providerUploadFeedback]:
          /* Request instrumentation already owns the span; keep this helper in that context. */
          Effect.fnUntraced(
            function* (input) {
              const projection = yield* threadManagement.getThreadRecords(input.threadId, [
                "providerThreads",
              ]);
              const providerThread =
                projection.providerThreads.find(
                  (candidate) => candidate.id === projection.thread.activeProviderThreadId,
                ) ?? projection.providerThreads.at(-1);
              const providerSessionId = providerThread?.providerSessionId ?? null;
              if (providerThread === undefined || providerSessionId === null) {
                return yield* Effect.fail(
                  new ProviderUploadFeedbackError({
                    threadId: input.threadId,
                    cause: "No provider session has run in this thread yet.",
                  }),
                );
              }
              const runtime = Option.getOrNull(yield* providerSessionsV2.get(providerSessionId));
              if (runtime === null) {
                return yield* Effect.fail(
                  new ProviderUploadFeedbackError({
                    threadId: input.threadId,
                    cause: "The provider session is no longer running. Send a message first.",
                  }),
                );
              }
              if (runtime.uploadFeedback === undefined) {
                return yield* Effect.fail(
                  new ProviderUploadFeedbackError({
                    threadId: input.threadId,
                    cause: `Provider '${runtime.driver}' does not support feedback uploads.`,
                  }),
                );
              }
              return yield* runtime.uploadFeedback({
                providerThread,
                ...(input.reason === undefined ? {} : { reason: input.reason }),
              });
            },
            (effect, input) =>
              effect.pipe(
                Effect.mapError((cause) =>
                  isProviderUploadFeedbackError(cause)
                    ? cause
                    : new ProviderUploadFeedbackError({
                        threadId: input.threadId,
                        cause,
                      }),
                ),
              ),
          ),
        [WS_METHODS.serverUpdateProvider]: (input) =>
          providerMaintenanceRunner.updateProvider(input),
        [WS_METHODS.providerConsumeResetCredit]:
          /* Request instrumentation already owns the span; keep this helper in that context. */
          Effect.fnUntraced(function* (input) {
            if ("sourceId" in input) return yield* usageLimitSources.consumeResetCredit(input);
            const instance = yield* providerInstances.getInstance(input.instanceId);
            if (instance === undefined || !instance.enabled) {
              return yield* new ProviderSetupError({
                instanceId: input.instanceId,
                operation: "consume-reset-credit",
                detail: instance ? "This provider is disabled." : "Provider instance not found.",
              });
            }
            if (instance.consumeResetCredit === undefined) {
              return yield* new ProviderSetupError({
                instanceId: input.instanceId,
                operation: "consume-reset-credit",
                detail: "This provider does not bank reset credits.",
              });
            }
            const outcome = yield* instance.consumeResetCredit().pipe(
              Effect.mapError(
                (error) =>
                  new ProviderSetupError({
                    instanceId: input.instanceId,
                    operation: "consume-reset-credit",
                    detail: error.detail,
                    cause: error,
                  }),
              ),
            );
            return { outcome };
          }),
        [WS_METHODS.providerAuthStart]: (input) => providerAuth.start(input, currentSessionId),
        [WS_METHODS.providerAuthRespond]: (input) =>
          Effect.annotateCurrentSpan({ instanceId: input.instanceId }).pipe(
            Effect.andThen(providerAuth.respond(input, currentSessionId)),
          ),
        [WS_METHODS.providerAuthComplete]: (input) =>
          providerAuth.complete(input, currentSessionId),
        [WS_METHODS.chatGptReconnectProfile]: (input) => providerAuth.reconnectProfile(input),
        [WS_METHODS.chatGptImportProfile]: (input) => providerAuth.importProfile(input),
        [WS_METHODS.chatGptHandoffSubscribe]: (input) =>
          subscribeChatGptHandoff(input, currentSessionId),
        [WS_METHODS.codexAuthCallbackSubscribe]: (input) => subscribeCodexAuthCallback(input),
        [WS_METHODS.providerAuthCancel]: (input) => providerAuth.cancel(input, currentSessionId),
        [WS_METHODS.providerAuthLogout]: (input) => providerAuth.logout(input),
        [WS_METHODS.providerAuthSubscribe]: (input) =>
          providerAuth.subscribe(input, currentSessionId),
        [WS_METHODS.providerInstallStart]: (input) => providerInstallation.start(input),
        [WS_METHODS.providerInstallCancel]: (input) => providerInstallation.cancel(input),
        [WS_METHODS.providerInstallSubscribe]: (input) => providerInstallation.subscribe(input),
        [WS_METHODS.providerInstallRemove]: (input) => providerInstallation.remove(input),
        [WS_METHODS.serverRestartPause]: (input) => restartPause[input.action],
        [WS_METHODS.serverUpdateServer]: (input) => serverSelfUpdate.update(input),
        [WS_METHODS.serverUpdateServerWithProgress]: (input) =>
          ServerSelfUpdate.updateProgressStream(serverSelfUpdate, input),
        [WS_METHODS.serverCommitDesktopUpdate]: (input) =>
          serverSelfUpdate.commitDesktopUpdate(input.requestId),
        [WS_METHODS.serverUpsertKeybinding]:
          /* Request instrumentation already owns the span; keep this helper in that context. */
          Effect.fnUntraced(function* (rule) {
            const keybindingsConfig = yield* keybindings.upsertKeybindingRule(rule);
            return { keybindings: keybindingsConfig, issues: [] };
          }),
        [WS_METHODS.serverRemoveKeybinding]:
          /* Request instrumentation already owns the span; keep this helper in that context. */
          Effect.fnUntraced(function* (rule) {
            const keybindingsConfig = yield* keybindings.removeKeybindingRule(rule);
            return { keybindings: keybindingsConfig, issues: [] };
          }),
        [WS_METHODS.serverRunStorageCleanup]: () => storageCleanup.runNow,
        [WS_METHODS.serverGetStorageCleanupReport]: () => storageCleanup.reports,
        [WS_METHODS.serverGetDatabaseStorage]: () => databaseStorage.status,
        [WS_METHODS.serverGetSettings]: (_input) =>
          serverSettings.getSettings.pipe(Effect.map(ServerSettings.redactServerSettingsForClient)),
        [WS_METHODS.serverTestApiKey]: ({ providerId, key }) =>
          serverSettings.getSettings.pipe(
            Effect.orElseSucceed(() => undefined),
            Effect.flatMap((settings) =>
              testApiKey({ providerId, key, settings }).pipe(
                Effect.provideService(HttpClient.HttpClient, apiKeyHttpClient),
              ),
            ),
          ),
        [WS_METHODS.serverUpdateSettings]:
          /* Request instrumentation already owns the span; keep this helper in that context. */
          Effect.fnUntraced(function* ({ patch, providerInstanceMutation }) {
            const deviceHosts = patch.deviceHosts
              ? yield* remoteSshDeviceHosts(patch.deviceHosts).pipe(
                  Effect.provide(deviceHostContext),
                )
              : undefined;
            const nextPatch = { ...patch, ...(deviceHosts ? { deviceHosts } : {}) };
            const settings = yield* providerInstanceMutation === undefined
              ? serverSettings.updateSettings(nextPatch)
              : serverSettings.updateProviderInstance(providerInstanceMutation, nextPatch);
            const groqKey = patch.groqApiKey?.trim();
            if (groqKey !== undefined && !groqKey.includes("•")) {
              // One Groq key for all of Leonidas: Scribe dictation and rewrite read the shared vault entry.
              yield* (groqKey ? voiceKeys.set(groqKey) : voiceKeys.remove).pipe(
                Effect.catch(() =>
                  Effect.logWarning("Could not copy the Groq key to the shared vault"),
                ),
              );
            }
            return ServerSettings.redactServerSettingsForClient(settings);
          }),
        [WS_METHODS.serverDiscoverSourceControl]: (_input) => sourceControlDiscovery.discover,
        [WS_METHODS.serverGetTraceDiagnostics]: (_input) =>
          TraceDiagnostics.readTraceDiagnostics({
            traceFilePath: config.serverTracePath,
            maxFiles: config.traceMaxFiles,
          }),
        [WS_METHODS.serverGetProcessDiagnostics]: (_input) => processDiagnostics.read,
        [WS_METHODS.serverGetHostResources]: (_input) => hostResources.read,
        [WS_METHODS.serverGetProcessResourceHistory]: (input) =>
          processResourceMonitor.readHistory(input),
        [WS_METHODS.serverGetResourceTelemetryHistory]: (input) =>
          resourceTelemetry.readHistory(input),
        [WS_METHODS.serverGetUsageSummary]: (input) => usage.readSummary(input),
        [WS_METHODS.serverGetChatQuotaReport]: (input) =>
          Effect.flatMap(Clock.currentTimeMillis, (nowMs) =>
            readChatQuota(config.providerStatusCacheDir, nowMs - input.days * 86_400_000),
          ).pipe(
            Effect.map(({ coverageStart, chats }) => ({
              coverageStart:
                coverageStart === null
                  ? null
                  : DateTime.formatIso(DateTime.makeUnsafe(coverageStart)),
              chats: chats.map((chat) => ({
                threadId: chat.threadId,
                // The log file name comes from a valid instance id.
                providerInstanceId: chat.providerInstanceId as ProviderInstanceId,
                fiveHour: chat.fiveHour,
                weekly: chat.weekly,
                firstAt: DateTime.formatIso(DateTime.makeUnsafe(chat.firstAt)),
                lastAt: DateTime.formatIso(DateTime.makeUnsafe(chat.lastAt)),
              })),
            })),
            Effect.provideService(FileSystem.FileSystem, chatQuotaFileSystem),
            Effect.provideService(Path.Path, chatQuotaPath),
          ),
        [WS_METHODS.serverGetChatQuota]: (input) =>
          readChatQuota(config.providerStatusCacheDir, 0, { openWindowOnly: true }).pipe(
            Effect.map(({ coverageStart, chats }) => ({
              coverageStart:
                coverageStart === null
                  ? null
                  : DateTime.formatIso(DateTime.makeUnsafe(coverageStart)),
              accounts: chats
                .filter((chat) => chat.threadId === input.threadId)
                .map((chat) => ({
                  // The log file name comes from a valid instance id.
                  providerInstanceId: chat.providerInstanceId as ProviderInstanceId,
                  fiveHour: chat.fiveHour,
                  weekly: chat.weekly,
                  lastAt: DateTime.formatIso(DateTime.makeUnsafe(chat.lastAt)),
                })),
            })),
            Effect.provideService(FileSystem.FileSystem, chatQuotaFileSystem),
            Effect.provideService(Path.Path, chatQuotaPath),
          ),
        [WS_METHODS.serverRefreshUsageRates]: (_input) => usage.refreshRates,
        [WS_METHODS.serverGetModelBenchmarks]: (input) => modelBenchmarks.report(input.models),
        [WS_METHODS.serverGetModelBenchmarkCatalog]: () => modelBenchmarks.catalog,
        [WS_METHODS.serverGetModelRunStats]: () =>
          readModelRunStats().pipe(Effect.provideService(SqlClient.SqlClient, sql)),
        [WS_METHODS.serverRetryResourceTelemetry]: (_input) => resourceTelemetry.retry,
        [WS_METHODS.serverCheckOtlpEndpoint]: (input) => otlpEndpointCheck.check(input),
        [WS_METHODS.serverSignalProcess]: (input) => processDiagnostics.signal(input),
        [WS_METHODS.serverReportClientActivity]: (input, metadata) =>
          Ref.update(rpcClientIds, (clientIds) => {
            const next = new Set(clientIds);
            next.add(RpcClientId.make(metadata.client.id));
            return next;
          }).pipe(
            Effect.andThen(
              backgroundPolicy.reportClientActivity(
                currentSessionId,
                RpcClientId.make(metadata.client.id),
                input,
              ),
            ),
          ),
        [WS_METHODS.serverReportHostPowerState]: (input) =>
          backgroundPolicy.reportHostPowerState(input),
        [WS_METHODS.serverGetBackgroundPolicy]: (_input) => backgroundPolicy.snapshot,
        [WS_METHODS.cloudGetRelayClientStatus]: (_input) => relayClient.resolve,
        [WS_METHODS.cloudInstallRelayClient]: (_input) =>
          Stream.callback<RelayClientInstallProgressEvent, RelayClientInstallFailedError>((queue) =>
            relayClient
              .installWithProgress((event) => Queue.offer(queue, event).pipe(Effect.asVoid))
              .pipe(
                Effect.flatMap((status) =>
                  Queue.offer(queue, {
                    type: "complete",
                    status,
                  }),
                ),
                Effect.catchTags({
                  RelayClientInstallError: (error) =>
                    Queue.fail(
                      queue,
                      new RelayClientInstallFailedError({
                        reason: error.reason,
                        message: error.message,
                      }),
                    ),
                }),
                Effect.andThen(Queue.end(queue)),
                Effect.forkScoped,
              ),
          ),
        [WS_METHODS.pullRequestsList]: (input) => pullRequests.list(input),
        [WS_METHODS.pullRequestsListStats]: (input) => pullRequests.listStats(input),
        [WS_METHODS.pullRequestsRoutingIdentity]: (input) => pullRequests.routingIdentity(input),
        [WS_METHODS.pullRequestsRouting]: (input) => pullRequests.routing(input),
        [WS_METHODS.pullRequestsSummary]: (input) =>
          withPullRequestViewer(input, pullRequests.summary(input)),
        [WS_METHODS.pullRequestsStack]: (input) =>
          withPullRequestViewer(input, pullRequests.stack(input)),
        [WS_METHODS.pullRequestsLinkedThreads]: (input) =>
          resolvePullRequestSyncKey(input).pipe(
            Effect.flatMap((key) =>
              key === null
                ? Effect.succeed({ threads: [] })
                : listLinkedPullRequestThreads(key).pipe(
                    Effect.provideService(SqlClient.SqlClient, sql),
                  ),
            ),
          ),
        [WS_METHODS.pullRequestsDetail]: (input) =>
          withPullRequestViewer(input, pullRequests.detail(input)),
        [WS_METHODS.pullRequestsPreview]: (input) =>
          withPullRequestViewer(input, pullRequests.preview(input)),
        [WS_METHODS.pullRequestsChecks]: (input) =>
          withPullRequestViewer(input, pullRequests.checks(input)),
        [WS_METHODS.pullRequestsActivity]: (input) =>
          withPullRequestViewer(input, pullRequests.activity(input)),
        [WS_METHODS.pullRequestsReviewGuide]: (input) =>
          withPullRequestViewer(input, reviewGuides.get(input)),
        [WS_METHODS.pullRequestsGenerateReviewGuide]: (input) =>
          withPullRequestViewer(input, reviewGuides.generate(input)),
        [WS_METHODS.pullRequestsThreadComments]: (input) =>
          withPullRequestViewer(input, pullRequests.threadComments(input)),
        [WS_METHODS.pullRequestsDiffFileContents]: (input) =>
          withPullRequestViewer(input, pullRequests.diffFileContents(input)),
        [WS_METHODS.pullRequestsFilesViewed]: (input) =>
          withPullRequestViewer(input, pullRequests.filesViewed(input)),
        [WS_METHODS.pullRequestsChangeBreakdown]: (input) =>
          withPullRequestViewer(input, pullRequests.changeBreakdown(input)),
        [WS_METHODS.pullRequestsSetFilesViewed]: (input) =>
          withPullRequestViewer(input, pullRequests.setFilesViewed(input)),
        [WS_METHODS.pullRequestsRunAction]: (input) =>
          withPullRequestViewer(input, pullRequests.runAction(input)).pipe(
            Effect.tap(() =>
              resolvePullRequestSyncKey(input).pipe(
                Effect.flatMap((key) =>
                  key === null ? Effect.void : pullRequestSync.requestSync(key),
                ),
              ),
            ),
          ),
        [WS_METHODS.pullRequestsUpdate]: (input) =>
          withPullRequestViewer(input, pullRequests.update(input)),
        [WS_METHODS.pullRequestsComment]: (input) =>
          withPullRequestViewer(input, pullRequests.comment(input)),
        [WS_METHODS.pullRequestsUpdateComment]: (input) =>
          withPullRequestViewer(input, pullRequests.updateComment(input)),
        [WS_METHODS.pullRequestsSubmitReview]: (input) =>
          withPullRequestViewer(input, pullRequests.submitReview(input)),
        [WS_METHODS.pullRequestsReplyToThread]: (input) =>
          withPullRequestViewer(input, pullRequests.replyToThread(input)),
        [WS_METHODS.pullRequestsSetThreadResolution]: (input) =>
          withPullRequestViewer(input, pullRequests.setThreadResolution(input)),
        [WS_METHODS.pullRequestsSetReaction]: (input) =>
          withPullRequestViewer(input, pullRequests.setReaction(input)),
        [WS_METHODS.pullRequestsReportState]: (input) => pullRequests.reportState(input),
        [WS_METHODS.pullRequestsInvalidate]: (input) =>
          pullRequests
            .invalidate(input, { notifyReaders: true })
            .pipe(
              Effect.andThen(
                input.reference === undefined || input.filesViewedOnly === true
                  ? Effect.void
                  : resolvePullRequestSyncKey(input.reference).pipe(
                      Effect.flatMap((key) =>
                        key === null ? Effect.void : pullRequestSync.requestSync(key),
                      ),
                    ),
              ),
            ),
        [WS_METHODS.pullRequestsSubscribeRefreshes]: () => pullRequests.subscribeRefreshes,
        [WS_METHODS.pullRequestsReviewerCandidates]: (input) =>
          withPullRequestViewer(input, pullRequests.reviewerCandidates(input)),
        [WS_METHODS.pullRequestsRequestReviewers]: (input) =>
          withPullRequestViewer(input, pullRequests.requestReviewers(input)),
        [WS_METHODS.pullRequestsLabelCandidates]: (input) =>
          withPullRequestViewer(input, pullRequests.labelCandidates(input)),
        [WS_METHODS.pullRequestsSetLabels]: (input) =>
          withPullRequestViewer(input, pullRequests.setLabels(input)),
        [WS_METHODS.sourceControlLookupRepository]: (input) =>
          sourceControlRepositories.lookupRepository(input),
        [WS_METHODS.sourceControlCloneRepository]: (input) =>
          sourceControlRepositories.cloneRepository(input),
        [WS_METHODS.projectCloneStart]: (input) =>
          projectCloneTracker.start(input, {
            createProject: (project) =>
              projectService
                .create({
                  commandId: CommandId.make(`project-clone-create:${project.projectId}`),
                  projectId: project.projectId,
                  title: project.title,
                  workspaceRoot: project.workspaceRoot,
                  createWorkspaceRootIfMissing: true,
                })
                .pipe(
                  Effect.asVoid,
                  Effect.mapError(
                    (cause) =>
                      new OrchestrationDispatchCommandError({
                        message: "Failed to create clone project.",
                        cause,
                      }),
                  ),
                ),
            onCloned: (project) =>
              repositoryIdentityResolver.resolve(project.workspaceRoot, { refresh: true }).pipe(
                Effect.andThen(
                  projectService.update({
                    commandId: CommandId.make(`project-clone-done:${project.projectId}`),
                    projectId: project.projectId,
                  }),
                ),
                Effect.andThen(refreshGitStatus(project.workspaceRoot)),
                // The folder was empty when the project was created, so the cached
                // enrichment says "no repository" and clients cannot group it yet.
                Effect.andThen(projectEnrichment.invalidate([project.workspaceRoot])),
                Effect.andThen(projectEnrichment.request(project.workspaceRoot)),
                Effect.ignoreCause({ log: true }),
              ),
          }),
        [WS_METHODS.projectsEnsureScratch]: () =>
          managedFolders.ensureScratchProject.pipe(
            Effect.mapError(
              (cause) => new OrchestrationDispatchCommandError({ message: cause.message, cause }),
            ),
          ),
        [WS_METHODS.projectsCreateNew]: (input) =>
          managedFolders
            .createNamedProject(input)
            .pipe(
              Effect.mapError(
                (cause) => new OrchestrationDispatchCommandError({ message: cause.message, cause }),
              ),
            ),
        [WS_METHODS.projectCloneCancel]: (input) =>
          projectCloneTracker.cancel(input.projectId).pipe(Effect.map((applied) => ({ applied }))),
        [WS_METHODS.projectCloneRetry]: (input) =>
          projectCloneTracker.retry(input.projectId).pipe(Effect.map((applied) => ({ applied }))),
        [WS_METHODS.subscribeProjectClones]: () => projectCloneTracker.stream,
        [WS_METHODS.sourceControlPublishRepository]: (input) =>
          sourceControlRepositories.publishRepository(input).pipe(
            Effect.tap(() => repositoryIdentityResolver.resolve(input.cwd, { refresh: true })),
            Effect.tap(() => refreshGitStatus(input.cwd)),
          ),
        [WS_METHODS.projectsSearchEntries]: (input) =>
          workspaceEntries.search(input).pipe(
            Effect.mapError(
              (cause) =>
                new ProjectSearchEntriesError({
                  cwd: input.cwd,
                  queryLength: input.query.length,
                  limit: input.limit,
                  ...projectEntriesFailureContext(cause),
                  cause,
                }),
            ),
          ),
        [WS_METHODS.replyStylesList]: (input) =>
          listReplyStyles(input.cwd).pipe(
            Effect.map((presets) => ({ presets, leonidasBody: LEONIDAS_REPLY_STYLE })),
          ),
        [WS_METHODS.instructionFilesRead]: (input) =>
          withInstructionFile(input, async (scope, target) => ({
            fileName: target.fileName,
            ...(await readInstructionFile(target)),
            alsoLoads: await listAlsoLoads(scope, input.kind),
          })),
        [WS_METHODS.instructionFilesWrite]: (input) =>
          withInstructionFile(input, async (_scope, target) => {
            await writeInstructionFile(target, input.contents);
            return { fileName: target.fileName };
          }),
        [WS_METHODS.projectsSearchContents]: (input) =>
          workspaceEntries.searchContents(input).pipe(
            Effect.mapError(
              (cause) =>
                new ProjectSearchContentsError({
                  cwd: input.cwd,
                  queryLength: input.query.length,
                  limit: input.limit,
                  ...projectEntriesFailureContext(cause),
                  cause,
                }),
            ),
          ),
        [WS_METHODS.projectsListEntries]: (input) =>
          workspaceEntries.list(input).pipe(
            Effect.mapError(
              (cause) =>
                new ProjectListEntriesError({
                  ...input,
                  ...projectEntriesFailureContext(cause),
                  cause,
                }),
            ),
          ),
        [WS_METHODS.projectsListIgnoredFiles]: (input) =>
          workspaceEntries.listIgnoredFiles(input).pipe(
            Effect.mapError(
              (cause) =>
                new ProjectListEntriesError({
                  ...input,
                  ...projectEntriesFailureContext(cause),
                  cause,
                }),
            ),
          ),
        [WS_METHODS.taskBoardList]: (input) =>
          withTaskBoardProject(input.projectId, (project) => taskBoard.list(project)),
        [WS_METHODS.taskBoardCreate]: (input) =>
          withTaskBoardProject(input.projectId, (project) => taskBoard.create(project, input)),
        [WS_METHODS.taskBoardClaim]: (input) =>
          withTaskBoardProject(input.projectId, (project) => taskBoard.claim(project, input)),
        [WS_METHODS.taskBoardRelease]: (input) =>
          withTaskBoardProject(input.projectId, (project) => taskBoard.release(project, input)),
        [WS_METHODS.taskBoardComplete]: (input) =>
          withTaskBoardProject(input.projectId, (project) => taskBoard.complete(project, input)),
        [WS_METHODS.taskBoardUpdate]: (input) =>
          withTaskBoardProject(input.projectId, (project) => taskBoard.update(project, input)),
        [WS_METHODS.taskBoardSubscribeCompletions]: () => taskBoard.completions,
        [WS_METHODS.subagentsSubscribeSpawnApprovals]: () => spawnApprovals.pending,
        [WS_METHODS.threadsSubscribeBlockCopies]: (input) => blockCopies.subscribe(input.threadId),
        [WS_METHODS.threadsRecordBlockCopy]: (input) =>
          blockCopies.record(input).pipe(Effect.as({})),
        [WS_METHODS.subagentsRespondSpawnApproval]: (input) =>
          spawnApprovals.respond(input).pipe(
            Effect.tap(({ approval, hadWaiter }) =>
              hadWaiter
                ? Effect.void
                : wakeThreadAfterLateSpawnApproval({
                    threadManagement,
                    approval,
                    decision: input.decision,
                  }),
            ),
            Effect.as({}),
          ),
        [WS_METHODS.subagentsList]: (input) =>
          Effect.gen(function* () {
            const allProjects = yield* allTaskBoardProjects.pipe(Effect.orElseSucceed(() => []));
            const aiosRoot = yield* taskBoard.aiosRoot(allProjects, input.workspaceId);
            // A scoped request sees only the projects inside its own workspace (ADR-0080).
            const projects = subagentWorkspaceProjects(allProjects, aiosRoot, input.workspaceId);
            const appFreeModels = yield* serverSettings.getSettings.pipe(
              Effect.map((settings) => settings.subagentFreeTierModels),
              Effect.orElseSucceed(() => DEFAULT_SUBAGENT_FREE_TIER_MODELS),
            );
            const entries = yield* Effect.sync(() =>
              listSubagents({ sources: subagentSources({ aiosRoot, projects }), appFreeModels }),
            );
            return { aiosRoot, entries, stats: yield* spawnApprovals.stats };
          }),
        [WS_METHODS.subagentsUpdate]: (input) =>
          Effect.gen(function* () {
            const scope = yield* studioWriteScope(input.workspaceId);
            return yield* Effect.try({
              try: () => updateStudioSubagent(scope, input),
              catch: (error) =>
                new SubagentEditError({
                  message: error instanceof Error ? error.message : String(error),
                }),
            });
          }),
        [WS_METHODS.subagentsCreate]: (input) =>
          Effect.gen(function* () {
            const scope = yield* studioWriteScope(input.workspaceId);
            return yield* Effect.try({
              try: () => createStudioSubagent(scope, input),
              catch: (error) =>
                new SubagentEditError({
                  message: error instanceof Error ? error.message : String(error),
                }),
            });
          }),
        [WS_METHODS.subagentsDelete]: (input) =>
          Effect.gen(function* () {
            const scope = yield* studioWriteScope(input.workspaceId);
            return yield* Effect.try({
              try: () => deleteStudioSubagent(scope, input),
              catch: (error) =>
                new SubagentEditError({
                  message: error instanceof Error ? error.message : String(error),
                }),
            });
          }),
        [WS_METHODS.subagentsDraft]: (input) => subagentDraft(input),
        [WS_METHODS.subagentsDuplicate]: (input) =>
          Effect.gen(function* () {
            const scope = yield* studioWriteScope(input.workspaceId);
            return yield* Effect.try({
              try: () => duplicateStudioSubagent(scope, input),
              catch: (error) =>
                new SubagentEditError({
                  message: error instanceof Error ? error.message : String(error),
                }),
            });
          }),
        [WS_METHODS.eventsSubscribe]: (input) =>
          feedStream(
            allTaskBoardProjects.pipe(
              Effect.orElseSucceed(() => []),
              Effect.flatMap((projects) => taskBoard.aiosRoot(projects, input.workspaceId)),
            ),
          ),
        [WS_METHODS.pushKey]: () => push.publicKey.pipe(Effect.map((publicKey) => ({ publicKey }))),
        [WS_METHODS.pushSubscribe]: (input) =>
          push.subscribe(input.endpoint, input.remove === true).pipe(Effect.as({})),
        [WS_METHODS.automationsList]: (input) => automations.list(input.workspaceId),
        [WS_METHODS.dutiesStatus]: () => duties.status,
        [WS_METHODS.dutiesConfigure]: (input) => duties.configure(input),
        [WS_METHODS.dutiesDryRun]: (input) => duties.dryRun(input),
        [WS_METHODS.dutiesSetPaused]: (input) => duties.setPaused(input.paused),
        [WS_METHODS.automationsSetEnabled]: (input) => automations.setEnabled(input),
        [WS_METHODS.automationsSetSchedule]: (input) => automations.setSchedule(input),
        [WS_METHODS.automationsRunNow]: (input) => automations.runNow(input),
        [WS_METHODS.helpAsk]: (input) =>
          Effect.flatMap(freeSteps, (onlineSteps) =>
            Effect.promise(() => answerHelp(input, { onlineSteps })),
          ),
        [WS_METHODS.wordsAsk]: (input) =>
          Effect.flatMap(freeSteps, (onlineSteps) =>
            Effect.promise(() => answerWords(input, { onlineSteps })),
          ),
        [WS_METHODS.eventsAppend]: (input) =>
          allTaskBoardProjects.pipe(
            Effect.orElseSucceed(() => []),
            Effect.flatMap((projects) => taskBoard.aiosRoot(projects, input.workspaceId)),
            Effect.flatMap((root) => appendDraft(root, input.event)),
          ),
        [WS_METHODS.marketingList]: (input) =>
          MarketingRpc.list(
            allTaskBoardProjects.pipe(
              Effect.orElseSucceed(() => []),
              Effect.flatMap((projects) => taskBoard.aiosRoot(projects, input.workspaceId)),
            ),
          ),
        [WS_METHODS.marketingDecide]: (input) =>
          MarketingRpc.decide(
            allTaskBoardProjects.pipe(
              Effect.orElseSucceed(() => []),
              Effect.flatMap((projects) => taskBoard.aiosRoot(projects, input.workspaceId)),
            ),
            input,
            currentSession.subject,
          ),
        [WS_METHODS.contentList]: (input) => ContentRpc.list(contentRoot(input.workspaceId)),
        [WS_METHODS.contentHistory]: (input) =>
          ContentRpc.history(contentRoot(input.workspaceId), input),
        [WS_METHODS.contentMove]: (input) => ContentRpc.move(contentRoot(input.workspaceId), input),
        [WS_METHODS.contentSaveScript]: (input) =>
          ContentRpc.saveScript(contentRoot(input.workspaceId), input),
        [WS_METHODS.contentPairingAccept]: (input) => ContentRpc.pairingAccept(input),
        [WS_METHODS.contentPairingStart]: () => ContentRpc.pairingStart(),
        [WS_METHODS.contentSync]: (input) => ContentRpc.sync(contentRoot(input.workspaceId)),
        [WS_METHODS.contentDecideDeal]: (input) =>
          ContentRpc.decideDeal(contentRoot(input.workspaceId), input),
        [WS_METHODS.contentCreateDeal]: (input) =>
          ContentRpc.createDeal(contentRoot(input.workspaceId), input),
        // Each change made through this server pushes a fresh list; no polling.
        [WS_METHODS.focusSubscribe]: (input) =>
          taskBoard.focusChanges.pipe(
            Stream.mapEffect(() =>
              projectService.snapshot.pipe(
                Effect.map((snapshot) => snapshot.projects),
                Effect.orElseSucceed(() => []),
                Effect.flatMap((projects) => taskBoard.focus(projects, input)),
              ),
            ),
          ),
        [WS_METHODS.focusUpdate]: (input) =>
          allTaskBoardProjects.pipe(
            Effect.flatMap((projects) => taskBoard.focusUpdate(input, projects)),
          ),
        [WS_METHODS.focusAttachment]: (input) =>
          allTaskBoardProjects.pipe(
            Effect.flatMap((projects) => taskBoard.focusAttachment(input, projects)),
          ),
        [WS_METHODS.devPreviewStatus]: (input) =>
          withDevPreviewProject(input.projectId, devPreview.status),
        [WS_METHODS.devPreviewStart]: (input) =>
          withDevPreviewProject(input.projectId, devPreview.start),
        [WS_METHODS.devPreviewStop]: (input) =>
          withDevPreviewProject(input.projectId, devPreview.stop),
        [WS_METHODS.imagesSubscribe]: (input) =>
          Stream.unwrap(
            withImagesProject(input.projectId, (project) =>
              Effect.succeed(images.subscribe(project)),
            ),
          ),
        [WS_METHODS.imagesGenerate]: (input) =>
          withImagesProject(input.projectId, (project) => images.generate(project, input)),
        [WS_METHODS.imagesImportReference]: (input) =>
          withImagesProject(input.projectId, (project) => images.importReference(project, input)),
        [WS_METHODS.imagesDelete]: (input) =>
          withImagesProject(input.projectId, (project) => images.remove(project, input)),
        [WS_METHODS.imagesSetRetention]: (input) => images.setRetention(input),
        [WS_METHODS.imagesGetAgentApproval]: () => images.agentApproval(),
        [WS_METHODS.imagesSetAgentApproval]: (input) => images.setAgentApproval(input),
        [WS_METHODS.imagesSetCloud]: (input) => images.setCloud(input),
        [WS_METHODS.imagesImprovePrompt]: (input) =>
          withImagesProject(input.projectId, () =>
            Effect.gen(function* () {
              const settings = yield* serverSettings.getSettings.pipe(
                Effect.mapError(
                  () =>
                    new ImagesError({
                      reason: "invalid_input",
                      detail: "Could not read the selected AI account.",
                    }),
                ),
              );
              const fileSystem = yield* FileSystem.FileSystem;
              const cwd = yield* fileSystem
                .makeTempDirectoryScoped({ prefix: "leonidas-image-prompt-" })
                .pipe(
                  Effect.mapError(
                    () =>
                      new ImagesError({
                        reason: "storage",
                        detail: "Could not prepare prompt improvement.",
                      }),
                  ),
                );
              if (!imageTextGeneration.improveImagePrompt)
                return yield* new ImagesError({
                  reason: "invalid_input",
                  detail: "Choose an AI account in Settings to improve prompts.",
                });
              return yield* imageTextGeneration
                .improveImagePrompt({
                  cwd,
                  prompt: input.prompt,
                  modelSelection: settings.textGenerationModelSelection,
                })
                .pipe(
                  Effect.timeout("60 seconds"),
                  Effect.mapError(
                    () =>
                      new ImagesError({
                        reason: "invalid_input",
                        detail:
                          "Could not improve the prompt. Check your AI account in Settings and try again.",
                      }),
                  ),
                );
            }).pipe(Effect.scoped),
          ),
        [WS_METHODS.imagesCancel]: (input) => images.cancel(input),
        [WS_METHODS.imagesKeep]: (input) =>
          withImagesProject(input.projectId, (project) => images.keep(project, input)),
        [WS_METHODS.imagesRetry]: (input) =>
          withImagesProject(input.projectId, (project) => images.retry(project, input)),
        [WS_METHODS.imagesSetBaseUrl]: (input) => images.setBaseUrl(input),
        [WS_METHODS.imagesSetup]: (input) =>
          images
            .setup(input)
            .pipe(Effect.provideService(HardwareWatch.HardwareWatch, hardwareWatch)),
        [WS_METHODS.localModelsSubscribe]: () => localModels.subscribe,
        [WS_METHODS.localModelsPull]: (input) => localModels.pull(input),
        [WS_METHODS.localModelsCancelPull]: (input) => localModels.cancelPull(input),
        [WS_METHODS.localModelsRun]: (input) => localModels.run(input),
        [WS_METHODS.localModelsStop]: (input) => localModels.stop(input),
        [WS_METHODS.localModelsSpeedTest]: (input) => localModels.speedTest(input),
        [WS_METHODS.localModelsStartOllama]: () => localModels.startOllama,
        [WS_METHODS.localModelsAdvice]: () => localModels.advice,
        [WS_METHODS.localModelsCompare]: (input) => localModels.compare(input),
        [WS_METHODS.localModelsComparePick]: (input) => localModels.comparePick(input),
        [WS_METHODS.localModelsTokenReport]: (input) => localModels.tokenReport(input),
        [WS_METHODS.localModelsDelete]: (input) => localModels.remove(input),
        [WS_METHODS.filesList]: (input) => attachmentArchive.list(input),
        [WS_METHODS.filesDelete]: (input) => attachmentArchive.remove(input),
        [WS_METHODS.subagentRunsList]: (input) => subagentRuns.list(input, usage.rateFor),
        [WS_METHODS.subagentRunsThreadCosts]: (input) =>
          subagentRuns.threadCosts(input, usage.rateFor),
        [WS_METHODS.taskBoardWorkspace]: (input) =>
          allTaskBoardProjects.pipe(
            Effect.flatMap((projects) => taskBoard.workspace(projects, input.workspaceId)),
            Effect.map((snapshot) =>
              input.threadId === undefined && input.projectId === undefined
                ? snapshot
                : {
                    member: snapshot.member,
                    aiosRoot: snapshot.aiosRoot,
                    aiosConnected: snapshot.aiosConnected,
                    checkedAt: snapshot.checkedAt,
                    ...(input.projectId === undefined
                      ? { projects: [], tasks: snapshot.tasks }
                      : onlyProjectCards(snapshot, input.projectId)),
                  },
            ),
            Effect.map((snapshot) =>
              input.threadId === undefined
                ? snapshot
                : { ...snapshot, tasks: onlyCardsLinkedTo(snapshot.tasks, input.threadId) },
            ),
            // Last, so the version names exactly what this request's filters leave.
            Effect.map((snapshot) => versionWorkspaceReply(input, snapshot)),
          ),
        [WS_METHODS.taskBoardCardUpdate]: (input) =>
          allTaskBoardProjects.pipe(
            Effect.flatMap((projects) => taskBoard.cardUpdate(input, projects)),
          ),
        [WS_METHODS.taskBoardDailyReview]: (input) =>
          allTaskBoardProjects.pipe(
            Effect.flatMap((projects) => readDailyReview(taskBoard, input, projects)),
          ),
        [WS_METHODS.taskBoardProofReopen]: (input) =>
          allTaskBoardProjects.pipe(
            Effect.flatMap((projects) => reopenProofClose(taskBoard, input, projects)),
          ),
        [WS_METHODS.taskBoardRequestAnswer]: (input) =>
          allTaskBoardProjects.pipe(
            Effect.flatMap((projects) => taskBoard.requestAnswer(input, projects)),
          ),
        [WS_METHODS.taskBoardApplyChangeSet]: (input) =>
          allTaskBoardProjects.pipe(
            Effect.flatMap((projects) => taskBoard.applyChangeSet(input, projects)),
          ),
        [WS_METHODS.taskBoardCapSet]: (input) =>
          allTaskBoardProjects.pipe(
            Effect.flatMap((projects) => taskBoard.capSet(projects, input)),
          ),
        [WS_METHODS.taskBoardViews]: (input) =>
          allTaskBoardProjects.pipe(
            Effect.flatMap((projects) => taskBoard.viewsList(projects, input)),
          ),
        [WS_METHODS.taskBoardProperties]: (input) =>
          allTaskBoardProjects.pipe(
            Effect.flatMap((projects) => taskBoard.propertiesList(projects, input.workspaceId)),
          ),
        [WS_METHODS.taskBoardPropertySet]: (input) =>
          allTaskBoardProjects.pipe(
            Effect.flatMap((projects) => taskBoard.propertySet(projects, input)),
          ),
        [WS_METHODS.taskBoardViewsSet]: (input) =>
          allTaskBoardProjects.pipe(
            Effect.flatMap((projects) => taskBoard.viewsSet(projects, input)),
          ),
        [WS_METHODS.aiosLimits]: (input) =>
          allTaskBoardProjects.pipe(
            Effect.flatMap((projects) => taskBoard.aiosLimits(projects, input.workspaceId)),
          ),
        [WS_METHODS.aiosLimitSet]: (input) =>
          allTaskBoardProjects.pipe(
            Effect.flatMap((projects) => taskBoard.aiosLimitSet(projects, input)),
          ),
        [WS_METHODS.voiceLimitGet]: () => taskBoard.voiceLimitGet(),
        [WS_METHODS.voiceLimitSet]: (input) => taskBoard.voiceLimitSet(input.seconds),
        [WS_METHODS.taskBoardCardCreate]: (input) =>
          allTaskBoardProjects.pipe(
            Effect.flatMap((projects) => taskBoard.cardCreate(input, projects)),
          ),
        [WS_METHODS.inboxDrop]: (input) =>
          allTaskBoardProjects.pipe(
            Effect.flatMap((projects) => taskBoard.inboxDrop(input, projects)),
          ),
        [WS_METHODS.inboxUndo]: (input) =>
          allTaskBoardProjects.pipe(
            Effect.flatMap((projects) => taskBoard.inboxUndo(input, projects)),
          ),
        [WS_METHODS.taskBoardHomeWeather]: (input) =>
          Effect.promise(() => homeWeather(input.place)),
        [WS_METHODS.taskBoardHomeNews]: () => Effect.promise(() => homeNews()),
        [WS_METHODS.tradingImports]: (input) =>
          allTaskBoardProjects.pipe(
            Effect.flatMap((projects) => taskBoard.aiosRoot(projects, input.workspaceId)),
            Effect.orElseSucceed(() => null),
            Effect.flatMap((root) => listTradingImports(root, tradingImports)),
          ),
        [WS_METHODS.tradingImport]: (input) =>
          allTaskBoardProjects.pipe(
            Effect.flatMap((projects) => taskBoard.aiosRoot(projects, input.workspaceId)),
            Effect.orElseSucceed(() => null),
            Effect.flatMap((root) =>
              importTradingExport(root, input, tradingImports).pipe(
                Effect.tap(() => (root === null ? Effect.void : crewSync.poke(root))),
              ),
            ),
          ),
        [WS_METHODS.tradingPackConsent]: (input) =>
          allTaskBoardProjects.pipe(
            Effect.flatMap((projects) => taskBoard.aiosRoot(projects, input.workspaceId)),
            Effect.orElseSucceed(() => null),
            Effect.flatMap(requireTradingRoot),
            Effect.flatMap((root) =>
              savePackConsent(root, { allow: input.allow, sha256: input.sha256 }),
            ),
          ),
        [WS_METHODS.tradingState]: (input) =>
          allTaskBoardProjects.pipe(
            Effect.flatMap((projects) => taskBoard.aiosRoot(projects, input.workspaceId)),
            Effect.orElseSucceed(() => null),
            Effect.flatMap(readTradingState),
          ),
        [WS_METHODS.tradingAppend]: (input) =>
          allTaskBoardProjects.pipe(
            Effect.flatMap((projects) => taskBoard.aiosRoot(projects, input.workspaceId)),
            Effect.orElseSucceed(() => null),
            Effect.flatMap((root) =>
              appendTradingEvents(root, input.events).pipe(
                Effect.tap(() => (root === null ? Effect.void : crewSync.poke(root))),
              ),
            ),
          ),
        [WS_METHODS.tradingSettingsSave]: (input) =>
          allTaskBoardProjects.pipe(
            Effect.flatMap((projects) => taskBoard.aiosRoot(projects, input.workspaceId)),
            Effect.orElseSucceed(() => null),
            Effect.flatMap(requireTradingRoot),
            Effect.flatMap((root) =>
              saveTradingSettings(root, {
                monthlyFeeCap: input.monthlyFeeCap,
                traderName: input.traderName,
                share: input.share,
                crewSync: input.crewSync,
              }).pipe(Effect.tap(() => crewSync.poke(root))),
            ),
          ),
        [WS_METHODS.tradingCrew]: (input) =>
          allTaskBoardProjects.pipe(
            Effect.flatMap((projects) => taskBoard.aiosRoot(projects, input.workspaceId)),
            Effect.orElseSucceed(() => null),
            Effect.flatMap(requireTradingRoot),
            Effect.tap((root) => crewSync.watch(root)),
            Effect.flatMap(crewResult),
          ),
        [WS_METHODS.tradingCrewSync]: (input) =>
          allTaskBoardProjects.pipe(
            Effect.flatMap((projects) => taskBoard.aiosRoot(projects, input.workspaceId)),
            Effect.orElseSucceed(() => null),
            Effect.flatMap(requireTradingRoot),
            Effect.flatMap(crewSync.syncNow),
          ),
        [WS_METHODS.tradingTradeAdd]: (input) =>
          allTaskBoardProjects.pipe(
            Effect.flatMap((projects) => taskBoard.aiosRoot(projects, input.workspaceId)),
            Effect.orElseSucceed(() => null),
            Effect.flatMap((root) => addManualTrade(root, input)),
          ),
        [WS_METHODS.tradingDayRead]: (input) =>
          allTaskBoardProjects.pipe(
            Effect.flatMap((projects) => taskBoard.aiosRoot(projects, input.workspaceId)),
            Effect.orElseSucceed(() => null),
            Effect.flatMap((root) => readDayNote(root, input)),
          ),
        [WS_METHODS.tradingDaySave]: (input) =>
          allTaskBoardProjects.pipe(
            Effect.flatMap((projects) => taskBoard.aiosRoot(projects, input.workspaceId)),
            Effect.orElseSucceed(() => null),
            Effect.flatMap((root) => saveDayNote(root, input)),
          ),
        [WS_METHODS.tradingScreenshotSave]: (input) =>
          allTaskBoardProjects.pipe(
            Effect.flatMap((projects) => taskBoard.aiosRoot(projects, input.workspaceId)),
            Effect.orElseSucceed(() => null),
            Effect.flatMap((root) => saveScreenshot(root, input)),
          ),
        [WS_METHODS.tradingScreenshotRead]: (input) =>
          allTaskBoardProjects.pipe(
            Effect.flatMap((projects) => taskBoard.aiosRoot(projects, input.workspaceId)),
            Effect.orElseSucceed(() => null),
            Effect.flatMap((root) => readScreenshot(root, input)),
          ),
        [WS_METHODS.tradingRiskRules]: (input) =>
          allTaskBoardProjects.pipe(
            Effect.flatMap((projects) => taskBoard.aiosRoot(projects, input.workspaceId)),
            Effect.orElseSucceed(() => null),
            Effect.flatMap(readTradingRiskRules),
          ),
        [WS_METHODS.tradingLibraryIndex]: (input) =>
          allTaskBoardProjects.pipe(
            Effect.flatMap((projects) => taskBoard.aiosRoot(projects, input.workspaceId)),
            Effect.orElseSucceed(() => null),
            Effect.flatMap(readLibraryIndex),
          ),
        [WS_METHODS.tradingLibraryPage]: (input) =>
          allTaskBoardProjects.pipe(
            Effect.flatMap((projects) => taskBoard.aiosRoot(projects, input.workspaceId)),
            Effect.orElseSucceed(() => null),
            Effect.flatMap((root) => readLibraryPage(root, input)),
          ),
        [WS_METHODS.tradingLibrarySearch]: (input) =>
          allTaskBoardProjects.pipe(
            Effect.flatMap((projects) => taskBoard.aiosRoot(projects, input.workspaceId)),
            Effect.orElseSucceed(() => null),
            Effect.flatMap((root) => searchLibrary(root, input)),
          ),
        [WS_METHODS.tradingResourceSave]: (input) =>
          allTaskBoardProjects.pipe(
            Effect.flatMap((projects) => taskBoard.aiosRoot(projects, input.workspaceId)),
            Effect.orElseSucceed(() => null),
            Effect.flatMap((root) => saveResource(root, input)),
          ),
        [WS_METHODS.tradingResourceList]: (input) =>
          allTaskBoardProjects.pipe(
            Effect.flatMap((projects) => taskBoard.aiosRoot(projects, input.workspaceId)),
            Effect.orElseSucceed(() => null),
            Effect.flatMap(listResources),
          ),
        [WS_METHODS.releaseStatusRuns]: () => Effect.promise(() => readReleaseStatus()),
        [WS_METHODS.gameModeStatus]: () => Effect.promise(() => readGameModeStatus()),
        [WS_METHODS.gameModeRun]: (input) => Effect.promise(() => runGameModeAction(input.action)),
        [WS_METHODS.layaUsage]: () => Effect.promise(() => readLayaUsage()),
        [WS_METHODS.calendarEvents]: (input) => calendar.events(input),
        [WS_METHODS.calendarTestLink]: (input) => calendar.testLink(input.url),
        [WS_METHODS.calendarAddLink]: (input) => calendar.addLink(input),
        [WS_METHODS.calendarRemove]: (input) => calendar.remove(input.id),
        [WS_METHODS.calendarGoogleSetClient]: (input) => calendar.googleSetClient(input),
        [WS_METHODS.calendarGoogleConnect]: () => calendar.googleConnect,
        [WS_METHODS.calendarGoogleSelect]: (input) => calendar.googleSelect(input.calendars),
        [WS_METHODS.mailMailboxes]: () => mail.mailboxes,
        [WS_METHODS.mailList]: (input) => mail.list(input),
        [WS_METHODS.mailThread]: (input) => mail.thread(input),
        [WS_METHODS.mailGoogleConnect]: () => mail.googleConnect,
        [WS_METHODS.mailCreateDraft]: (input) => mail.createDraft(input),
        [WS_METHODS.mailDiscardDraft]: (input) => mail.discardDraft(input),
        [WS_METHODS.mailSetAgentAccess]: (input) => mail.setAgentAccess(input),
        [WS_METHODS.mailRemoveMailbox]: (input) => mail.removeMailbox(input),
        [WS_METHODS.mailLabels]: (input) => mail.labels(input),
        [WS_METHODS.mailChange]: (input) => mail.change(input),
        [WS_METHODS.mailSend]: (input) => mail.send(input),
        [WS_METHODS.mailCreateLabel]: (input) => mail.createLabel(input),
        [WS_METHODS.mailCreateFilter]: (input) => mail.createFilter(input),
        [WS_METHODS.mailOriginal]: (input) => mail.original(input),
        [WS_METHODS.mailAttachment]: (input) => mail.attachment(input),
        [WS_METHODS.mailContacts]: (input) => mail.contacts(input),
        [WS_METHODS.mailAccountSettings]: (input) => mail.accountSettings(input),
        [WS_METHODS.mailSaveAccountSettings]: (input) => mail.saveAccountSettings(input),
        [WS_METHODS.ponytailUsage]: () =>
          Effect.gen(function* () {
            const now = yield* Clock.currentTimeMillis;
            // The app's own accounts, so the card follows each user's setup and not a folder scan.
            const instances = (yield* providerInstances.listInstances).filter((i) => i.enabled);
            const accounts = instances.map((instance) => {
              const driver = String(instance.driverKind);
              const key = instance.continuationIdentity.continuationKey;
              const homeOf = (prefix: string) =>
                key.startsWith(prefix) ? key.slice(prefix.length) : "";
              const claudeHome = homeOf("claude:home:");
              const plugin =
                driver === "claudeAgent"
                  ? isPonytailPluginEnabled(
                      claudeHome ? { CLAUDE_CONFIG_DIR: claudeHome } : undefined,
                    )
                    ? ("on" as const)
                    : ("off" as const)
                  : driver === "codex"
                    ? readCodexPonytailState(homeOf("codex:home:") || codexHomeOf(undefined))
                    : ("none" as const);
              return {
                id: String(instance.instanceId),
                name: instance.displayName ?? String(instance.instanceId),
                driver,
                plugin,
              };
            });
            const driverOf = (provider: string) =>
              String(
                instances.find((i) => String(i.instanceId) === provider)?.driverKind ?? provider,
              );
            const usage = yield* Effect.promise(() => readPonytailUsage(accounts));
            const iso = (ms: number) => DateTime.formatIso(DateTime.makeUnsafe(ms));
            const totals = (from: number, to?: number) =>
              readProviderTotals(sql, iso(from), to === undefined ? undefined : iso(to)).pipe(
                Effect.map((rows) => mergeByDriver(rows, driverOf)),
                Effect.orElseSucceed(() => []),
              );
            const day = 86_400_000;
            if (!usage.since)
              return { ...usage, providersBefore: [], providers: yield* totals(now - 30 * day) };
            // Split at the day the plugin started logging: the 30 days before it, then since.
            const deployedMs = DateTime.toEpochMillis(
              DateTime.makeUnsafe(`${usage.since}T00:00:00.000Z`),
            );
            const [providersBefore, providers] = yield* Effect.all([
              totals(deployedMs - 30 * day, deployedMs),
              totals(deployedMs),
            ]);
            return { ...usage, providersBefore, providers };
          }),
        [WS_METHODS.ponytailCodexHooks]: (input) =>
          Effect.gen(function* () {
            const instances = yield* providerInstances.listInstances;
            const instance = instances.find(
              (i) => String(i.instanceId) === input.instanceId && String(i.driverKind) === "codex",
            );
            const key = instance?.continuationIdentity.continuationKey ?? "";
            if (!key.startsWith("codex:home:")) {
              return { hooks: [], error: "That Codex account was not found." };
            }
            return yield* Effect.promise(() =>
              codexPonytailHooks({
                home: key.slice("codex:home:".length),
                cwd: config.cwd,
                approve: input.approve,
              }),
            );
          }),
        [WS_METHODS.taskBoardHome]: (input) =>
          allTaskBoardProjects.pipe(
            Effect.flatMap((projects) => taskBoard.home(projects, input.workspaceId)),
          ),
        [WS_METHODS.taskBoardHomePriorityToggle]: (input) =>
          allTaskBoardProjects.pipe(
            Effect.flatMap((projects) => taskBoard.homePriorityToggle(input, projects)),
          ),
        [WS_METHODS.aiosFolderList]: (input) =>
          allTaskBoardProjects.pipe(
            Effect.flatMap((projects) => taskBoard.folderList(projects, input)),
          ),
        [WS_METHODS.aiosUsageShape]: (input) =>
          allTaskBoardProjects.pipe(
            Effect.orElseSucceed(() => []),
            Effect.flatMap((projects) => taskBoard.usageShape(projects, input.workspaceId)),
          ),
        [WS_METHODS.aiosDirection]: (input) =>
          allTaskBoardProjects.pipe(
            Effect.flatMap((projects) => taskBoard.direction(projects, input.workspaceId)),
          ),
        [WS_METHODS.workspacePackWidgets]: (input) =>
          allTaskBoardProjects.pipe(
            Effect.orElseSucceed(() => []),
            Effect.flatMap((projects) =>
              taskBoard.workspacePackWidgets(projects, input.workspaceId),
            ),
          ),
        [WS_METHODS.workspacePackOrg]: (input) =>
          allTaskBoardProjects.pipe(
            Effect.orElseSucceed(() => []),
            Effect.flatMap((projects) => taskBoard.workspacePackOrg(projects, input.workspaceId)),
          ),
        [WS_METHODS.workspacePackOrgChange]: (input) =>
          allTaskBoardProjects.pipe(
            Effect.orElseSucceed(() => []),
            Effect.flatMap((projects) => taskBoard.workspacePackOrgChange(projects, input)),
          ),
        [WS_METHODS.workspacePackOrgDecide]: (input) =>
          allTaskBoardProjects.pipe(
            Effect.orElseSucceed(() => []),
            Effect.flatMap((projects) => taskBoard.workspacePackOrgDecide(projects, input)),
          ),
        [WS_METHODS.aiosWorkspacesList]: () =>
          allTaskBoardProjects.pipe(Effect.flatMap(taskBoard.workspaces)),
        [WS_METHODS.aiosWorkspacesInit]: (input) =>
          allTaskBoardProjects.pipe(
            Effect.flatMap((projects) => taskBoard.workspaceInit(input, projects)),
          ),
        [WS_METHODS.aiosProjectsScaffold]: (input) =>
          allTaskBoardProjects.pipe(
            Effect.flatMap((projects) => taskBoard.projectScaffold(input, projects)),
          ),
        [WS_METHODS.aiosWorkspaceHiddenProjectsSet]: (input) =>
          allTaskBoardProjects.pipe(
            Effect.flatMap((projects) => taskBoard.hiddenProjectsSet(projects, input)),
          ),
        [WS_METHODS.teachStatusSync]: (input) => syncTeachStatus(input),
        [WS_METHODS.aiosWorkspacePicturesList]: () => WorkspacePictures.listWorkspacePictures(),
        [WS_METHODS.aiosWorkspacePictureSet]: (input) =>
          WorkspacePictures.setWorkspacePicture(input),
        [WS_METHODS.aiosWorkspacePictureRemove]: (input) =>
          WorkspacePictures.removeWorkspacePicture(input),
        [WS_METHODS.areaSyncJoin]: (input) =>
          allTaskBoardProjects.pipe(Effect.flatMap((projects) => areaSync.join(projects, input))),
        [WS_METHODS.areaSyncSync]: (input) =>
          allTaskBoardProjects.pipe(Effect.flatMap((projects) => areaSync.sync(projects, input))),
        [WS_METHODS.areaSyncStatus]: (input) =>
          allTaskBoardProjects.pipe(Effect.flatMap((projects) => areaSync.status(projects, input))),
        [WS_METHODS.taskBoardAiosDetect]: (input) =>
          allTaskBoardProjects.pipe(
            Effect.flatMap((projects) => taskBoard.aiosDetect(input, projects)),
          ),
        [WS_METHODS.taskBoardAiosConfirm]: (input) =>
          allTaskBoardProjects.pipe(
            Effect.flatMap((projects) => taskBoard.aiosConfirm(input, projects)),
          ),
        [WS_METHODS.taskBoardShare]: (input) =>
          withTaskBoardProject(input.projectId, (project) => taskBoard.share(project, input)),
        [WS_METHODS.hardwareGetInventory]: (input) =>
          hardwareWatch.inventory(input.refresh === true),
        [WS_METHODS.hardwareGetHistory]: (input) => hardwareWatch.history(input.range),
        [WS_METHODS.hardwareGetLimits]: (_input) =>
          Effect.map(hardwareWatch.limits, (limits) => ({ limits })),
        [WS_METHODS.hardwareSetLimit]: (input) =>
          Effect.map(hardwareWatch.setLimit(input), (limits) => ({ limits })),
        [WS_METHODS.hardwareAcknowledgeAlert]: (input) => hardwareWatch.acknowledge(input),
        [WS_METHODS.hardwareSetDeepSensors]: (input) => hardwareWatch.setDeepSensors(input.enabled),
        [WS_METHODS.hardwarePrepareAgent]: (input) => systemCare.prepareAgent(input),
        [WS_METHODS.hardwareGetStatus]: (_input) => systemCare.status,
        [WS_METHODS.projectsPromptCandidates]: (input) => promptPrediction.candidates(input.cwd),
        [WS_METHODS.projectsPredictPrompt]: (input) => promptSuggestion.predict(input),
        [WS_METHODS.projectsPickSkills]: (input) => skillPick.pick(input),
        [WS_METHODS.projectsCancelPromptPrediction]: (input) =>
          promptSuggestion.cancel(input.sessionId),
        [WS_METHODS.projectsDraftSkill]: Effect.fn("ws.projects.draftSkill")(function* (input) {
          const settings = yield* serverSettings.getSettings.pipe(
            Effect.mapError(() => new SkillCreateError({ message: "Settings could not be read." })),
          );
          const generation = skillTextGeneration;
          if (!generation.draftSkill) {
            return yield* new SkillCreateError({ message: "This build cannot draft skills." });
          }
          return yield* generation
            .draftSkill({
              cwd: input.cwd,
              request: input.request,
              currentDraft: input.currentDraft,
              modelSelection: settings.textGenerationModelSelection,
            })
            .pipe(
              Effect.mapError(
                (error) =>
                  new SkillCreateError({
                    message: `The draft failed: ${error.detail}. Try again, or write it yourself.`,
                  }),
              ),
            );
        }),
        [WS_METHODS.projectsSaveSkill]: Effect.fn("ws.projects.saveSkill")(function* (input) {
          const providers = yield* providerRegistry.getProviders;
          if (input.scope === "project") {
            const projects = yield* allTaskBoardProjects.pipe(Effect.orElseSucceed(() => []));
            const { workspaces } = yield* taskBoard.workspaces(projects);
            const roots = [
              ...projects.map((project) => project.workspaceRoot),
              ...workspaces.map((workspace) => workspace.root),
            ];
            if (!isSkillRoot(input.cwd, roots, [])) {
              return yield* new SkillCreateError({
                message: "Open a project to save a project skill.",
              });
            }
          }
          const folders = skillSaveFolders({
            scope: input.scope,
            cwd: input.cwd,
            home: hostEnvironment.HOME?.trim() || hostEnvironment.USERPROFILE?.trim() || "",
            env: hostEnvironment,
            providers,
          });
          const result = yield* Effect.tryPromise(() => writeSkill(folders, input.skill)).pipe(
            Effect.mapError(
              (cause) =>
                new SkillCreateError({
                  message: `The skill was not saved: ${cause.cause instanceof Error ? cause.cause.message : String(cause.cause)}`,
                }),
            ),
          );
          if ("problem" in result) return yield* new SkillCreateError({ message: result.problem });
          // The skill lists come from the engines; refresh them so the new skill shows.
          yield* providerRegistry.refresh().pipe(Effect.forkDetach);
          return { paths: result.paths };
        }),
        [WS_METHODS.projectsReadSkill]: Effect.fn("ws.projects.readSkill")(function* (input) {
          const { skill } = input;
          const empty = { text: null, library: null, needs: [], missing: {} };
          // Only a listed skill, under a known root, may be read; anything else gets an empty page.
          const providers = yield* providerRegistry.getProviders;
          const listed = providers.flatMap((provider) => [
            ...provider.skills,
            ...(provider.workspaceSnapshots ?? []).flatMap((snapshot) => snapshot.skills),
          ]);
          if (skill && !isListedSkillFile(skill.path, listed)) return empty;
          const projects = yield* allTaskBoardProjects.pipe(Effect.orElseSucceed(() => []));
          const { workspaces } = yield* taskBoard.workspaces(projects);
          const roots = [
            ...projects.map((project) => project.workspaceRoot),
            ...workspaces.map((workspace) => workspace.root),
          ];
          if (!isSkillRoot(input.cwd, roots, listed)) return empty;
          const detail = yield* Effect.tryPromise(() => readSkillDetail(input.cwd, skill)).pipe(
            Effect.orElseSucceed(() => ({ text: null, library: null, needs: [], missing: {} })),
          );
          const sourceDir = yield* coreSkillsDir;
          if (sourceDir === null) return detail;
          if (skill) {
            const update = yield* readCoreSkillUpdate({ sourceDir, skillFile: skill.path }).pipe(
              Effect.orElseSucceed(() => null),
            );
            return {
              ...detail,
              core: update
                ? { kind: update.kind, text: update.coreText, hash: update.coreHash }
                : null,
            };
          }
          const named = new Map(listed.map((entry) => [entry.path, entry.name] as const));
          const found = yield* Effect.forEach(
            [...named],
            ([skillFile, name]) =>
              readCoreSkillUpdate({ sourceDir, skillFile }).pipe(
                Effect.map((update) =>
                  update?.kind === "update" ? ([name, update.coreHash] as const) : null,
                ),
                Effect.orElseSucceed(() => null),
              ),
            { concurrency: 8 },
          );
          return {
            ...detail,
            updates: Object.fromEntries(found.filter((entry) => entry !== null)),
          };
        }),
        [WS_METHODS.projectsTakeCoreSkill]: Effect.fn("ws.projects.takeCoreSkill")(
          function* (input) {
            const providers = yield* providerRegistry.getProviders;
            const listed = providers.flatMap((provider) => [
              ...provider.skills,
              ...(provider.workspaceSnapshots ?? []).flatMap((snapshot) => snapshot.skills),
            ]);
            const sourceDir = yield* coreSkillsDir;
            if (sourceDir === null || !isListedSkillFile(input.skill.path, listed)) {
              return yield* new InstructionFileError({ message: "This skill cannot be updated." });
            }
            const backup = yield* takeCoreSkill({ sourceDir, skillFile: input.skill.path }).pipe(
              Effect.mapError(
                (cause) =>
                  new InstructionFileError({ message: "The skill was not updated.", cause }),
              ),
            );
            return { backup };
          },
        ),
        [WS_METHODS.projectsReadFile]: (input) =>
          workspaceFileSystem.readFile(input).pipe(
            Effect.mapError(
              (cause) =>
                new ProjectReadFileError({
                  ...input,
                  ...projectFileFailureContext(cause),
                  cause,
                }),
            ),
          ),
        [WS_METHODS.projectsWriteFile]: (input) =>
          workspaceFileSystem.writeFile(input).pipe(
            Effect.mapError(
              (cause) =>
                new ProjectWriteFileError({
                  cwd: input.cwd,
                  relativePath: input.relativePath,
                  ...projectFileFailureContext(cause),
                  cause,
                }),
            ),
          ),
        [WS_METHODS.projectsRenameFile]: (input) =>
          workspaceFileSystem.renameFile(input).pipe(
            Effect.mapError(
              (cause) =>
                new ProjectWriteFileError({
                  cwd: input.cwd,
                  relativePath: input.relativePath,
                  ...projectFileFailureContext(cause),
                  cause,
                }),
            ),
          ),
        [WS_METHODS.projectsMutate]: (mutation) =>
          startup.enqueueCommand(mutateProject(mutation)).pipe(
            Effect.mapError(
              (cause) =>
                new ProjectMutationError({
                  commandId: mutation.commandId,
                  message: describeProjectMutationFailure(cause),
                  cause,
                }),
            ),
          ),
        [WS_METHODS.shellOpenInEditor]: (input) => externalLauncher.launchEditor(input),
        [WS_METHODS.filesystemGetMetadata]: (input) => workspaceFileSystem.getMetadata(input),
        [WS_METHODS.filesystemBrowse]: (input) =>
          workspaceEntries.browse(input).pipe(
            Effect.mapError(
              (cause) =>
                new FilesystemBrowseError({
                  ...input,
                  ...filesystemBrowseFailureContext(cause),
                  cause,
                }),
            ),
          ),
        [WS_METHODS.threadSweepRun]: (input) => threadSweep(input),
        [WS_METHODS.threadSweepHandoff]: (input) => threadHandoff(input),
        [WS_METHODS.layaSetup]: (input) =>
          Effect.promise(async () => {
            if (input.action === "wire") {
              return wireLayaProject({
                projectPath: input.projectPath ?? "",
                confirmed: input.confirmed === true,
              });
            }
            if (input.action === "install") {
              return startLayaInstall({ installPackages: input.installPackages === true });
            }
            return layaStatus();
          }),
        [WS_METHODS.filesystemInspectFolder]: (input) =>
          workspaceEntries.inspectFolder(input).pipe(
            Effect.mapError(
              (cause) =>
                new FilesystemBrowseError({
                  partialPath: input.path,
                  ...filesystemBrowseFailureContext(cause),
                  cause,
                }),
            ),
          ),
        [WS_METHODS.attachmentsCreateUploadUrl]: (input) => issueAttachmentUploadUrl(input),
        [WS_METHODS.attachmentsDelete]: (input) => deletePendingAttachment(input.attachmentId),
        [WS_METHODS.agentSessionsScan]: () => agentSessionScanner.scan,
        [WS_METHODS.agentSessionsImport]: (input) =>
          agentSessionImporter.importRecentAgentThreads(input),
        [WS_METHODS.assetsCreateUrl]:
          /* Request instrumentation already owns the span; keep this helper in that context. */
          Effect.fnUntraced(function* (input) {
            const path = yield* Path.Path;
            if (
              input.resource._tag === "attachment" ||
              input.resource._tag === "native-app-icon" ||
              input.resource._tag === "tool-output-image" ||
              input.resource._tag === "github-media" ||
              (input.resource._tag === "media-file" && path.isAbsolute(input.resource.path))
            ) {
              return yield* issueAssetUrl({ resource: input.resource });
            }
            if (input.resource._tag === "draft-workspace-file") {
              return yield* issueAssetUrl({
                resource: input.resource,
                workspaceRoot: input.resource.cwd,
              });
            }
            if (input.resource._tag === "project-favicon") {
              const { cwd, path: iconPath = null } = input.resource;
              // Projects can share a folder, so the hint picks the one whose icon this is.
              const project = yield* projectStore.list().pipe(
                Effect.map((rows) => {
                  const inFolder = rows.filter((row) => row.workspaceRoot === cwd);
                  return Option.fromUndefinedOr(
                    inFolder.find((row) => row.faviconPath === iconPath) ?? inFolder[0],
                  );
                }),
                Effect.mapError(
                  (cause) =>
                    new AssetWorkspaceContextResolutionError({
                      resource: input.resource,
                      cause,
                    }),
                ),
              );
              if (Option.isNone(project)) {
                return yield* new AssetWorkspaceContextNotFoundError({
                  resource: input.resource,
                });
              }
              // A cloned project exists before its files do. Clients ask again
              // when the clone lands (see createProjectFaviconUrlAtomFamily).
              const clone = yield* projectCloneTracker.get(project.value.projectId);
              return yield* issueAssetUrl({
                resource: input.resource,
                ...(project.value.faviconPath
                  ? { projectFaviconPath: project.value.faviconPath }
                  : {}),
                ...(clone !== null && clone.destinationPath === project.value.workspaceRoot
                  ? { projectCheckout: clone.phase === "done" ? "cloned" : "pending" }
                  : {}),
              });
            }
            const thread = yield* threadManagement
              .getThreadRecords(input.resource.threadId, [])
              .pipe(
                Effect.mapError(
                  (cause) =>
                    new AssetWorkspaceContextResolutionError({
                      resource: input.resource,
                      cause,
                    }),
                ),
              );
            const project = yield* projectService.getById(thread.thread.projectId).pipe(
              Effect.mapError(
                (cause) =>
                  new AssetWorkspaceContextResolutionError({
                    resource: input.resource,
                    cause,
                  }),
              ),
            );
            if (Option.isNone(project)) {
              return yield* new AssetWorkspaceContextNotFoundError({
                resource: input.resource,
              });
            }
            return yield* issueAssetUrl({
              resource: input.resource,
              workspaceRoot: thread.thread.worktreePath ?? project.value.workspaceRoot,
            });
          }),
        [WS_METHODS.assetsPersistChatAttachments]: (input) =>
          persistChatAttachments(input).pipe(Effect.map((attachments) => ({ attachments }))),
        [WS_METHODS.subscribeVcsStatus]: (input) => vcsStatusBroadcaster.streamStatus(input),
        [WS_METHODS.subscribeWorktreeSetup]: (input) => worktreeSetupTracker.stream(input.threadId),
        [WS_METHODS.worktreeSetupCancel]: (input) =>
          worktreeSetupTracker
            .cancel(input.threadId)
            .pipe(Effect.map((cancelled) => ({ cancelled }))),
        [WS_METHODS.vcsRefreshStatus]: (input) => vcsStatusBroadcaster.refreshStatus(input.cwd),
        [WS_METHODS.vcsPull]: (input) =>
          gitWorkflow.pullCurrentBranch(input.cwd).pipe(
            Effect.matchCauseEffect({
              onFailure: (cause) => Effect.failCause(cause),
              onSuccess: (result) =>
                refreshGitStatus(input.cwd).pipe(Effect.ignore({ log: true }), Effect.as(result)),
            }),
          ),
        [WS_METHODS.gitRunStackedAction]: (input) =>
          Stream.callback<GitActionProgressEvent, GitManagerServiceError>((queue) =>
            gitWorkflow
              .runStackedAction(input, {
                actionId: input.actionId,
                progressReporter: {
                  publish: (event) => Queue.offer(queue, event).pipe(Effect.asVoid),
                },
              })
              .pipe(
                Effect.matchCauseEffect({
                  onFailure: (cause) => Queue.failCause(queue, cause),
                  onSuccess: (result) =>
                    (input.threadId === undefined
                      ? Effect.void
                      : linkCreatedPullRequest({
                          threadId: input.threadId,
                          result,
                          commandId: serverCommandId("pr-created-link"),
                        }).pipe(
                          Effect.provideService(Orchestrator.OrchestratorV2, orchestrationEngine),
                          Effect.provideService(ProjectService.ProjectService, projectService),
                        )
                    ).pipe(
                      Effect.andThen(
                        refreshPushedPullRequests(input, result).pipe(
                          Effect.provideService(Orchestrator.OrchestratorV2, orchestrationEngine),
                          Effect.provideService(ProjectStore.ProjectStoreV2, projectStore),
                          Effect.provideService(
                            PullRequestService.PullRequestService,
                            pullRequests,
                          ),
                        ),
                      ),
                      Effect.andThen(refreshGitStatus(input.cwd)),
                      Effect.andThen(Queue.end(queue).pipe(Effect.asVoid)),
                    ),
                }),
              ),
          ),
        [WS_METHODS.gitResolvePullRequest]: (input) => gitWorkflow.resolvePullRequest(input),
        [WS_METHODS.gitPreparePullRequestThread]: (input) =>
          gitWorkflow
            .preparePullRequestThread(input)
            .pipe(Effect.tap(() => refreshGitStatus(input.cwd))),
        [WS_METHODS.vcsListRefs]: (input) => gitWorkflow.listRefs(input),
        [WS_METHODS.vcsCreateWorktree]: (input) =>
          gitWorkflow.createWorktree(input).pipe(Effect.tap(() => refreshGitStatus(input.cwd))),
        [WS_METHODS.vcsRemoveWorktree]: (input) =>
          gitWorkflow.removeWorktree(input).pipe(Effect.tap(() => refreshGitStatus(input.cwd))),
        [WS_METHODS.vcsCreateRef]: (input) =>
          gitWorkflow.createRef(input).pipe(Effect.tap(() => refreshGitStatus(input.cwd))),
        [WS_METHODS.vcsSwitchRef]: (input) =>
          gitWorkflow.switchRef(input).pipe(Effect.tap(() => refreshGitStatus(input.cwd))),
        [WS_METHODS.vcsInit]: (input) =>
          vcsProvisioning.initRepository(input).pipe(Effect.tap(() => refreshGitStatus(input.cwd))),
        [WS_METHODS.reviewGetDiffPreview]: (input) => review.getDiffPreview(input),
        [WS_METHODS.reviewGetDiffFileContents]: (input) => review.getDiffFileContents(input),
        [WS_METHODS.terminalOpen]: (input) => terminalManager.open(input),
        [WS_METHODS.terminalAttach]: (input) =>
          terminalOutputStream(
            (listener, registerCleanup) =>
              terminalManager.attachStream(input, listener, registerCleanup),
            (listener, registerCleanup) =>
              terminalManager.resyncStream(input, listener, registerCleanup),
          ),
        [WS_METHODS.terminalWrite]: (input) => terminalManager.write(input),
        [WS_METHODS.terminalResize]: (input) => terminalManager.resize(input),
        [WS_METHODS.terminalClear]: (input) => terminalManager.clear(input),
        [WS_METHODS.terminalRestart]: (input) => terminalManager.restart(input),
        [WS_METHODS.terminalClose]: (input) => terminalManager.close(input),
        [WS_METHODS.terminalObserve]: (input) =>
          terminalOutputStream(
            (listener, registerCleanup) =>
              terminalManager.observeStream(input, listener, registerCleanup),
            (listener, registerCleanup) =>
              terminalManager.resyncStream(input, listener, registerCleanup),
          ),
        [WS_METHODS.subscribeTerminalEvents]: (_input) =>
          terminalOutputStream(terminalManager.subscribe),
        [WS_METHODS.subscribeTerminalMetadata]: (_input) =>
          Stream.callback<TerminalMetadataStreamEvent>((queue) =>
            Effect.acquireRelease(
              terminalManager.subscribeMetadata((event) => Queue.offer(queue, event)),
              (unsubscribe) => Effect.sync(unsubscribe),
            ),
          ),
        [WS_METHODS.previewOpen]: (input) =>
          Effect.gen(function* () {
            if (input.profileId === "leonidas-shared-browser")
              yield* serverBrowser.checkSharedBrowser();
            return yield* previewManager.open(input);
          }),
        [WS_METHODS.previewNavigate]: (input) => previewManager.navigate(input),
        [WS_METHODS.previewResize]: (input) => previewManager.resize(input),
        [WS_METHODS.previewAdjust]: (input) => previewManager.adjust(input),
        [WS_METHODS.previewRefresh]: (input) => previewManager.refresh(input),
        [WS_METHODS.previewClose]: (input) => previewManager.close(input),
        [WS_METHODS.previewList]: (input) => previewManager.list(input),
        [WS_METHODS.previewClearProfile]: (input) => serverBrowser.clearProfile(input.profileId),
        [WS_METHODS.previewReportProfiles]: (input) => serverBrowser.reportProfiles(input),
        [WS_METHODS.previewReportStatus]: (input) => previewManager.reportStatus(input),
        [WS_METHODS.subscribePreviewEvents]: (_input) => previewManager.events,
        [WS_METHODS.localVmList]: () => localVmService.list,
        [WS_METHODS.scribeGetStatus]: () => scribeStatus.get,
        [WS_METHODS.scribeStart]: (input) => scribeEngine.start(input),
        [WS_METHODS.scribeStop]: (input) => scribeEngine.stop(input),
        [WS_METHODS.scribeSetCapture]: (input) => scribeEngine.setCapture(input),
        [WS_METHODS.scribeRetry]: () => scribeEngine.retry,
        [WS_METHODS.scribeListRewritePresets]: () => scribeEngine.listRewritePresets,
        [WS_METHODS.scribeRewriteText]: (input) => scribeEngine.rewriteText(input),
        [WS_METHODS.voiceLogMemoryReview]: () => voiceLogMemory.review,
        [WS_METHODS.voiceLogMemoryApprove]: (input) => voiceLogMemory.approve(input),
        [WS_METHODS.scribeListHistory]: (input) => scribeEngine.listHistory(input),
        [WS_METHODS.scribeDeleteHistory]: (input) => scribeEngine.deleteHistory(input),
        [WS_METHODS.scribeMeetings]: (input) => scribeEngine.meetings(input),
        [WS_METHODS.scribeMeetingsDiscord]: (input) => scribeEngine.meetingsDiscord(input),
        [WS_METHODS.scribeGetInsights]: (input) => scribeStats.getInsights(input),
        [WS_METHODS.scribeGetGoals]: (input) => scribeStats.getGoals(input),
        [WS_METHODS.scribeGetDictionary]: () => scribeEngine.getDictionary,
        [WS_METHODS.scribePutDictionary]: (input) => scribeEngine.putDictionary(input),
        [WS_METHODS.scribeListSuggestions]: () => scribeEngine.listSuggestions,
        [WS_METHODS.scribeRejectSuggestion]: (input) => scribeEngine.rejectSuggestion(input),
        [WS_METHODS.scribeGetSettings]: () => scribeEngine.getSettings,
        [WS_METHODS.scribePatchSettings]: (input) => scribeEngine.patchSettings(input),
        [WS_METHODS.scribeListDevices]: () => scribeEngine.listDevices,
        [WS_METHODS.scribeGetGroqKey]: () =>
          voiceKeys.get.pipe(
            Effect.mapError(() => new ScribeEngineError({ reason: "store_error" })),
            Effect.flatMap(
              Option.match({
                onNone: () => Effect.fail(new ScribeEngineError({ reason: "not_found" })),
                onSome: (key) => Effect.succeed({ key }),
              }),
            ),
          ),
        [WS_METHODS.scribeSetGroqKey]: (input) => Effect.as(scribeEngine.setGroqKey(input), {}),
        [WS_METHODS.scribeClearGroqKey]: () => Effect.as(scribeEngine.clearGroqKey, {}),
        [WS_METHODS.scribeSubscribeEvents]: () =>
          Stream.merge(
            scribeEngine.events,
            scribeSupervisor.changes.pipe(
              Stream.map((process) => ({ type: "process" as const, process })),
            ),
          ),
        [WS_METHODS.voiceGetStatus]: () => voice.status,
        [WS_METHODS.voiceSetGroqKey]: (input) => voice.setGroqKey(input.key),
        [WS_METHODS.voiceClearGroqKey]: () => voice.clearGroqKey,
        [WS_METHODS.voiceTranscribe]: (input) => voice.transcribe(input),
        [WS_METHODS.localVmConnect]: (input) => localVmService.connect(input),
        [WS_METHODS.localVmPause]: (input) => localVmService.pause(input),
        [WS_METHODS.localVmRelease]: (input) => localVmService.release(input),
        [WS_METHODS.localVmScreenshot]: (input) => localVmService.screenshot(input),
        [WS_METHODS.localVmInput]: (input) => localVmService.input(input),
        [WS_METHODS.deviceConfigure]: (input) => deviceService.configure(input),
        [WS_METHODS.deviceTestHost]: (input) => deviceService.testHost(input),
        [WS_METHODS.deviceEasAccount]: (input) => deviceService.easAccount(input),
        [WS_METHODS.deviceList]: (input) =>
          input.inspectOnly && !input.updateTool
            ? deviceService.inspect
            : authorizeEffect(
                requiredScopeForDeviceList(input),
                input.updateTool
                  ? deviceService.updateTool(input.updateTool)
                  : input.retryHostId
                    ? deviceService.retryHost(input.retryHostId)
                    : deviceService.list,
              ),
        [WS_METHODS.deviceOpen]: (input) =>
          threadWorkspaceRoot(input.threadId).pipe(
            Effect.flatMap((workspaceRoot) => deviceService.open(input, { workspaceRoot })),
          ),
        [WS_METHODS.deviceClose]: (input) => deviceService.close(input),
        [WS_METHODS.deviceShutdown]: (input) => deviceService.shutdown(input),
        [WS_METHODS.deviceDetail]: (input) => deviceService.detail(input),
        [WS_METHODS.deviceAction]: (input) => deviceService.action(input),
        [WS_METHODS.subscribeDeviceState]: (_input) => DeviceService.stateStream(deviceService),
        [WS_METHODS.previewStopLocalServer]: (input) => portDiscovery.stopServer(input),
        [WS_METHODS.subscribeDiscoveredLocalServers]: (input) =>
          Stream.callback<DiscoveredLocalServerList>((queue) =>
            Effect.gen(function* () {
              const configuredUrls = input.configuredUrls ?? [];
              yield* portDiscovery.retain;
              const initial = yield* portDiscovery.scan(configuredUrls);
              const initialScannedAt = DateTime.formatIso(yield* DateTime.now);
              yield* Queue.offer(queue, {
                servers: initial,
                scannedAt: initialScannedAt,
                configuredUrlProbing: true,
              });
              yield* portDiscovery.subscribe(
                { configuredUrls, initialSnapshot: initial },
                (servers) =>
                  Effect.gen(function* () {
                    const scannedAt = DateTime.formatIso(yield* DateTime.now);
                    yield* Queue.offer(queue, {
                      servers,
                      scannedAt,
                      configuredUrlProbing: true,
                    });
                  }),
              );
            }),
          ),
        [WS_METHODS.subscribeServerConfig]: (input) =>
          Stream.unwrap(
            Effect.gen(function* () {
              const usageLimitsCommand = input.usageLimitsCommand === true;
              // Buffer changes through discovery and the initial snapshot's RPC ACK wait.
              const keybindingsChanges = yield* keybindings.subscribeChanges;
              const settingsChanges = yield* serverSettings.subscribeChanges;
              const config = yield* loadServerConfig({ usageLimitsCommand });
              const initialProviders = stripHeavyProviderStartupMetadata(config.providers);
              const hasDeferredProviderMetadata = initialProviders !== config.providers;
              const fullProviderMetadataHash = hasDeferredProviderMetadata
                ? hashServerProviderMetadata(config.providers)
                : undefined;
              const providersMetadataUnchanged =
                hasDeferredProviderMetadata &&
                input.knownProviderMetadataHash !== undefined &&
                fullProviderMetadataHash !== undefined &&
                input.knownProviderMetadataHash === fullProviderMetadataHash;
              const canCarryUnchangedProviderMetadata =
                input.carryUnchangedProviderMetadata === true;
              let lastSentProviderMetadataHash = providersMetadataUnchanged
                ? fullProviderMetadataHash
                : undefined;
              const initialSnapshotConfig = hasDeferredProviderMetadata
                ? { ...config, providers: initialProviders }
                : config;
              const keybindingsUpdates = keybindingsChanges.pipe(
                Stream.map((event) => ({
                  version: 1 as const,
                  type: "keybindingsUpdated" as const,
                  payload: {
                    keybindings: event.keybindings,
                    issues: event.issues,
                  },
                })),
              );
              const providerStatuses = Stream.zipLatestWith(
                // The registry stream carries changes only. Seed it with the current
                // providers so a source refresh that lands before any provider change
                // still pairs up and reaches the client.
                Stream.concat(
                  Stream.fromEffect(
                    hasDeferredProviderMetadata && !providersMetadataUnchanged
                      ? Effect.sleep(Duration.millis(INITIAL_PROVIDER_METADATA_DELAY_MS)).pipe(
                          Effect.andThen(providerRegistry.getProviders),
                        )
                      : providerRegistry.getProviders,
                  ),
                  providerRegistry.streamChanges,
                ),
                usageLimitSources.streamChanges.pipe(
                  Stream.changesWith(
                    usageLimitsCommand ? sameUsageLimitCommandCoverage : () => true,
                  ),
                ),
                (providers, sources) =>
                  usageLimitsCommand ? withUsageLimitsCommands(providers, sources) : providers,
              ).pipe(
                // Both sides replay their current value, so the first pairing normally
                // repeats the snapshot the client already holds. Compare against that
                // snapshot rather than dropping blindly: a refresh that landed between
                // the snapshot and the subscription still goes out.
                (updates) =>
                  Stream.concat(
                    rpcInitialItems([
                      providersMetadataUnchanged ? config.providers : initialProviders,
                    ]),
                    updates,
                  ),
                Stream.changesWith(
                  (previous, next) => JSON.stringify(previous) === JSON.stringify(next),
                ),
                Stream.drop(1),
                // Debounce before the hash check: it must only remember metadata
                // that is really sent, or a dropped update leaves the client stale.
                Stream.debounce(Duration.millis(PROVIDER_STATUS_DEBOUNCE_MS)),
                Stream.map((providers) => {
                  const nextHash = hashServerProviderMetadata(providers);
                  if (
                    canCarryUnchangedProviderMetadata &&
                    nextHash !== undefined &&
                    nextHash === lastSentProviderMetadataHash
                  ) {
                    return {
                      version: 1 as const,
                      type: "providerStatuses" as const,
                      payload: { providers: stripHeavyProviderStartupMetadata(providers) },
                      providersMetadataUnchanged: true as const,
                    };
                  }
                  lastSentProviderMetadataHash = nextHash;
                  return {
                    version: 1 as const,
                    type: "providerStatuses" as const,
                    payload: { providers },
                  };
                }),
              );
              // Gated on the subscriber's capability flag because an
              // already-shipped client decodes this stream against the old
              // event union and its whole config subscription dies on an
              // unknown member.
              const environmentThemeUpdates =
                input.environmentThemes === true
                  ? environmentTheme.streamChanges.pipe(
                      Stream.map((themes) => ({
                        version: 1 as const,
                        type: "environmentThemesUpdated" as const,
                        payload: { themes },
                      })),
                    )
                  : Stream.empty;
              const usageLimitSourceUpdates =
                input.usageLimitSources === true
                  ? usageLimitSources.streamChanges.pipe(
                      Stream.map((sources) => ({
                        version: 1 as const,
                        type: "usageLimitSourcesUpdated" as const,
                        payload: { sources },
                      })),
                    )
                  : Stream.empty;
              const settingsUpdates = settingsChanges.pipe(
                Stream.map((settings) => ServerSettings.redactServerSettingsForClient(settings)),
                Stream.map((settings) => ({
                  version: 1 as const,
                  type: "settingsUpdated" as const,
                  payload: { settings },
                })),
              );

              const liveUpdates = Stream.merge(
                keybindingsUpdates,
                Stream.merge(
                  providerStatuses,
                  Stream.merge(
                    settingsUpdates,
                    Stream.merge(environmentThemeUpdates, usageLimitSourceUpdates),
                  ),
                ),
              );

              return Stream.concat(
                rpcInitialItems([
                  {
                    version: 1 as const,
                    type: "snapshot" as const,
                    config: initialSnapshotConfig,
                    ...(providersMetadataUnchanged ? { providersMetadataUnchanged: true } : {}),
                  },
                ]),
                withLateEditorConfig(config, liveUpdates, externalLauncher),
              );
            }),
          ),
        [WS_METHODS.subscribeServerLifecycle]: (_input) =>
          Stream.unwrap(
            Effect.gen(function* () {
              const liveBuffer = yield* Queue.unbounded<ServerLifecycleStreamEvent>();
              yield* Effect.forkScoped(
                lifecycleEvents.stream.pipe(
                  Stream.runForEach((event) => Queue.offer(liveBuffer, event)),
                ),
                { startImmediately: true },
              );
              const snapshot = yield* lifecycleEvents.snapshot;
              const snapshotEvents = Array.from(snapshot.events).toSorted(
                (left, right) => left.sequence - right.sequence,
              );
              const liveEvents = Stream.fromQueue(liveBuffer).pipe(
                Stream.filter((event) => event.sequence > snapshot.sequence),
              );
              return Stream.concat(rpcInitialItems(snapshotEvents), liveEvents);
            }),
          ),
        [WS_METHODS.subscribeAuthAccess]: (_input) =>
          Stream.unwrap(
            Effect.gen(function* () {
              const initialSnapshot = yield* loadAuthAccessSnapshot();
              const revisionRef = yield* Ref.make(1);
              const accessChanges: Stream.Stream<
                PairingGrantStore.BootstrapCredentialChange | SessionStore.SessionCredentialChange
              > = Stream.merge(bootstrapCredentials.streamChanges, sessions.streamChanges);

              const liveEvents: Stream.Stream<AuthAccessStreamEvent> = accessChanges.pipe(
                Stream.mapEffect((change) =>
                  Ref.updateAndGet(revisionRef, (revision) => revision + 1).pipe(
                    Effect.map((revision) =>
                      toAuthAccessStreamEvent(change, revision, currentSessionId),
                    ),
                  ),
                ),
              );

              return Stream.concat(
                rpcInitialItems([
                  {
                    version: 1 as const,
                    revision: 1,
                    type: "snapshot" as const,
                    payload: initialSnapshot,
                  },
                ]),
                liveEvents,
              );
            }),
          ),
        [WS_METHODS.subscribeBackgroundPolicy]: (_input) =>
          Stream.unwrap(
            Effect.map(backgroundPolicy.subscribe, ({ latest, changes }) =>
              Stream.concat(Stream.make(latest), changes),
            ),
          ),
        [WS_METHODS.subscribeHardware]: (input) => hardwareWatch.subscribe(input.live),
        [WS_METHODS.subscribeResourceTelemetry]: (_input) =>
          Stream.unwrap(
            Effect.map(resourceTelemetry.subscribe, ({ latest, changes }) =>
              Stream.concat(Stream.make(latest), changes),
            ),
          ),
      };
      return yield* makeHandlerContext<
        RpcGroup.Rpcs<typeof ServerWsRpcGroup>,
        WsRpcHandlerServices
      >(ServerWsRpcGroup, handlers);
    }),
  );

// RpcServer's default sends a socket-level Defect frame instead, and the client
// ends every pending request on the socket with it.
export const WS_RPC_SERVER_OPTIONS = {
  disableTracing: true,
  disableFatalDefects: true,
} as const;

export const layer = Layer.unwrap(
  Effect.gen(function* () {
    const previewAutomationBroker = yield* PreviewAutomationBroker.PreviewAutomationBroker;
    const serverBrowser = yield* ServerBrowser.ServerBrowser;
    const serverSelfUpdate = yield* ServerSelfUpdate.ServerSelfUpdate;
    const pullRequests = yield* PullRequestService.PullRequestService;
    const reviewGuides = yield* PullRequestReviewGuideService.PullRequestReviewGuideService;
    const maintenanceRunner = yield* ProviderMaintenanceRunner.ProviderMaintenanceRunner;
    const sql = yield* SqlClient.SqlClient;
    return HttpRouter.add(
      "GET",
      "/ws",
      Effect.gen(function* () {
        const request = yield* HttpServerRequest.HttpServerRequest;
        const requestUrl = HttpServerRequest.toURL(request);
        if (Option.isNone(requestUrl) || !hasCompatibleOrchestrationProtocol(requestUrl.value)) {
          return HttpServerResponse.jsonUnsafe(
            {
              code: "orchestration_protocol_incompatible",
              message: `Update this client to one that supports orchestration protocol ${ORCHESTRATION_PROTOCOL_VERSION}.`,
              orchestrationProtocolVersion: ORCHESTRATION_PROTOCOL_VERSION,
            },
            { status: 426 },
          );
        }
        const serverAuth = yield* EnvironmentAuth.EnvironmentAuth;
        const sessions = yield* SessionStore.SessionStore;
        const analytics = yield* AnalyticsService.AnalyticsService;
        const session = yield* serverAuth.authenticateWebSocketUpgrade(request).pipe(
          Effect.catchIf(EnvironmentAuth.isServerAuthCredentialError, (error) =>
            failEnvironmentAuthInvalid(
              EnvironmentAuth.serverAuthCredentialReason(error),
              EnvironmentAuth.serverAuthDpopFailureReason(error),
            ),
          ),
          Effect.catchIf(EnvironmentAuth.isServerAuthInternalError, (error) =>
            failEnvironmentInternal("internal_error", error),
          ),
        );
        const clientOrigin = readClientConnectionOrigin(request);
        const clientAnalyticsProps = readClientAnalyticsProps(request);
        yield* sessions.recordClientConnection(session.sessionId, clientOrigin);
        yield* analytics.record("client.connected", clientAnalyticsProps);
        yield* analytics.recordOwners(readClientOwners(request), "client");
        const rpcWebSocketHttpEffect = yield* Effect.gen(function* () {
          const { protocol, httpEffect } = yield* RpcServer.makeProtocolWithHttpEffectWebsocket;
          yield* RpcServer.make(ServerWsRpcGroup, WS_RPC_SERVER_OPTIONS).pipe(
            Effect.provideService(RpcServer.Protocol, withTerminalOutputWindow(protocol)),
            Effect.provide(
              Layer.merge(
                RpcAuthorization.layer(session.scopes, (method, payload) => {
                  // Anonymous product signal: the feature and its enum variant,
                  // credited to the connecting client's surface only.
                  const usage = featureUsage(method, payload);
                  return usage === undefined
                    ? Effect.void
                    : analytics
                        .record("feature.used", {
                          ...usage,
                          ...(clientAnalyticsProps.surface === undefined
                            ? {}
                            : { surface: clientAnalyticsProps.surface }),
                        })
                        .pipe(Effect.ignore);
                }),
                rpcInstrumentationLayer,
              ),
            ),
            Effect.forkScoped,
          );
          // @effect-diagnostics-next-line returnEffectInGen:off
          return httpEffect;
        }).pipe(
          Effect.provide(
            layerWsRpc(
              session,
              clientOrigin,
              clientAnalyticsProps,
              previewAutomationBroker,
              serverBrowser,
            ).pipe(
              Layer.provideMerge(RpcSerialization.layerJson),
              // Request fibers run in the handlers' context, so this reporter sees
              // their defects, not the rest of the server's.
              Layer.provide(DefectReporter.layer),
              Layer.provide(Layer.succeed(SqlClient.SqlClient, sql)),
              Layer.provide(AgentSessionScanner.layer),
              // One runner for the server, so updates from every client and automatic ones queue.
              Layer.provide(
                Layer.succeed(
                  ProviderMaintenanceRunner.ProviderMaintenanceRunner,
                  maintenanceRunner,
                ),
              ),
              Layer.provide(Layer.succeed(ServerSelfUpdate.ServerSelfUpdate, serverSelfUpdate)),
              // One server-lifetime service means clients share the same PR caches, and a WS
              // mutation invalidates the HTTP diff cache that every client reads from.
              Layer.provide(Layer.succeed(PullRequestService.PullRequestService, pullRequests)),
              Layer.provide(OtlpEndpointCheck.layer),
              Layer.provide(
                Layer.succeed(
                  PullRequestReviewGuideService.PullRequestReviewGuideService,
                  reviewGuides,
                ),
              ),
              Layer.provide(
                SourceControlDiscovery.layer.pipe(
                  Layer.provide(
                    SourceControlProviderRegistry.layer.pipe(
                      Layer.provide(SourceControlBuiltInDrivers.layer),
                      Layer.provideMerge(GitVcsDriver.layer),
                      Layer.provide(
                        VcsDriverRegistry.layer.pipe(Layer.provide(VcsProjectConfig.layer)),
                      ),
                    ),
                  ),
                ),
              ),
            ),
          ),
        );
        return yield* Effect.acquireUseRelease(
          sessions.markConnected(session.sessionId),
          () =>
            Effect.raceFirst(
              rpcWebSocketHttpEffect,
              sessions.awaitInvalidation(session.sessionId).pipe(
                Effect.as(HttpServerResponse.empty()),
                Effect.catchTags({
                  SessionCredentialVerificationError: (error) =>
                    failEnvironmentInternal("internal_error", error),
                }),
              ),
            ),
          () => sessions.markDisconnected(session.sessionId),
        );
      }).pipe(
        Effect.catchTags({
          EnvironmentAuthInvalidError: HttpServerRespondable.toResponse,
          EnvironmentInternalError: HttpServerRespondable.toResponse,
        }),
      ),
    );
  }),
);
