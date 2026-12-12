import * as Schema from "effect/Schema";
import { GitPreparePullRequestThreadInput } from "./git.ts";
import {
  AuthOrchestrationOperateScope,
  AuthFilesystemReadScope,
  AuthSettingsWriteScope,
  AuthSourceControlWriteScope,
  type AuthEnvironmentScope,
} from "./auth.ts";
import { ORCHESTRATION_V2_WS_METHODS } from "./orchestrationV2.ts";
import { WS_METHODS } from "./rpc.ts";

/** Incremental client enforcement; the server still authorizes every request. */
export const CLIENT_GUARDED_RPC_SCOPES = {
  [WS_METHODS.composerDraftSyncPut]: AuthOrchestrationOperateScope,
  [WS_METHODS.savedItemsCreate]: AuthOrchestrationOperateScope,
  [WS_METHODS.subagentsRespondSpawnApproval]: AuthOrchestrationOperateScope,
  [WS_METHODS.subagentsUpdate]: AuthOrchestrationOperateScope,
  [WS_METHODS.subagentsCreate]: AuthOrchestrationOperateScope,
  [WS_METHODS.focusUpdate]: AuthOrchestrationOperateScope,
  [WS_METHODS.savedItemsUpdate]: AuthOrchestrationOperateScope,
  [WS_METHODS.savedItemsTransition]: AuthOrchestrationOperateScope,
  [WS_METHODS.savedItemsImport]: AuthOrchestrationOperateScope,
  [WS_METHODS.savedItemsLaunch]: AuthOrchestrationOperateScope,
  [WS_METHODS.savedItemsSchedule]: AuthOrchestrationOperateScope,
  [WS_METHODS.savedItemsSaveTask]: AuthOrchestrationOperateScope,
  [WS_METHODS.projectsCancelPromptPrediction]: AuthFilesystemReadScope,
  [WS_METHODS.serverRunStorageCleanup]: AuthSettingsWriteScope,
  // Endpoint checks exist to configure exports, so they need the same grant as saving them.
  [WS_METHODS.serverCheckOtlpEndpoint]: AuthSettingsWriteScope,
  [WS_METHODS.pullRequestsRunAction]: AuthSourceControlWriteScope,
  [WS_METHODS.pullRequestsUpdate]: AuthSourceControlWriteScope,
  [WS_METHODS.pullRequestsComment]: AuthSourceControlWriteScope,
  [WS_METHODS.pullRequestsUpdateComment]: AuthSourceControlWriteScope,
  [WS_METHODS.pullRequestsSubmitReview]: AuthSourceControlWriteScope,
  [WS_METHODS.pullRequestsReplyToThread]: AuthSourceControlWriteScope,
  [WS_METHODS.pullRequestsSetThreadResolution]: AuthSourceControlWriteScope,
  [WS_METHODS.pullRequestsSetReaction]: AuthSourceControlWriteScope,
  [WS_METHODS.pullRequestsSetFilesViewed]: AuthSourceControlWriteScope,
  [WS_METHODS.pullRequestsRequestReviewers]: AuthSourceControlWriteScope,
  [WS_METHODS.pullRequestsSetLabels]: AuthSourceControlWriteScope,
  [WS_METHODS.sourceControlCloneRepository]: AuthSourceControlWriteScope,
  [WS_METHODS.sourceControlPublishRepository]: AuthSourceControlWriteScope,
  [WS_METHODS.projectCloneStart]: AuthSourceControlWriteScope,
  [WS_METHODS.projectCloneCancel]: AuthSourceControlWriteScope,
  [WS_METHODS.projectCloneRetry]: AuthSourceControlWriteScope,
  [WS_METHODS.vcsPull]: AuthSourceControlWriteScope,
  [WS_METHODS.gitRunStackedAction]: AuthSourceControlWriteScope,
  [WS_METHODS.gitPreparePullRequestThread]: AuthSourceControlWriteScope,
  [WS_METHODS.vcsCreateWorktree]: AuthSourceControlWriteScope,
  [WS_METHODS.vcsRemoveWorktree]: AuthSourceControlWriteScope,
  [WS_METHODS.vcsCreateRef]: AuthSourceControlWriteScope,
  [WS_METHODS.vcsSwitchRef]: AuthSourceControlWriteScope,
  [WS_METHODS.vcsInit]: AuthSourceControlWriteScope,

  [WS_METHODS.localVmConnect]: AuthOrchestrationOperateScope,
  [WS_METHODS.localVmPause]: AuthOrchestrationOperateScope,
  [WS_METHODS.localVmRelease]: AuthOrchestrationOperateScope,
  [WS_METHODS.localVmInput]: AuthOrchestrationOperateScope,
  [WS_METHODS.scheduledTasksUpsert]: AuthOrchestrationOperateScope,
  [WS_METHODS.scheduledTasksSetEnabled]: AuthOrchestrationOperateScope,
  [WS_METHODS.scheduledTasksDelete]: AuthOrchestrationOperateScope,
  [WS_METHODS.scheduledTasksRunNow]: AuthOrchestrationOperateScope,
  [WS_METHODS.scheduledTasksRotateWebhookToken]: AuthOrchestrationOperateScope,
  [ORCHESTRATION_V2_WS_METHODS.stopWorkflow]: AuthOrchestrationOperateScope,
  [WS_METHODS.hardwareSetLimit]: AuthSettingsWriteScope,
  [WS_METHODS.hardwareSetDeepSensors]: AuthSettingsWriteScope,
  [WS_METHODS.hardwareAcknowledgeAlert]: AuthOrchestrationOperateScope,
  [WS_METHODS.hardwarePrepareAgent]: AuthOrchestrationOperateScope,
  [WS_METHODS.imagesGenerate]: AuthOrchestrationOperateScope,
  [WS_METHODS.imagesCancel]: AuthOrchestrationOperateScope,
  [WS_METHODS.imagesKeep]: AuthOrchestrationOperateScope,
  [WS_METHODS.imagesRetry]: AuthOrchestrationOperateScope,
  [WS_METHODS.imagesSetBaseUrl]: AuthSettingsWriteScope,
} as const;
export type ClientGuardedRpcTag = keyof typeof CLIENT_GUARDED_RPC_SCOPES;

const decodePrepareThread = Schema.decodeUnknownSync(GitPreparePullRequestThreadInput);

export function clientRpcRequiredScopes(
  method: string,
  input: unknown,
): readonly AuthEnvironmentScope[] {
  if (method === WS_METHODS.gitPreparePullRequestThread && input !== undefined) {
    const payload = decodePrepareThread(input);
    if (payload.mode === "worktree" && payload.threadId !== undefined)
      return [AuthSourceControlWriteScope, AuthOrchestrationOperateScope];
  }
  return Object.hasOwn(CLIENT_GUARDED_RPC_SCOPES, method)
    ? [CLIENT_GUARDED_RPC_SCOPES[method as ClientGuardedRpcTag]]
    : [];
}
