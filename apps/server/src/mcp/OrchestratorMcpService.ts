// @effect-diagnostics globalDateInEffect:off - the Duty create guard reads wall-clock time.
import {
  threadPullRequestsOf,
  visibleThreadPullRequests,
} from "@t3tools/shared/threadPullRequests";
import {
  CommandId,
  type RunId,
  isProviderAvailable,
  MessageId,
  type ModelSelection,
  type ProviderInstanceId,
  ProviderRequestKind,
  NodeId,
  TurnItemId,
  type OrchestrationV2Run,
  type OrchestrationV2RuntimeRequest,
  type OrchestrationV2Subagent,
  type OrchestrationV2ThreadProjection,
  type OrchestrationV2ThreadShell,
  type OrchestrationV2TurnItem,
  OrchestratorMcpFailure,
  type OrchestratorMcpBoardTaskCreateInput,
  type OrchestratorMcpBoardTaskDetail,
  type OrchestratorMcpBoardTaskGetInput,
  type OrchestratorMcpFocusCheckInput,
  type OrchestratorMcpFocusListInput,
  type FeedEventDraft,
  type FocusSnapshot,
  type OrchestratorMcpBoardTaskListInput,
  type OrchestratorMcpBoardTaskListResult,
  type OrchestratorMcpBoardTaskRow,
  type OrchestratorMcpBoardTaskUpdateInput,
  type OrchestratorMcpCapabilitiesInput,
  type OrchestratorMcpCapabilitiesResult,
  type OrchestratorMcpCreateThreadsInput,
  type OrchestratorMcpCreateThreadsResult,
  type OrchestratorMcpCreatedThread,
  type OrchestratorMcpDelegateTaskInput,
  type OrchestratorMcpDelegateTaskResult,
  type OrchestratorMcpInteractionMode,
  type OrchestratorMcpDeleteScheduledTaskInput,
  type OrchestratorMcpAskUserInput,
  type OrchestratorMcpAskUserResult,
  type OrchestratorMcpPlanUpdateInput,
  type OrchestratorMcpPlanUpdateResult,
  type OrchestratorMcpRequestSecretInput,
  type OrchestratorMcpRequestSecretResult,
  type OrchestratorMcpDeleteScheduledTaskResult,
  type OrchestratorMcpListScheduledTasksResult,
  type OrchestratorMcpRuntimeMode,
  type OrchestratorMcpScheduledTask,
  type OrchestratorMcpScheduleTaskInput,
  type OrchestratorMcpScheduleTaskResult,
  type OrchestratorMcpTarget,
  type OrchestratorMcpTaskCancelInput,
  type OrchestratorMcpTaskCancelResult,
  type OrchestratorMcpUpdateScheduledTaskInput,
  type OrchestratorMcpListScheduledTasksInput,
  type ProjectId,
  type OrchestratorMcpThreadDetail,
  type OrchestratorMcpThreadInterruptInput,
  type OrchestratorMcpThreadInterruptResult,
  type OrchestratorMcpThreadListInput,
  type OrchestratorMcpThreadListItem,
  type OrchestratorMcpThreadListResult,
  type OrchestratorMcpThreadReadInput,
  type OrchestratorMcpThreadReadResult,
  type OrchestratorMcpThreadRun,
  type OrchestratorMcpThreadSendInput,
  type OrchestratorMcpThreadSendResult,
  type OrchestratorMcpThreadTimelineItem,
  type OrchestratorMcpThreadWaitInput,
  type OrchestratorMcpThreadWaitResult,
  type ProviderInteractionMode,
  type ProviderOptionDescriptor,
  type ProviderOptionSelection,
  type RuntimeMode,
  RuntimeRequestId,
  type ScheduledTask,
  type ScheduledTaskUpsertInput,
  type ServerProvider,
  type TaskBoardOperationError,
  type TaskBoardReadError,
  type TaskBoardTask,
  type TaskBoardTaskStatus,
  type TaskBoardWorkspaceSnapshot,
  ThreadId,
  isRunEnded,
  isRunStarted,
} from "@t3tools/contracts";
import { appendDraft } from "../events/eventsRpc.ts";
import {
  confirmDelegatedSpawn,
  confirmPersonaSpawn,
  spawnCallWaitForDriver,
} from "../subagents/confirmPersonaSpawn.ts";
import {
  describeAccountUsage,
  modelSelectionEffort,
  spawnApprovalId,
} from "../subagents/spawnCardDetails.ts";
import { instanceForModel } from "../subagents/instanceForModel.ts";
import * as GitWorkflowService from "../git/GitWorkflowService.ts";
import * as SubagentRuns from "../subagents/SubagentRuns.ts";
import * as UsageService from "../usage/UsageService.ts";
import { personaEngineSupport } from "../subagents/personaEngines.ts";
import { loadSubagentPersona, personaTools } from "../subagents/subagentPersona.ts";
import { resolveDelegateContext } from "../subagents/delegateContext.ts";
import { checkFolder, helperCard, helperWrites } from "../subagents/projectChatDelegation.ts";
import { runRanAfter } from "@t3tools/shared/orchestrationV2ThreadError";
import { missingBriefParts } from "@t3tools/shared/helperBrief";
import { seedTitle } from "@t3tools/shared/String";
import { linkedThreadIds, taskPresence } from "@t3tools/shared/taskPresence";
import {
  evaluatePredictiveQuota,
  type PredictiveQuotaAccountCandidate,
  type QuotaWindowSnapshot,
} from "@t3tools/shared/predictiveQuotaHandoff";
import {
  selectOptimalSwarmAccount,
  type SwarmAccountProfile,
} from "@t3tools/shared/shadowSwarmMultiplexer";
import * as Clock from "effect/Clock";
import * as Context from "effect/Context";
import * as Crypto from "effect/Crypto";
import * as DateTime from "effect/DateTime";
import * as Duration from "effect/Duration";
import * as Hex from "effect/encoding/Hex";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Ref from "effect/Ref";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";

import * as ProviderAdapterRegistry from "../orchestration-v2/ProviderAdapterRegistry.ts";
import { DelegatedTaskAcceptance } from "./DelegatedTaskAcceptance.ts";
import { DelegatedTaskLedger } from "./DelegatedTaskLedger.ts";
import { doneWhenItems } from "../taskBoard/aiosCards.ts";
import {
  CREATE_CHECK_MAX_TRIES,
  createTryKey,
  makeCreateTryCounter,
} from "../taskBoard/cardCreateCheck.ts";
import { checkNewCard } from "@t3tools/shared/taskCreateCheck";
import * as ServerConfig from "../config.ts";
import { guardNewCard, noteCreatedCard } from "../duties/dutyLoop.ts";
import { taskMoveDraft } from "../taskBoard/TaskLedger.ts";
import { delegatedTaskUsage } from "./delegatedTaskUsage.ts";
import { peakPercent, spawnQuotaBlock, subagentCapFor } from "./spawnQuotaGuard.ts";
import { readAiosModelTiersNear } from "../subagents/spawnTiers.ts";
import {
  subagentResultForRun,
  delegatedTaskProgress,
} from "@t3tools/provider-core/server/subagentProjection";
import {
  DispatchModeLimit,
  type DispatchModeRefusal,
} from "../orchestration-v2/DispatchModeLimit.ts";
import * as ThreadLaunchService from "../orchestration-v2/ThreadLaunchService.ts";
import * as ThreadManagementService from "../orchestration-v2/ThreadManagementService.ts";
import { isSnoozed } from "../orchestration-v2/ThreadSettlementService.ts";
import * as ProjectService from "../project/ProjectService.ts";
import * as ProviderRegistry from "../provider/ProviderRegistry.ts";
import * as ScheduledTaskService from "../scheduledTasks/ScheduledTaskService.ts";
import * as ServerSettings from "../serverSettings.ts";
import {
  clientRuntimeModeCeiling,
  type McpInvocationScope,
  type McpThreadInvocationScope,
  requireThreadScope,
} from "./McpInvocationContext.ts";
import * as Metrics from "../observability/Metrics.ts";
import * as SecretRequests from "../secrets/SecretRequests.ts";
import * as TaskBoardService from "../taskBoard/TaskBoardService.ts";

const DEFAULT_WAIT_TIMEOUT_MS = 10 * 60 * 1_000;
const MAX_WAIT_TIMEOUT_MS = 60 * 60 * 1_000;

const encodeCardIdentity = Schema.encodeSync(Schema.fromJsonString(Schema.Unknown));

/**
 * Longest one `leo_ask_user` call may block on a client with a fixed tool timeout.
 * Antigravity drops the call at 3 minutes, whatever `timeoutMs` says.
 */
export const AskUserClientCapMillis = Context.Reference<number>("t3/mcp/AskUserClientCapMillis", {
  defaultValue: () => 150_000,
});
// Task completion and pending input or approval requests must end a blocking wait.
const TASK_WAKE_EVENTS = [
  { thread: "parent", eventType: "subagent.updated" },
  { thread: "child", eventType: "run.updated" },
  { thread: "child", eventType: "subagent.updated" },
  { thread: "child", eventType: "provider-thread.updated" },
  { thread: "child", eventType: "runtime-request.updated" },
] as const;
/** A person answers the card, so a slower poll is plenty. */
const SECRET_REQUEST_POLL_INTERVAL_MS = 500;
const MAX_OVERVIEW_MODELS = 8;
const DEFAULT_THREAD_LIST_LIMIT = 50;
const DEFAULT_THREAD_READ_LIMIT = 50;
/** Activity items carry tool summaries, so a page is far larger than a page of messages. */
const DEFAULT_THREAD_ACTIVITY_READ_LIMIT = 25;

export const threadReadDefaultLimit = (view: "messages" | "activity" | undefined): number =>
  view === "activity" ? DEFAULT_THREAD_ACTIVITY_READ_LIMIT : DEFAULT_THREAD_READ_LIMIT;
const DEFAULT_THREAD_RUN_LIMIT = 10;
const DEFAULT_THREAD_ITEM_MAX_CHARS = 20_000;

interface ResolvedTarget {
  readonly modelSelection: ModelSelection;
  readonly supportedRuntimeModes: ReadonlyArray<RuntimeMode> | undefined;
}

type TerminalTaskStatus = Extract<
  OrchestratorMcpDelegateTaskResult["status"],
  "completed" | "failed" | "cancelled" | "interrupted"
>;

const MEASURED_COST_WINDOW_DAYS = 90;

/** What `leo_rank_models` ranks: every model a child can run, with the user's overrides. */
export interface RankingInputs {
  readonly models: ReadonlyArray<{
    readonly providerInstanceId: ProviderInstanceId;
    readonly model: string;
    readonly label: string | null;
    /** Absent when the account has no usage meter. */
    readonly quotaLeftPercent?: number;
  }>;
  readonly banned: ReadonlyArray<string>;
  readonly pinned: ReadonlyArray<string>;
  /** Measured cost per run by model, over the last 90 days. */
  readonly measuredCosts: ReadonlyArray<SubagentRuns.MeasuredModelCost>;
}

export interface OrchestratorMcpServiceShape {
  readonly rankingInputs: (
    scope: McpInvocationScope,
  ) => Effect.Effect<RankingInputs, OrchestratorMcpFailure>;
  readonly capabilities: (
    scope: McpInvocationScope,
    input?: OrchestratorMcpCapabilitiesInput,
  ) => Effect.Effect<OrchestratorMcpCapabilitiesResult, OrchestratorMcpFailure>;
  readonly delegateTask: (
    scope: McpInvocationScope,
    input: OrchestratorMcpDelegateTaskInput,
  ) => Effect.Effect<OrchestratorMcpDelegateTaskResult, OrchestratorMcpFailure>;
  readonly taskStatus: (
    scope: McpInvocationScope,
    taskId: NodeId,
  ) => Effect.Effect<OrchestratorMcpDelegateTaskResult, OrchestratorMcpFailure>;
  readonly cancelTask: (
    scope: McpInvocationScope,
    input: OrchestratorMcpTaskCancelInput,
  ) => Effect.Effect<OrchestratorMcpTaskCancelResult, OrchestratorMcpFailure>;
  readonly createThreads: (
    scope: McpInvocationScope,
    input: OrchestratorMcpCreateThreadsInput,
  ) => Effect.Effect<OrchestratorMcpCreateThreadsResult, OrchestratorMcpFailure>;
  readonly scheduleTask: (
    scope: McpInvocationScope,
    input: OrchestratorMcpScheduleTaskInput,
  ) => Effect.Effect<OrchestratorMcpScheduleTaskResult, OrchestratorMcpFailure>;
  readonly listScheduledTasks: (
    scope: McpInvocationScope,
    input: OrchestratorMcpListScheduledTasksInput,
  ) => Effect.Effect<OrchestratorMcpListScheduledTasksResult, OrchestratorMcpFailure>;
  readonly boardTaskList: (
    scope: McpInvocationScope,
    input: OrchestratorMcpBoardTaskListInput,
  ) => Effect.Effect<OrchestratorMcpBoardTaskListResult, OrchestratorMcpFailure>;
  readonly boardTaskGet: (
    scope: McpInvocationScope,
    input: OrchestratorMcpBoardTaskGetInput,
  ) => Effect.Effect<OrchestratorMcpBoardTaskDetail, OrchestratorMcpFailure>;
  readonly boardTaskUpdate: (
    scope: McpInvocationScope,
    input: OrchestratorMcpBoardTaskUpdateInput,
  ) => Effect.Effect<OrchestratorMcpBoardTaskRow, OrchestratorMcpFailure>;
  readonly boardTaskCreate: (
    scope: McpInvocationScope,
    input: OrchestratorMcpBoardTaskCreateInput,
  ) => Effect.Effect<OrchestratorMcpBoardTaskRow, OrchestratorMcpFailure>;
  /** Checks one event draft, then appends it to the AIOS event feed. */
  readonly eventEmit: (
    scope: McpInvocationScope,
    input: FeedEventDraft,
  ) => Effect.Effect<{ readonly id: string }, OrchestratorMcpFailure>;
  /** The user's focus list: this thread's project section plus Global, or every section. */
  readonly focusList: (
    scope: McpInvocationScope,
    input: OrchestratorMcpFocusListInput,
  ) => Effect.Effect<FocusSnapshot, OrchestratorMcpFailure>;
  readonly focusCheck: (
    scope: McpInvocationScope,
    input: OrchestratorMcpFocusCheckInput,
  ) => Effect.Effect<FocusSnapshot, OrchestratorMcpFailure>;
  readonly updateScheduledTask: (
    scope: McpInvocationScope,
    input: OrchestratorMcpUpdateScheduledTaskInput,
  ) => Effect.Effect<OrchestratorMcpScheduleTaskResult, OrchestratorMcpFailure>;
  readonly deleteScheduledTask: (
    scope: McpInvocationScope,
    input: OrchestratorMcpDeleteScheduledTaskInput,
  ) => Effect.Effect<OrchestratorMcpDeleteScheduledTaskResult, OrchestratorMcpFailure>;
  /**
   * Asks the user for a secret through a card in the calling thread and waits
   * for the answer. The value never reaches the agent: the result is a status.
   */
  readonly requestSecret: (
    scope: McpInvocationScope,
    input: OrchestratorMcpRequestSecretInput,
  ) => Effect.Effect<OrchestratorMcpRequestSecretResult, OrchestratorMcpFailure>;
  /**
   * Asks the user 1 to 4 structured questions in Leonidas's native question card
   * and waits for the answer or cancellation.
   */
  readonly askUser: (
    scope: McpInvocationScope,
    input: OrchestratorMcpAskUserInput,
  ) => Effect.Effect<OrchestratorMcpAskUserResult, OrchestratorMcpFailure>;
  /** Writes the caller thread's step plan, for providers with no native plan tool. */
  readonly planUpdate: (
    scope: McpInvocationScope,
    input: OrchestratorMcpPlanUpdateInput,
  ) => Effect.Effect<OrchestratorMcpPlanUpdateResult, OrchestratorMcpFailure>;
  readonly listThreads: (
    scope: McpInvocationScope,
    input: OrchestratorMcpThreadListInput,
  ) => Effect.Effect<OrchestratorMcpThreadListResult, OrchestratorMcpFailure>;
  readonly readThread: (
    scope: McpInvocationScope,
    input: OrchestratorMcpThreadReadInput,
  ) => Effect.Effect<OrchestratorMcpThreadReadResult, OrchestratorMcpFailure>;
  readonly sendToThread: (
    scope: McpInvocationScope,
    input: OrchestratorMcpThreadSendInput,
  ) => Effect.Effect<OrchestratorMcpThreadSendResult, OrchestratorMcpFailure>;
  readonly waitForThread: (
    scope: McpInvocationScope,
    input: OrchestratorMcpThreadWaitInput,
  ) => Effect.Effect<OrchestratorMcpThreadWaitResult, OrchestratorMcpFailure>;
  readonly interruptThread: (
    scope: McpInvocationScope,
    input: OrchestratorMcpThreadInterruptInput,
  ) => Effect.Effect<OrchestratorMcpThreadInterruptResult, OrchestratorMcpFailure>;
}

export class OrchestratorMcpService extends Context.Service<
  OrchestratorMcpService,
  OrchestratorMcpServiceShape
>()("t3/mcp/OrchestratorMcpService") {}

const isThreadManagementError = Schema.is(ThreadManagementService.ThreadManagementError);

function failure(code: OrchestratorMcpFailure["code"], message: string): OrchestratorMcpFailure {
  return new OrchestratorMcpFailure({ code, message });
}

/**
 * A caller's thread is live while it is not archived, runs on the caller's
 * provider instance, and has an active run or a background subagent that
 * instance started. A background subagent outlives its run and calls tools
 * with its thread's credential, which is revoked when the provider process
 * goes away.
 */
export const isLiveCallerShell = (
  shell: Pick<
    OrchestrationV2ThreadShell,
    "archivedAt" | "activeRunId" | "providerInstanceId" | "pendingBackgroundTasks"
  > | null,
  providerInstanceId: ProviderInstanceId | undefined,
) =>
  shell !== null &&
  shell.archivedAt === null &&
  shell.providerInstanceId === providerInstanceId &&
  (shell.activeRunId !== null ||
    (shell.pendingBackgroundTasks?.some(
      (task) => task.kind === "subagent" && task.providerInstanceId === providerInstanceId,
    ) ??
      false));

function threadManagementFailure(error: unknown): OrchestratorMcpFailure {
  if (!isThreadManagementError(error)) return failure("orchestration_error", errorMessage(error));
  switch (error._tag) {
    case "ThreadManagementThreadNotFoundError":
      return failure("thread_not_found", error.message);
    case "ThreadManagementRunNotFoundError":
      return failure("run_not_found", error.message);
    case "ThreadManagementThreadArchivedError":
    case "ThreadManagementNoSteerableRunError":
      return failure("thread_not_sendable", error.message);
    case "ThreadManagementThreadNotInterruptibleError":
      return failure("thread_not_interruptible", error.message);
    case "ThreadManagementProjectionLoadError":
    case "ThreadManagementProjectThreadsListError":
    case "ThreadManagementDurableRunProjectionError":
      return failure("orchestration_error", error.message);
    case "ThreadManagementProviderInstanceDisabledError":
      return failure("invalid_request", error.message);
  }
}

/** A task card problem the caller can fix is an invalid request; storage trouble is not. */
function boardTaskFailure(
  error: TaskBoardReadError | TaskBoardOperationError,
): OrchestratorMcpFailure {
  if (error._tag === "TaskBoardOperationError") {
    switch (error.reason) {
      case "task_not_found":
      case "invalid_data":
      case "invalid_card":
        return failure("invalid_request", error.message);
      default:
        return failure("orchestration_error", error.message);
    }
  }
  return failure("orchestration_error", error.message);
}

const BOARD_OPEN_STATUSES: ReadonlyArray<TaskBoardTaskStatus> = [
  "todo",
  "in_progress",
  "review",
  "blocked",
];
const BOARD_DEFAULT_LIMIT = 25;
const BOARD_HISTORY_LIMIT = 15;
const BOARD_PRIORITY_RANK = { critical: 0, high: 1, medium: 2, low: 3 } as const;

/** The AIOS project slug of the caller's own Leonidas project, when the board knows it. */
function callerBoardSlug(
  workspace: TaskBoardWorkspaceSnapshot,
  projectId: ProjectId | undefined,
): string | undefined {
  return projectId === undefined
    ? undefined
    : workspace.projects.find((project) => project.projectId === projectId)?.slug;
}

const isoTime = (epochMs: number): string => DateTime.formatIso(DateTime.makeUnsafe(epochMs));

/** Active thread shells by id, for live presence on agent task rows. */
type LiveShells = ReadonlyMap<string, OrchestrationV2ThreadShell>;
const NO_SHELLS: LiveShells = new Map();

function boardTaskRow(
  task: TaskBoardTask,
  live: LiveShells = NO_SHELLS,
  self?: string,
): OrchestratorMcpBoardTaskRow {
  return {
    id: task.id,
    title: task.title,
    status: task.status,
    priority: task.priority,
    projectSlug: task.projectSlug ?? null,
    claimedBy: task.claimedBy,
    due: task.due ?? null,
    milestone: task.milestone ?? null,
    checklist: task.checklist ?? null,
    updatedAt: isoTime(task.updatedAt),
    otherChats: taskPresence(task, live)
      .filter((chat) => chat.threadId !== self)
      .map(({ threadId, title, model }) => ({ threadId, title, model })),
  };
}

function boardTaskDetail(
  task: TaskBoardTask,
  live: LiveShells,
  self?: string,
): OrchestratorMcpBoardTaskDetail {
  return {
    ...boardTaskRow(task, live, self),
    checklistItems: doneWhenItems(task.description),
    description: task.description,
    verify: task.verify ?? null,
    startFiles: task.startFiles ?? [],
    blockedBy: task.blockedBy ?? [],
    labels: task.labels,
    history: task.history.slice(-BOARD_HISTORY_LIMIT).map((entry) => ({
      at: isoTime(entry.timestamp),
      action: entry.action,
      actor: entry.actor,
      note: entry.note ?? null,
    })),
  };
}

/** Priority first, then work already under way, then whatever has waited longest. */
function compareBoardTasks(a: TaskBoardTask, b: TaskBoardTask): number {
  return (
    BOARD_PRIORITY_RANK[a.priority] - BOARD_PRIORITY_RANK[b.priority] ||
    Number(b.status === "in_progress") - Number(a.status === "in_progress") ||
    a.updatedAt - b.updatedAt
  );
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * Workspace strategy for a scheduled task created/updated over MCP: bound runs
 * post into the existing thread (the strategy is unused, keep root); unbound
 * runs launch a fresh worktree per run.
 */
function scheduledTaskWorkspaceStrategy(
  boundToThread: boolean,
  defaultBaseRef: Effect.Effect<string>,
): Effect.Effect<ScheduledTask["workspaceStrategy"]> {
  return boundToThread
    ? Effect.succeed({ type: "root" })
    : defaultBaseRef.pipe(
        Effect.map((baseRef) => ({ type: "worktree", baseRef, startFromOrigin: true })),
      );
}

/**
 * A scheduled task as an agent sees it. `mayRun` says whether the caller may
 * run it: a webhook's URL carries the secret that starts the task's runs, so
 * only such a caller sees it.
 */
function scheduledTaskSummary(task: ScheduledTask, mayRun: boolean): OrchestratorMcpScheduledTask {
  return {
    scheduledTaskId: task.id,
    title: task.title,
    prompt: task.prompt,
    enabled: task.enabled,
    projectId: task.projectId,
    boundThreadId: task.threadId,
    schedule: task.schedule,
    nextRunAt: task.nextRunAt,
    lastRunStatus: task.lastRunStatus,
    // A bare path is not a URL anyone can call, so agents never get one to share.
    ...(task.webhook?.url == null || !mayRun ? {} : { webhookUrl: task.webhook.url }),
    ...(task.webhook === undefined
      ? {}
      : { webhookSignature: task.webhook.hasSecret ? "set" : "none" }),
  };
}

function providerConstraints(
  provider: ServerProvider | undefined,
  supportsOrchestrationV2: boolean,
): ReadonlyArray<string> {
  const constraints: Array<string> = [];
  if (!supportsOrchestrationV2) {
    constraints.push("No V2 provider adapter is registered.");
  }
  if (provider === undefined) return constraints;
  if (!provider.enabled) constraints.push("Provider instance is disabled.");
  if (!provider.installed) constraints.push("Provider executable is not installed.");
  if (!isProviderAvailable(provider)) {
    constraints.push(provider.unavailableReason ?? "Provider driver is unavailable.");
  }
  if (provider.status === "error" || provider.status === "disabled") {
    constraints.push(provider.message ?? `Provider status is ${provider.status}.`);
  }
  if (provider.auth.status === "unauthenticated") {
    constraints.push("Provider is not authenticated.");
  }
  return constraints;
}

/**
 * Checks requested option selections for duplicates and, when the model
 * advertises option descriptors, against those descriptors. Models without
 * descriptors skip the descriptor checks (mirroring how model slugs are only
 * validated when the provider advertises models), but duplicate ids always
 * fail: downstream consumers disagree on whether the first or last value of
 * a duplicated id wins.
 */
function invalidOptionSelections(
  selections: ReadonlyArray<ProviderOptionSelection>,
  descriptors: ReadonlyArray<ProviderOptionDescriptor> | undefined,
): ReadonlyArray<string> {
  const problems: Array<string> = [];
  const seen = new Set<string>();
  for (const selection of selections) {
    if (seen.has(selection.id)) {
      problems.push(`Option ${selection.id} was specified more than once.`);
      continue;
    }
    seen.add(selection.id);
    if (descriptors === undefined) continue;
    const descriptor = descriptors.find((candidate) => candidate.id === selection.id);
    if (descriptor === undefined) {
      const known = descriptors.map((candidate) => candidate.id).join(", ");
      problems.push(`Unknown option ${selection.id}; supported options: ${known || "none"}.`);
      continue;
    }
    if (descriptor.type === "boolean" && typeof selection.value !== "boolean") {
      problems.push(`Option ${selection.id} expects a boolean value.`);
      continue;
    }
    if (
      descriptor.type === "select" &&
      !descriptor.options.some((choice) => choice.id === selection.value)
    ) {
      const choices = descriptor.options.map((choice) => choice.id).join(", ");
      problems.push(`Option ${selection.id} must be one of: ${choices}.`);
    }
  }
  return problems;
}

function taskStatusForRun(
  run: Pick<OrchestrationV2Run, "status"> | undefined,
): OrchestratorMcpDelegateTaskResult["status"] {
  switch (run?.status) {
    case "queued":
      return "queued";
    case "waiting":
      return "waiting";
    case "completed":
      return "completed";
    case "failed":
      return "failed";
    case "cancelled":
    case "rolled_back":
      return "cancelled";
    case "interrupted":
      return "interrupted";
    case "preparing":
    case "starting":
    case "running":
    case undefined:
      return "running";
  }
}

export function delegatedTaskRun(
  childProjection: Pick<OrchestrationV2ThreadProjection, "runs" | "contextTransfers">,
  task: OrchestrationV2Subagent,
): OrchestrationV2Run | undefined {
  const taskRun = childProjection.runs.find((run) => run.delegatedTaskId === task.id);
  if (taskRun !== undefined) return taskRun;
  const spawnTransfer = childProjection.contextTransfers.find(
    (transfer) =>
      transfer.type === "subagent_spawn" &&
      transfer.sourceThreadId === task.threadId &&
      transfer.targetThreadId === task.childThreadId,
  );
  if (spawnTransfer === undefined) {
    // Legacy delegated-task projections predate the durable spawn transfer.
    return childProjection.runs[0];
  }
  return spawnTransfer.targetRunId === null
    ? undefined
    : childProjection.runs.find((run) => run.id === spawnTransfer.targetRunId);
}

export function hasPendingChildRuns(
  childProjection: Pick<OrchestrationV2ThreadProjection, "runs">,
  delegatedRun: OrchestrationV2Run | undefined,
): boolean {
  // Held queued runs wait for the user to resume the child; task_cancel holds them.
  return childProjection.runs.some(
    (run) =>
      !isRunEnded(run.status) &&
      !(run.status === "queued" && run.queueHeld === true) &&
      (delegatedRun === undefined || run.ordinal > delegatedRun.ordinal),
  );
}

function isTerminalTaskStatus(
  status: OrchestratorMcpDelegateTaskResult["status"],
): status is TerminalTaskStatus {
  return (
    status === "completed" ||
    status === "failed" ||
    status === "cancelled" ||
    status === "interrupted"
  );
}

function endsTaskWait(result: OrchestratorMcpDelegateTaskResult): boolean {
  return (
    result.hasPendingQuestion ||
    result.pendingApproval !== null ||
    isTerminalTaskStatus(result.status)
  );
}

const isApprovalRequestKind = Schema.is(ProviderRequestKind);

function pendingTaskApproval(
  child: Pick<OrchestrationV2ThreadProjection, "runs" | "nodes" | "runtimeRequests">,
  taskId: NodeId,
  originalRun: OrchestrationV2Run | undefined,
) {
  const taskRunIds = new Set(
    child.runs
      .filter(
        (run) =>
          !isRunEnded(run.status) &&
          (run.delegatedTaskId === taskId ||
            // Legacy tasks own only their original run, not later turns in the child thread.
            (run.delegatedTaskId === undefined && run.id === originalRun?.id)),
      )
      .map((run) => run.id),
  );
  let approval: OrchestratorMcpDelegateTaskResult["pendingApproval"] = null;
  let oldestCreatedAt = Infinity;
  for (const request of child.runtimeRequests) {
    if (
      request.status !== "pending" ||
      request.responseCapability.type !== "live" ||
      !isApprovalRequestKind(request.kind)
    ) {
      continue;
    }
    const runId = child.nodes.find((node) => node.id === request.nodeId)?.runId;
    if (runId === undefined || runId === null || !taskRunIds.has(runId)) continue;
    const createdAt = DateTime.toEpochMillis(request.createdAt);
    if (createdAt < oldestCreatedAt) {
      oldestCreatedAt = createdAt;
      approval = { requestId: request.id, kind: request.kind, runId };
    }
  }
  return approval;
}

function directAppOwnedChildTasks(
  parent: Pick<OrchestrationV2ThreadProjection, "thread" | "subagents">,
  target: Pick<OrchestrationV2ThreadProjection, "thread" | "runs">,
  returnedRunIds: ReadonlySet<RunId | null>,
): ReadonlyArray<OrchestrationV2Subagent> {
  if (
    target.thread.lineage.parentThreadId !== parent.thread.id ||
    target.thread.lineage.relationshipToParent !== "subagent"
  ) {
    return [];
  }
  const original = parent.subagents.find(
    (task) =>
      task.origin === "app_owned" &&
      task.threadId === parent.thread.id &&
      task.id ===
        (target.thread.forkedFrom?.type === "node" ? target.thread.forkedFrom.nodeId : undefined) &&
      task.childThreadId === target.thread.id,
  );
  const taskIds = new Set(
    target.runs
      .filter((run) => returnedRunIds.has(run.id))
      .map((run) => run.delegatedTaskId ?? original?.id),
  );
  return parent.subagents.filter(
    (task) =>
      taskIds.has(task.id) &&
      task.origin === "app_owned" &&
      task.childThreadId === target.thread.id,
  );
}

function taskResultTransfer(
  parent: Pick<OrchestrationV2ThreadProjection, "thread" | "contextTransfers">,
  child: Pick<OrchestrationV2ThreadProjection, "runs" | "contextTransfers">,
  task: OrchestrationV2Subagent,
) {
  const originalRun = delegatedTaskRun(child, task);
  const resultRunIds = new Set(
    child.runs
      .filter(
        (run) =>
          run.delegatedTaskId === task.id ||
          (originalRun?.delegatedTaskId === undefined && run.delegatedTaskId === undefined),
      )
      .map((run) => run.id),
  );
  if (originalRun !== undefined) resultRunIds.add(originalRun.id);
  return parent.contextTransfers.find(
    (transfer) =>
      transfer.type === "subagent_result" &&
      transfer.sourceThreadId === task.childThreadId &&
      transfer.targetThreadId === parent.thread.id &&
      ((transfer.sourcePoint.runId !== undefined && resultRunIds.has(transfer.sourcePoint.runId)) ||
        (transfer.sourcePoint.runId === undefined && originalRun?.delegatedTaskId === undefined)),
  );
}

function pageIncludesTerminalTaskResult(input: {
  readonly parent: Pick<OrchestrationV2ThreadProjection, "thread" | "contextTransfers">;
  readonly page: ReadonlyArray<OrchestrationV2ThreadProjection["visibleTurnItems"][number]>;
  readonly task: OrchestrationV2Subagent;
  readonly target: Pick<
    OrchestrationV2ThreadProjection,
    "thread" | "runs" | "contextTransfers" | "messages" | "turnItems"
  >;
  readonly maxChars: number;
}): boolean {
  const transfer = taskResultTransfer(input.parent, input.target, input.task);
  if (transfer === undefined) return false;
  const run =
    transfer.sourcePoint.runId === undefined
      ? delegatedTaskRun(input.target, input.task)
      : input.target.runs.find((run) => run.id === transfer.sourcePoint.runId);
  if (run === undefined || !isTerminalTaskStatus(taskStatusForRun(run))) return false;

  const result = subagentResultForRun(input.target, run);
  if (result.messageId === null && result.turnItemId === null) return false;

  return input.page.some((row) => {
    if (row.sourceThreadId !== input.target.thread.id) return false;
    const matchesResult =
      (result.turnItemId !== null && row.sourceItemId === result.turnItemId) ||
      (result.messageId !== null &&
        row.item.type === "assistant_message" &&
        row.item.messageId === result.messageId);
    if (!matchesResult) return false;

    const text = turnItemText(row.item);
    return text !== null && text.length <= input.maxChars;
  });
}

function latestTerminalResultRun(
  projection: Pick<OrchestrationV2ThreadProjection, "messages" | "runs">,
  delegatedRun: OrchestrationV2Run | undefined,
): OrchestrationV2Run | undefined {
  const monitorRunIds = new Set(
    projection.messages
      .filter((message) => message.notification?.source.kind === "monitor")
      .map((message) => message.runId),
  );
  return projection.runs
    .filter(
      (run) =>
        isRunEnded(run.status) &&
        !monitorRunIds.has(run.id) &&
        run.status !== "rolled_back" &&
        (run.id === delegatedRun?.id || run.startedAt !== null),
    )
    .reduce<OrchestrationV2Run | undefined>(
      (latest, run) => (latest === undefined || runRanAfter(run, latest) ? run : latest),
      undefined,
    );
}

function canExposeTaskRunResult(run: OrchestrationV2Run | undefined): run is OrchestrationV2Run {
  return (
    run !== undefined && run.status !== "rolled_back" && isTerminalTaskStatus(taskStatusForRun(run))
  );
}

function runtimeModeRank(mode: RuntimeMode): number {
  switch (mode) {
    case "approval-required":
      return 0;
    case "auto-accept-edits":
      return 1;
    case "auto":
      return 2;
    case "full-access":
      return 3;
  }
}

function interactionModeRank(mode: ProviderInteractionMode): number {
  return mode === "plan" ? 0 : 1;
}

/**
 * The mode a new thread runs in: the requested mode, else the parent's, never
 * broader than the parent's. Pass `target` when the thread runs on a known
 * provider. A provider runs a mode it does not offer as Supervised, so an
 * explicit request for one is refused, and an inherited one steps down to the
 * broadest mode the provider offers.
 */
export function resolveRuntimeMode(
  parentMode: RuntimeMode,
  requested: OrchestratorMcpRuntimeMode | undefined,
  target?: Pick<ResolvedTarget, "modelSelection" | "supportedRuntimeModes">,
): Effect.Effect<RuntimeMode, OrchestratorMcpFailure> {
  const inherited = requested === undefined || requested === "inherit";
  const resolved = inherited ? parentMode : requested;
  if (runtimeModeRank(resolved) > runtimeModeRank(parentMode)) {
    return Effect.fail(
      failure(
        "runtime_mode_escalation_denied",
        `Child runtime mode ${resolved} is broader than parent mode ${parentMode}.`,
      ),
    );
  }
  const supported = target?.supportedRuntimeModes;
  if (supported === undefined || supported.length === 0 || supported.includes(resolved)) {
    return Effect.succeed(resolved);
  }
  if (!inherited) {
    return Effect.fail(
      failure(
        "invalid_request",
        `Provider ${target?.modelSelection.instanceId} does not offer runtime mode ${resolved}, so it would run as approval-required. Use one of: ${supported.join(", ")}.`,
      ),
    );
  }
  return Effect.succeed(
    supported
      .filter((mode) => runtimeModeRank(mode) <= runtimeModeRank(resolved))
      .toSorted((left, right) => runtimeModeRank(right) - runtimeModeRank(left))[0] ??
      "approval-required",
  );
}

export function resolveInteractionMode(
  parentMode: ProviderInteractionMode,
  requested: OrchestratorMcpInteractionMode | undefined,
): Effect.Effect<ProviderInteractionMode, OrchestratorMcpFailure> {
  const resolved = requested === undefined || requested === "inherit" ? parentMode : requested;
  return interactionModeRank(resolved) > interactionModeRank(parentMode)
    ? Effect.fail(
        failure(
          "interaction_mode_escalation_denied",
          `Child interaction mode ${resolved} is broader than parent mode ${parentMode}.`,
        ),
      )
    : Effect.succeed(resolved);
}

function stablePart(value: string): string {
  return encodeURIComponent(value);
}

function stableCommandId(input: {
  readonly scope: McpInvocationScope;
  readonly requestKey: string;
  readonly operation: string;
  readonly index?: number;
}): CommandId {
  return CommandId.make(
    [
      "command",
      "mcp",
      stablePart(input.scope.requestNamespace),
      stablePart(input.operation),
      stablePart(input.requestKey),
      ...(input.index === undefined ? [] : [String(input.index)]),
    ].join(":"),
  );
}

function stableThreadId(input: {
  readonly scope: McpInvocationScope;
  readonly requestKey: string;
  readonly index: number;
}): ThreadId {
  return ThreadId.make(
    [
      "thread",
      "mcp",
      stablePart(input.scope.requestNamespace),
      stablePart(input.requestKey),
      String(input.index),
    ].join(":"),
  );
}

function stableMessageId(input: {
  readonly scope: McpInvocationScope;
  readonly requestKey: string;
  readonly index: number;
}): MessageId {
  return MessageId.make(
    [
      "message",
      "mcp",
      stablePart(input.scope.requestNamespace),
      stablePart(input.requestKey),
      String(input.index),
    ].join(":"),
  );
}

function stableOperationMessageId(input: {
  readonly scope: McpInvocationScope;
  readonly requestKey: string;
  readonly operation: string;
}): MessageId {
  return MessageId.make(
    [
      "message",
      "mcp",
      stablePart(input.scope.requestNamespace),
      stablePart(input.operation),
      stablePart(input.requestKey),
    ].join(":"),
  );
}

function threadTitle(input: {
  readonly parentTitle: string;
  readonly prompt: string | undefined;
  readonly title: string | undefined;
  readonly index: number;
}): string {
  const detail = input.title?.trim() || input.prompt?.trim();
  if (!detail) return `${input.parentTitle} thread ${input.index + 1}`;
  return seedTitle(detail);
}

function taskPrompt(input: OrchestratorMcpDelegateTaskInput): string {
  return input.role === undefined || input.role === "general"
    ? input.task
    : `Act as the ${input.role} sub-agent for this task.\n\n${input.task}`;
}

function threadSettlement(
  thread: Pick<OrchestrationV2ThreadShell, "settledOverride" | "settledAt">,
): Pick<OrchestratorMcpThreadListItem, "settled" | "settledAt"> {
  const settled = thread.settledOverride === "settled";
  return {
    settled,
    settledAt: settled && thread.settledAt !== null ? DateTime.formatIso(thread.settledAt) : null,
  };
}

function threadSnooze(
  thread: Parameters<typeof isSnoozed>[0],
  nowMs: number,
): Pick<OrchestratorMcpThreadListItem, "snoozed" | "snoozedUntil"> {
  const snoozed = isSnoozed(thread, nowMs);
  return {
    snoozed,
    snoozedUntil:
      snoozed && thread.snoozedUntil != null ? DateTime.formatIso(thread.snoozedUntil) : null,
  };
}

function threadPullRequestSummaries(thread: Parameters<typeof threadPullRequestsOf>[0]) {
  return visibleThreadPullRequests(threadPullRequestsOf(thread)).map((link) => ({
    host: link.host,
    repository: link.repository,
    number: link.number,
    url: link.url,
    source: link.source,
    state: link.snapshot?.state ?? null,
  }));
}

function listItemFromShell(
  shell: OrchestrationV2ThreadShell,
  nowMs: number,
): OrchestratorMcpThreadListItem {
  return {
    threadId: shell.id,
    title: shell.title,
    createdBy: shell.createdBy,
    creationSource: shell.creationSource,
    status: shell.activityRunStatus ?? shell.status,
    latestRunId: shell.latestRunId,
    providerInstanceId: shell.modelSelection.instanceId,
    model: shell.modelSelection.model,
    runtimeMode: shell.runtimeMode,
    interactionMode: shell.interactionMode,
    linkedPullRequest: shell.linkedPullRequest ?? null,
    pullRequests: threadPullRequestSummaries(shell),
    ...threadSettlement(shell),
    ...threadSnooze(shell, nowMs),
    parentThreadId: shell.lineage.parentThreadId,
    relationshipToParent: shell.lineage.relationshipToParent,
    itemCount: shell.visibleItemCount,
    createdAt: DateTime.formatIso(shell.createdAt),
    updatedAt: DateTime.formatIso(shell.updatedAt),
  };
}

function threadDetail(
  projection: Pick<OrchestrationV2ThreadProjection, "thread" | "runs" | "runtimeRequests">,
  itemCount: number,
  shell: OrchestrationV2ThreadShell,
  nowMs: number,
): OrchestratorMcpThreadDetail {
  const latest = ThreadManagementService.latestRun(projection);
  const active = ThreadManagementService.latestActiveRun(projection);
  return {
    threadId: projection.thread.id,
    projectId: projection.thread.projectId,
    title: projection.thread.title,
    createdBy: projection.thread.createdBy,
    creationSource: projection.thread.creationSource,
    status: active?.status ?? latest?.status ?? "idle",
    latestRunId: latest?.id ?? null,
    activeRunId: active?.id ?? null,
    providerInstanceId: projection.thread.modelSelection.instanceId,
    model: projection.thread.modelSelection.model,
    runtimeMode: projection.thread.runtimeMode,
    interactionMode: projection.thread.interactionMode,
    linkedPullRequest: projection.thread.linkedPullRequest ?? null,
    pullRequests: threadPullRequestSummaries(projection.thread),
    titleRegeneration:
      projection.thread.titleRegeneration === undefined ||
      projection.thread.titleRegeneration === null
        ? null
        : {
            requestId: projection.thread.titleRegeneration.requestId,
            startedAt: DateTime.formatIso(projection.thread.titleRegeneration.startedAt),
          },
    branch: projection.thread.branch,
    worktreePath: projection.thread.worktreePath,
    parentThreadId: projection.thread.lineage.parentThreadId,
    relationshipToParent: projection.thread.lineage.relationshipToParent,
    runCount: projection.runs.length,
    itemCount,
    pendingRequestCount: projection.runtimeRequests.filter(
      (request) => request.status === "pending",
    ).length,
    archived: projection.thread.archivedAt !== null,
    ...threadSettlement(projection.thread),
    // From the shell, like the list, so read and list agree on snooze state.
    ...threadSnooze(shell, nowMs),
    createdAt: DateTime.formatIso(projection.thread.createdAt),
    updatedAt: DateTime.formatIso(projection.thread.updatedAt),
  };
}

function threadRun(run: OrchestrationV2Run): OrchestratorMcpThreadRun {
  return {
    runId: run.id,
    ordinal: run.ordinal,
    status: run.status,
    providerInstanceId: run.modelSelection.instanceId,
    model: run.modelSelection.model,
    requestedAt: DateTime.formatIso(run.requestedAt),
    startedAt: run.startedAt === null ? null : DateTime.formatIso(run.startedAt),
    completedAt: run.completedAt === null ? null : DateTime.formatIso(run.completedAt),
  };
}

function jsonText(value: unknown): string {
  try {
    return JSON.stringify(value, null, 2);
  } catch {
    return String(value);
  }
}

function turnItemText(item: OrchestrationV2TurnItem): string | null {
  switch (item.type) {
    case "notification":
      return [item.summary, item.detail].filter((part) => part !== undefined).join("\n");
    case "user_message":
    case "assistant_message":
    case "reasoning":
      return item.text;
    case "proposed_plan":
      return item.markdown;
    case "todo_list":
      return [item.explanation, ...item.steps.map((step) => `[${step.status}] ${step.text}`)]
        .filter((line): line is string => line !== undefined)
        .join("\n");
    case "user_input_request":
      return jsonText(item.questions);
    case "file_change":
      return [
        item.fileName,
        item.additions === undefined && item.deletions === undefined
          ? undefined
          : `+${item.additions ?? 0} -${item.deletions ?? 0}`,
        item.diffStr ?? item.newStr,
      ]
        .filter((line): line is string => line !== undefined)
        .join("\n");
    case "command_execution":
      return [`$ ${item.input}`, item.output]
        .filter((line): line is string => line !== undefined)
        .join("\n");
    case "file_search":
      return jsonText({ pattern: item.pattern, results: item.results });
    case "web_search":
      return jsonText({ patterns: item.patterns, results: item.results });
    case "approval_request":
      return item.prompt ?? item.requestKind;
    case "checkpoint":
      return jsonText(item.files);
    case "run_interrupt_request":
    case "run_interrupt_result":
    case "system_notice":
      return item.message;
    case "error":
      return item.failure.message;
    case "compaction":
      return item.summary ?? null;
    case "handoff":
      return item.summary ?? `${item.strategy} handoff to ${item.toProviderInstanceId}`;
    case "fork":
      return `Forked to thread ${item.targetThreadId}.`;
    case "thread_created":
      return `Created thread ${item.targetThreadId} with ${item.targetProviderInstanceId} (${item.targetModel}).`;
    case "secret_request":
      return `Asked the user for ${item.label}: ${item.secretStatus}.`;
    case "subagent":
      return item.result ?? item.progress ?? item.prompt;
    case "dynamic_tool":
      return jsonText({ toolName: item.toolName, input: item.input, output: item.output });
  }
}

function timelineItem(input: {
  readonly row: OrchestrationV2ThreadProjection["visibleTurnItems"][number];
  readonly maxChars: number;
  readonly textOffset?: number;
  readonly messagesByThreadId: ReadonlyMap<ThreadId, OrchestrationV2ThreadProjection["messages"]>;
}): OrchestratorMcpThreadTimelineItem {
  const text = turnItemText(input.row.item);
  const offset = input.textOffset ?? 0;
  const end = offset + input.maxChars;
  const textTruncated = text !== null && text.length > end;
  const messageId =
    input.row.item.type === "user_message" || input.row.item.type === "assistant_message"
      ? input.row.item.messageId
      : null;
  const message =
    messageId === null
      ? undefined
      : input.messagesByThreadId
          .get(input.row.sourceThreadId)
          ?.find((candidate) => candidate.id === messageId);
  return {
    position: input.row.position,
    visibility: input.row.visibility,
    sourceThreadId: input.row.sourceThreadId,
    itemId: input.row.sourceItemId,
    ...(input.row.item.type === "subagent" ? { subagentId: input.row.item.subagentId } : {}),
    runId: input.row.item.runId,
    messageId,
    createdBy: message?.createdBy ?? null,
    creationSource: message?.creationSource ?? null,
    type: input.row.item.type,
    status: input.row.item.status,
    title: input.row.item.title,
    text: text === null ? null : text.slice(offset, end),
    textTruncated,
    nextTextOffset: textTruncated ? end : null,
    updatedAt: DateTime.formatIso(input.row.item.updatedAt),
  };
}

const make = Effect.gen(function* () {
  const crypto = yield* Crypto.Crypto;
  const serviceScope = yield* Effect.scope;
  // Question cards that already have a background watcher, so repeat calls add none.
  const watchedCards = new Set<string>();
  const threadManagement = yield* ThreadManagementService.ThreadManagementService;
  // Presence is advice for agents; without a shell snapshot the rows list no other chats.
  const liveShells = Effect.suspend(() =>
    threadManagement.getShellSnapshot({ location: "active" }),
  ).pipe(
    Effect.map(
      (snapshot): LiveShells => new Map(snapshot.threads.map((shell) => [shell.id, shell])),
    ),
    Effect.orElseSucceed(() => NO_SHELLS),
  );
  const providerRegistry = yield* ProviderRegistry.ProviderRegistry;
  const providerAdapters = yield* ProviderAdapterRegistry.ProviderAdapterRegistryV2;
  const scheduledTasks = yield* ScheduledTaskService.ScheduledTaskService;
  const projects = yield* ProjectService.ProjectService;
  const taskBoard = yield* TaskBoardService.TaskBoardService;
  // Optional so test compositions without a database skip the ledger.
  const taskLedger = yield* Effect.serviceOption(DelegatedTaskLedger);
  const taskAcceptance = yield* Effect.serviceOption(DelegatedTaskAcceptance);
  // Optional: only a server with a state folder keeps Duty state.
  const dutyConfig = yield* Effect.serviceOption(ServerConfig.ServerConfig);
  const gitWorkflow = yield* Effect.serviceOption(GitWorkflowService.GitWorkflowService);
  const defaultBaseRef = (cwd: string) =>
    Option.isNone(gitWorkflow) ? Effect.succeed("main") : gitWorkflow.value.defaultBaseRef(cwd);
  const threadLaunch = yield* ThreadLaunchService.ThreadLaunchService;

  /** The user's task cards plus the board's view of which Leonidas project each section belongs to. */
  const boardProjects = projects.snapshot.pipe(
    Effect.map((snapshot) => snapshot.projects),
    Effect.mapError((error) =>
      failure("orchestration_error", `Unable to read projects: ${error.message}`),
    ),
  );
  const boardWorkspaceOf = (list: Effect.Success<typeof boardProjects>) =>
    taskBoard.workspace(list).pipe(Effect.mapError(boardTaskFailure));
  const boardWorkspace = Effect.flatMap(boardProjects, boardWorkspaceOf);
  const serverSettings = yield* ServerSettings.ServerSettingsService;
  const subagentRuns = yield* SubagentRuns.SubagentRuns;
  const usageService = yield* UsageService.UsageService;

  /** A caller-named project, which must exist before anything is recorded against it. */
  const requireProject = (projectId: ProjectId) =>
    projects.getById(projectId).pipe(
      Effect.mapError((error) =>
        failure("orchestration_error", `Unable to read project ${projectId}: ${error.message}`),
      ),
      Effect.flatMap(
        Option.match({
          onNone: () =>
            Effect.fail(failure("invalid_request", `Project ${projectId} was not found.`)),
          onSome: Effect.succeed,
        }),
      ),
    );

  /** A client has no thread to inherit a model from, so it falls back to the project default. */
  const projectDefaultModelSelection = (
    project: Effect.Success<ReturnType<typeof requireProject>>,
  ) =>
    project.defaultModelSelection === null
      ? Effect.fail(
          failure(
            "invalid_request",
            `Project ${project.id} has no default model, so this caller cannot pick one for it.`,
          ),
        )
      : Effect.succeed(project.defaultModelSelection);
  const secretRequests = yield* SecretRequests.SecretRequests;

  const requireCapability = (scope: McpInvocationScope) =>
    scope.capabilities.has("orchestration")
      ? Effect.void
      : Effect.fail(
          failure(
            "capability_denied",
            "This MCP credential does not grant orchestration capabilities.",
          ),
        );

  const loadProjection = (threadId: ThreadId) =>
    threadManagement
      .getThreadRecords(
        threadId,
        [
          "runs",
          "messages",
          "subagents",
          "providerThreads",
          "providerTurns",
          "runtimeRequests",
          "contextTransfers",
          "turnItems",
        ],
        { turnItemTypes: [], messageRoles: ["user"] },
      )
      .pipe(
        Effect.mapError((error) =>
          failure(
            "orchestration_error",
            `Unable to read thread ${threadId}: ${errorMessage(error)}`,
          ),
        ),
      );

  const loadProjectThread = (
    projectId: OrchestrationV2ThreadProjection["thread"]["projectId"],
    threadId: ThreadId,
  ) =>
    threadManagement
      .getProjectThreadRecords(
        { projectId, threadId },
        [
          "runs",
          "messages",
          "subagents",
          "providerThreads",
          "providerTurns",
          "runtimeRequests",
          "contextTransfers",
          "turnItems",
        ],
        { turnItemTypes: [], messageRoles: ["user"] },
      )
      .pipe(Effect.mapError(threadManagementFailure));

  /**
   * The caller's own thread and the most it may hand to threads it targets. A
   * thread caller is capped by its own modes; an OAuth client by the ceiling
   * chosen when it was approved.
   */
  const createTries = makeCreateTryCounter();

  const loadCaller = (scope: McpInvocationScope) =>
    Effect.gen(function* () {
      yield* requireCapability(scope);
      if (scope.thread === undefined) {
        return {
          parent: undefined,
          limits: {
            runtimeMode: clientRuntimeModeCeiling(scope.client),
            interactionMode: "default",
          } satisfies { runtimeMode: RuntimeMode; interactionMode: ProviderInteractionMode },
        } as const;
      }
      const parent = yield* loadProjection(scope.thread.threadId);
      return {
        parent,
        limits: {
          runtimeMode: parent.thread.runtimeMode,
          interactionMode: parent.thread.interactionMode,
        },
      } as const;
    });

  /** The caller's own thread, for operations that act as the caller. */
  const loadThreadCaller = (scope: McpInvocationScope, operation: string) =>
    Effect.gen(function* () {
      yield* requireCapability(scope);
      const threadScope = yield* requireThreadScope(scope, operation);
      const parent = yield* loadProjection(threadScope.thread.threadId);
      return { scope: threadScope, parent } as const;
    });

  /** A target project: the one passed, else the calling thread's. */
  const resolveProjectTarget = (
    parent: Pick<OrchestrationV2ThreadProjection, "thread"> | undefined,
    projectId: ProjectId | undefined,
  ) =>
    projectId !== undefined
      ? Effect.succeed(projectId)
      : parent !== undefined
        ? Effect.succeed(parent.thread.projectId)
        : Effect.fail(
            failure(
              "target_required",
              "Pass projectId: this MCP client is not running inside a Leonidas thread.",
            ),
          );

  /** Any live thread in the environment. */
  const loadTargetThread = (threadId: ThreadId) =>
    Effect.gen(function* () {
      const shell = yield* threadManagement
        .getThreadShell(threadId)
        .pipe(Effect.mapError(threadManagementFailure));
      if (shell === null || shell.deletedAt !== null) {
        return yield* failure("thread_not_found", `Thread ${threadId} was not found.`);
      }
      return yield* loadProjectThread(shell.projectId, threadId);
    });

  const loadScopedThread = (scope: McpInvocationScope, threadId: ThreadId) =>
    Effect.gen(function* () {
      const caller = yield* loadCaller(scope);
      const target =
        caller.parent !== undefined && threadId === caller.parent.thread.id
          ? caller.parent
          : yield* loadTargetThread(threadId);
      return { ...caller, target } as const;
    });

  /**
   * A thread caller writes to another thread only while its own run is live,
   * so a credential that outlived its session cannot reach across threads.
   */
  const assertLiveCallerForOtherThread = (
    scope: McpInvocationScope,
    parent: Pick<OrchestrationV2ThreadProjection, "thread" | "runs"> | undefined,
    target: Pick<OrchestrationV2ThreadProjection, "thread">,
  ) =>
    parent === undefined || target.thread.id === parent.thread.id
      ? Effect.void
      : assertLiveCaller(scope, parent);

  /** Scheduled work outside the caller's own project needs the same live run. */
  const assertLiveCallerForOtherProject = (
    scope: McpInvocationScope,
    parent: Pick<OrchestrationV2ThreadProjection, "thread" | "runs"> | undefined,
    projectId: ProjectId,
  ) =>
    parent === undefined || projectId === parent.thread.projectId
      ? Effect.void
      : assertLiveCaller(scope, parent);

  const assertLiveCaller = (
    scope: McpInvocationScope,
    parent: Pick<OrchestrationV2ThreadProjection, "thread" | "runs">,
  ) => {
    const notActive = failure(
      "parent_not_active",
      "The calling provider no longer owns an active thread run.",
    );
    const activeRun = ThreadManagementService.latestActiveRun(parent);
    if (parent.thread.archivedAt === null && activeRun === undefined) {
      // Decide from this one fresh snapshot: a run may have started since `parent` was read.
      return threadManagement.getThreadShell(parent.thread.id).pipe(
        Effect.mapError(threadManagementFailure),
        Effect.flatMap((shell) =>
          isLiveCallerShell(shell, scope.thread?.providerInstanceId)
            ? Effect.void
            : Effect.fail(notActive),
        ),
      );
    }
    return parent.thread.archivedAt !== null ||
      activeRun === undefined ||
      activeRun.providerInstanceId !== scope.thread?.providerInstanceId
      ? Effect.fail(notActive)
      : Effect.void;
  };

  const loadReadableThread = (scope: McpInvocationScope, threadId: ThreadId) =>
    Effect.gen(function* () {
      const { parent } = yield* loadCaller(scope);
      const shell = yield* threadManagement
        .getThreadShell(threadId)
        .pipe(Effect.mapError(threadManagementFailure));
      if (shell === null || shell.deletedAt !== null) {
        return yield* failure("thread_not_found", `Thread ${threadId} is no longer available.`);
      }
      const target = yield* threadManagement
        .getProjectThreadRecords({ projectId: shell.projectId, threadId }, [
          "runs",
          "runtimeRequests",
          "contextTransfers",
        ])
        .pipe(Effect.mapError(threadManagementFailure));
      return { parent, target, shell } as const;
    });

  const loadProviders = providerRegistry.getProviders;

  /**
   * Instance ids the adapter registry resolves — the same lookup a
   * `delegated_task.request` performs when it runs. Capability reporting and
   * target resolution must not advertise a set narrower (or wider) than what
   * dispatch can actually serve.
   */
  const loadOrchestrationCapableInstanceIds = () =>
    providerAdapters.list().pipe(Effect.map((instanceIds) => new Set(instanceIds)));

  /**
   * Background child work may use another connected account only when the
   * provider, exact model, and account identity are compatible. Interactive
   * turns keep their selected account.
   */
  const resolveBackgroundTaskTarget = (input: {
    readonly parent: Pick<
      OrchestrationV2ThreadProjection,
      "thread" | "providerThreads" | "providerTurns"
    >;
    readonly target: OrchestratorMcpTarget | undefined;
    readonly providers: ReadonlyArray<ServerProvider>;
  }) =>
    Effect.gen(function* () {
      const inherited = input.parent.thread.modelSelection;
      if (
        input.target?.providerInstanceId !== undefined ||
        (input.target?.model !== undefined && input.target.model !== inherited.model)
      ) {
        return input.target;
      }

      const currentProvider = input.providers.find(
        (provider) => provider.instanceId === inherited.instanceId,
      );
      if (currentProvider === undefined) return input.target;
      const driverKind = currentProvider.driver;
      if (input.target?.driverKind !== undefined && input.target.driverKind !== driverKind) {
        return input.target;
      }

      const orchestrationCapableInstanceIds = yield* loadOrchestrationCapableInstanceIds();
      const identityKeys = (provider: ServerProvider): readonly string[] =>
        [provider.auth.email, provider.usageLimits?.credentialFingerprint]
          .flatMap((value) => (value === undefined ? [] : [value.trim().toLowerCase()]))
          .filter((value, index, values) => value.length > 0 && values.indexOf(value) === index);
      const quotaWindows = (provider: ServerProvider): readonly QuotaWindowSnapshot[] =>
        (provider.usageLimits?.windows ?? []).map((window) => ({
          usedPercent: window.usedPercent,
          ...(window.resetsAt === undefined ? {} : { resetsAt: window.resetsAt }),
          ...(window.tokenEstimate === undefined
            ? {}
            : {
                tokenEstimate: {
                  status: window.tokenEstimate.status,
                  ...(window.tokenEstimate.remainingTokens === undefined
                    ? {}
                    : { remainingTokens: window.tokenEstimate.remainingTokens }),
                  ...(window.tokenEstimate.capacityTokens === undefined
                    ? {}
                    : { capacityTokens: window.tokenEstimate.capacityTokens }),
                },
              }),
        }));
      const isRateLimited = (provider: ServerProvider): boolean =>
        /rate.?limit.{0,30}(?:reached|exceeded)|usage.{0,30}limit.{0,30}(?:reached|exceeded)|quota.{0,30}(?:exhausted|exceeded|reached)|limit.{0,30}(?:reached|exceeded)|out of usage/i.test(
          provider.message ?? "",
        );
      const asCandidate = (provider: ServerProvider): PredictiveQuotaAccountCandidate => ({
        providerInstanceId: provider.instanceId,
        accountLabel: provider.auth.label ?? provider.displayName ?? provider.driver,
        driverKind: provider.driver,
        identityKeys: identityKeys(provider),
        modelIds: provider.models.map((model) => model.slug),
        windows: quotaWindows(provider),
        isRateLimited: isRateLimited(provider),
      });
      const asProfile = (provider: ServerProvider): SwarmAccountProfile => ({
        providerInstanceId: provider.instanceId,
        driverKind: provider.driver,
        identityKeys: identityKeys(provider),
        modelIds: provider.models.map((model) => model.slug),
        windows: quotaWindows(provider),
        available:
          orchestrationCapableInstanceIds.has(provider.instanceId) &&
          providerConstraints(provider, true).length === 0 &&
          provider.models.some((model) => model.slug === inherited.model),
        isRateLimited: isRateLimited(provider),
      });

      const compatibleProviders = input.providers.filter(
        (provider) =>
          provider.driver === driverKind &&
          provider.models.some((model) => model.slug === inherited.model) &&
          invalidOptionSelections(
            input.target?.options ?? inherited.options ?? [],
            provider.models.find((model) => model.slug === inherited.model)?.capabilities
              ?.optionDescriptors,
          ).length === 0,
      );
      const current = asCandidate(currentProvider);
      const availableAlternates = compatibleProviders.filter(
        (provider) =>
          provider.instanceId !== currentProvider.instanceId &&
          orchestrationCapableInstanceIds.has(provider.instanceId) &&
          providerConstraints(provider, true).length === 0,
      );
      const candidates = availableAlternates.map(asCandidate);
      const rootProviderThreadIds = new Set(
        input.parent.providerThreads
          .filter(
            (providerThread) =>
              providerThread.providerInstanceId === currentProvider.instanceId &&
              providerThread.ownerNodeId === null,
          )
          .map((providerThread) => providerThread.id),
      );
      const recentTurnTokenUsages = input.parent.providerTurns
        .filter(
          (turn) =>
            rootProviderThreadIds.has(turn.providerThreadId) &&
            turn.turnTokenUsage?.usageStatus === "complete",
        )
        .slice(-5)
        .flatMap((turn) => {
          const usage = turn.turnTokenUsage;
          return usage?.usageStatus === "complete" ? [usage.inputTokens + usage.outputTokens] : [];
        });
      const nowMs = yield* Clock.currentTimeMillis;
      const prediction = evaluatePredictiveQuota({
        currentAccount: current,
        candidateAccounts: candidates,
        recentTurnTokenUsages,
        nowMs,
      });
      const profiles = compatibleProviders.map(asProfile);
      const multiplexed = selectOptimalSwarmAccount({
        accounts: profiles,
        currentInstanceId: currentProvider.instanceId,
        driverKind,
        modelId: inherited.model,
        nowMs,
      });
      const selectedInstanceId =
        prediction.recommendedAccount?.providerInstanceId ??
        multiplexed?.selectedAccount.providerInstanceId;
      if (selectedInstanceId !== undefined) {
        const selectedProvider = input.providers.find(
          (provider) => provider.instanceId === selectedInstanceId,
        );
        if (selectedProvider === undefined) return input.target;
        return {
          providerInstanceId: selectedProvider.instanceId,
          model: inherited.model,
          ...((input.target?.options ?? inherited.options) === undefined
            ? {}
            : { options: input.target?.options ?? inherited.options }),
        } satisfies OrchestratorMcpTarget;
      }
      if (prediction.exhaustionRisk === "exhausted") {
        return yield* failure(
          "provider_unavailable",
          "The current provider account is out of quota, and no other available account with the same model can run this delegated task.",
        );
      }
      return input.target;
    });

  /**
   * Provider snapshots only re-probe while a client is in the foreground, so an
   * unattended agent can see a provider as unavailable after it was fixed.
   * Re-probe the requested instance once before refusing it.
   */
  const resolveTargetRechecking = (input: Parameters<typeof resolveTarget>[0]) => {
    const instanceId =
      input.target?.providerInstanceId ??
      (input.target?.driverKind === undefined
        ? input.parent.thread.modelSelection.instanceId
        : undefined);
    const resolved = resolveTarget(input);
    if (instanceId === undefined) return resolved;
    return resolved.pipe(
      Effect.catchIf(
        (error) => error.code === "provider_unavailable",
        () =>
          providerRegistry
            .refreshInstance(instanceId)
            .pipe(Effect.flatMap((providers) => resolveTarget({ ...input, providers }))),
      ),
    );
  };

  const resolveTarget = (input: {
    readonly parent: Pick<OrchestrationV2ThreadProjection, "thread">;
    readonly target: OrchestratorMcpTarget | undefined;
    readonly providers: ReadonlyArray<ServerProvider>;
  }): Effect.Effect<ResolvedTarget, OrchestratorMcpFailure> =>
    Effect.gen(function* () {
      const requestedInstanceId = input.target?.providerInstanceId;
      const requestedDriver = input.target?.driverKind;
      const orchestrationCapableInstanceIds = yield* loadOrchestrationCapableInstanceIds();
      let instanceId = requestedInstanceId;

      if (instanceId === undefined && requestedDriver !== undefined) {
        const candidates = input.providers.filter(
          (provider) =>
            provider.driver === requestedDriver &&
            orchestrationCapableInstanceIds.has(provider.instanceId),
        );
        if (candidates.length === 0) {
          return yield* failure(
            "provider_unavailable",
            `No V2 provider adapter is registered for driver ${requestedDriver}.`,
          );
        }
        // Inherit the parent's instance only when it can actually serve the
        // child; an unavailable parent yields to a healthy instance of the
        // requested driver rather than failing the delegation.
        const inheritedCandidate = candidates.find(
          (candidate) =>
            candidate.instanceId === input.parent.thread.modelSelection.instanceId &&
            providerConstraints(candidate, true).length === 0,
        );
        const availableCandidate = candidates.find(
          (candidate) => providerConstraints(candidate, true).length === 0,
        );
        instanceId = inheritedCandidate?.instanceId ?? availableCandidate?.instanceId;
        if (instanceId === undefined) {
          return yield* failure(
            "provider_unavailable",
            `No available V2 provider instance for driver ${requestedDriver}.`,
          );
        }
      }
      instanceId ??= input.parent.thread.modelSelection.instanceId;

      const provider = input.providers.find((candidate) => candidate.instanceId === instanceId);
      if (provider === undefined) {
        return yield* failure(
          "provider_unavailable",
          `Provider instance ${instanceId} is not registered.`,
        );
      }
      if (requestedDriver !== undefined && provider.driver !== requestedDriver) {
        return yield* failure(
          "invalid_request",
          `Provider instance ${instanceId} uses driver ${provider.driver}, not ${requestedDriver}.`,
        );
      }
      const constraints = providerConstraints(
        provider,
        orchestrationCapableInstanceIds.has(provider.instanceId),
      );
      if (constraints.length > 0) {
        return yield* failure(
          "provider_unavailable",
          `Provider ${instanceId} cannot run a child task: ${constraints.join(" ")}`,
        );
      }

      const inheritedSelection = input.parent.thread.modelSelection;
      const requestedModel = input.target?.model;
      const model =
        requestedModel ??
        (instanceId === inheritedSelection.instanceId
          ? inheritedSelection.model
          : provider?.models[0]?.slug);
      if (model === undefined) {
        return yield* failure(
          "model_unavailable",
          `Provider ${instanceId} has no model available for inheritance.`,
        );
      }
      if (
        requestedModel !== undefined &&
        provider !== undefined &&
        provider.models.length > 0 &&
        !provider.models.some((candidate) => candidate.slug === requestedModel)
      ) {
        return yield* failure(
          "model_unavailable",
          `Model ${requestedModel} is not advertised by provider ${instanceId}.`,
        );
      }

      const requestedOptions = input.target?.options;
      if (requestedOptions !== undefined) {
        const descriptors = provider.models.find((candidate) => candidate.slug === model)
          ?.capabilities?.optionDescriptors;
        const invalid = invalidOptionSelections(requestedOptions, descriptors);
        if (invalid.length > 0) {
          return yield* failure(
            "invalid_request",
            `Model ${model} on provider ${instanceId} rejected options: ${invalid.join(" ")}`,
          );
        }
      }

      return {
        modelSelection:
          instanceId === inheritedSelection.instanceId &&
          model === inheritedSelection.model &&
          requestedOptions === undefined
            ? inheritedSelection
            : requestedOptions === undefined
              ? { instanceId, model }
              : { instanceId, model, options: requestedOptions },
        supportedRuntimeModes: provider.supportedRuntimeModes,
      };
    });

  const requestKey = (clientRequestId: string | undefined): Effect.Effect<string> =>
    clientRequestId === undefined
      ? crypto.randomUUIDv4().pipe(Effect.orDie)
      : Effect.succeed(clientRequestId);

  const readTask = (
    scope: McpThreadInvocationScope,
    taskId: NodeId,
    waitTimedOut = false,
    acknowledgeTerminal = false,
    acknowledgementOperation = "task-status-acknowledge",
  ): Effect.Effect<OrchestratorMcpDelegateTaskResult, OrchestratorMcpFailure> =>
    Effect.gen(function* () {
      yield* requireCapability(scope);
      const parentProjection = yield* loadProjection(scope.thread.threadId);
      const task = parentProjection.subagents.find(
        (candidate) =>
          candidate.id === taskId &&
          candidate.origin === "app_owned" &&
          candidate.threadId === scope.thread.threadId,
      );
      if (task === undefined || task.childThreadId === null) {
        return yield* failure(
          "task_not_found",
          `Delegated task ${taskId} does not belong to thread ${scope.thread.threadId}.`,
        );
      }
      const childControls = yield* threadManagement
        .getThreadRecords(
          task.childThreadId,
          [
            "runs",
            "messages",
            "contextTransfers",
            "subagents",
            "providerThreads",
            "providerTurns",
            "runtimeRequests",
            "nodes",
          ],
          { messageRoles: ["user"], omitSettledLeafNodes: true },
        )
        .pipe(Effect.mapError(threadManagementFailure));
      const childRun = delegatedTaskRun(childControls, task);
      const terminalRun = latestTerminalResultRun(childControls, childRun);
      const progress = delegatedTaskProgress(childControls);
      const taskResultRun =
        childRun?.delegatedTaskId === task.id
          ? childControls.runs
              .filter((run) => run.delegatedTaskId === task.id)
              .toSorted((a, b) => b.ordinal - a.ordinal)[0]
          : progress.resultRun;
      const taskWorkState =
        childRun?.delegatedTaskId === task.id
          ? isTerminalTaskStatus(taskStatusForRun(taskResultRun))
            ? "result_available"
            : "working"
          : progress.state;
      const resultRunIds = [
        ...new Set(
          [taskResultRun?.id, terminalRun?.id].filter((id): id is RunId => id !== undefined),
        ),
      ];
      const resultRecords = yield* threadManagement
        .getThreadRecords(task.childThreadId, ["messages", "turnItems"], {
          messageRoles: ["assistant"],
          messageRunIds: resultRunIds,
          turnItemRunIds: resultRunIds,
          turnItemTypes: ["assistant_message", "error"],
        })
        .pipe(Effect.mapError(threadManagementFailure));
      const childProjection = {
        ...childControls,
        messages: [...childControls.messages, ...resultRecords.messages],
        turnItems: resultRecords.turnItems,
      };
      // A restart cut the child's run and its continuation has not settled, or
      // the child started working again after this read.
      const heldForRestart =
        task.result === null &&
        taskWorkState === "result_available" &&
        (yield* threadManagement
          .delegatedTaskResultPending(task.childThreadId, childRun?.delegatedTaskId)
          .pipe(Effect.mapError(threadManagementFailure)));
      const workState =
        task.result !== null ? "result_available" : heldForRestart ? "working" : taskWorkState;
      const status =
        task.result !== null
          ? taskStatusForRun(
              task.status === "completed" ||
                task.status === "failed" ||
                task.status === "cancelled" ||
                task.status === "interrupted"
                ? { status: task.status }
                : childRun,
            )
          : workState === "result_available"
            ? taskStatusForRun(taskResultRun ?? childRun)
            : taskStatusForRun(taskResultRun ?? childRun) === "queued"
              ? "queued"
              : "running";
      const derivedResult =
        task.result !== null
          ? task.result
          : taskResultRun !== undefined && isTerminalTaskStatus(status)
            ? subagentResultForRun(childProjection, taskResultRun).text
            : null;
      const resultTransfers = parentProjection.contextTransfers.filter(
        (transfer) =>
          transfer.type === "subagent_result" &&
          transfer.sourceThreadId === task.childThreadId &&
          transfer.targetThreadId === scope.thread.threadId,
      );
      const resultTransferForRun = (run: OrchestrationV2Run | undefined) =>
        !canExposeTaskRunResult(run)
          ? null
          : (resultTransfers.find((transfer) => transfer.sourcePoint.runId === run.id) ??
            (run.id === childRun?.id
              ? resultTransfers.find((transfer) => transfer.sourcePoint.runId === undefined)
              : undefined) ??
            null);
      const resultTransfer = taskResultTransfer(parentProjection, childProjection, task) ?? null;
      const terminalStatus = terminalRun === undefined ? null : taskStatusForRun(terminalRun);
      // The check runs once, when the child completes, in its worktree. A shared-folder child
      // uses the project root; a worktree child with no path fails instead.
      const acceptance =
        Option.isSome(taskAcceptance) && status === "completed"
          ? yield* Effect.gen(function* () {
              const worktreePath = task.worktreePath ?? childProjection.thread.worktreePath ?? null;
              // Only a shared-folder child needs the project root.
              const root =
                worktreePath !== null
                  ? null
                  : yield* projects.getById(childProjection.thread.projectId).pipe(
                      Effect.map((project) =>
                        Option.isSome(project) ? project.value.workspaceRoot : null,
                      ),
                      Effect.orElseSucceed(() => null),
                    );
              const cwd = checkFolder({ ...task, worktreePath }, root);
              return yield* taskAcceptance.value.evaluate(
                task.id,
                cwd,
                DateTime.formatIso(yield* DateTime.now),
              );
            })
          : Option.none();
      const response = {
        taskId: task.id,
        childThreadId: task.childThreadId,
        childRunId: childRun?.id ?? null,
        childNodeId: task.id,
        status,
        workState,
        hasPendingChildRuns: hasPendingChildRuns(childProjection, childRun),
        providerInstanceId: task.providerInstanceId,
        ...(childRun?.modelSelection?.options === undefined
          ? {}
          : { options: childRun.modelSelection.options }),
        model: task.model,
        ...(task.routingReason === undefined ? {} : { routingReason: task.routingReason }),
        summary: derivedResult,
        resultContextTransferId: resultTransfer?.id ?? null,
        latestTerminalRunId: terminalRun?.id ?? null,
        latestTerminalStatus:
          terminalStatus !== null && isTerminalTaskStatus(terminalStatus) ? terminalStatus : null,
        latestTerminalSummary: canExposeTaskRunResult(terminalRun)
          ? terminalRun.id === childRun?.id
            ? derivedResult
            : subagentResultForRun(childProjection, terminalRun).text
          : null,
        latestTerminalResultContextTransferId: resultTransferForRun(terminalRun)?.id ?? null,
        hasPendingQuestion:
          !isTerminalTaskStatus(status) &&
          childControls.runtimeRequests.some(
            (request) =>
              request.kind === "user_input" &&
              request.status === "pending" &&
              (request.responseCapability.type === "live" ||
                request.responseCapability.type === "mcp"),
          ),
        pendingApproval:
          isTerminalTaskStatus(status) || task.completionDelivery?.state === "disposed"
            ? null
            : pendingTaskApproval(childControls, task.id, childRun),
        waitTimedOut,
        worktreePath: task.worktreePath ?? childProjection.thread.worktreePath ?? null,
        branch: task.branch ?? childProjection.thread.branch ?? null,
        usage: delegatedTaskUsage(
          childControls.providerTurns ?? [],
          childControls.runs,
          yield* DateTime.now,
        ),
        ...(Option.isSome(acceptance) ? { acceptance: acceptance.value } : {}),
      } satisfies OrchestratorMcpDelegateTaskResult;
      if (Option.isSome(taskLedger) && isTerminalTaskStatus(status)) {
        yield* taskLedger.value.record({
          taskId: task.id,
          parentThreadId: scope.thread.threadId,
          childThreadId: task.childThreadId,
          providerInstanceId: task.providerInstanceId,
          model: task.model ?? "",
          status,
          usage: response.usage,
          branch: response.branch,
          recordedAt: DateTime.formatIso(yield* DateTime.now),
        });
      }
      if (
        acknowledgeTerminal &&
        isTerminalTaskStatus(status) &&
        task.completionDelivery?.state !== "acknowledged" &&
        task.completionDelivery?.state !== "disposed"
      ) {
        const observingRun = ThreadManagementService.latestActiveRun(parentProjection);
        const acknowledgementRequestKey = yield* requestKey(undefined);
        yield* threadManagement
          .dispatch({
            type: "delegated_task.completion-delivery.acknowledge",
            commandId: stableCommandId({
              scope,
              requestKey: acknowledgementRequestKey,
              operation: acknowledgementOperation,
            }),
            parentThreadId: scope.thread.threadId,
            taskId,
            observedByRunId:
              observingRun?.providerInstanceId === scope.thread.providerInstanceId
                ? observingRun.id
                : null,
          })
          .pipe(
            Effect.mapError((error) =>
              failure(
                "orchestration_error",
                `Unable to acknowledge delegated task ${taskId}: ${errorMessage(error)}`,
              ),
            ),
          );
      }
      return response;
    });

  // Re-read the task only when an event on the parent or child thread can
  // change its status, instead of polling the projections every 50 ms.
  const waitForTask = (scope: McpThreadInvocationScope, taskId: NodeId, timeoutMs: number) =>
    Effect.gen(function* () {
      const streamError = (error: unknown) =>
        failure(
          "orchestration_error",
          `Unable to watch delegated task ${taskId}: ${errorMessage(error)}`,
        );
      // Sequences are global, so one cursor taken before the first read
      // replays anything either thread records after it.
      const afterSequence = yield* threadManagement
        .getThreadEventSequence(scope.thread.threadId)
        .pipe(Effect.mapError(streamError));
      const initial = yield* readTask(scope, taskId, false, true);
      if (endsTaskWait(initial)) return Option.some(initial);
      // One stream per event type, so transcript events never fill a buffer.
      return yield* Stream.mergeAll(
        TASK_WAKE_EVENTS.map(({ thread, eventType }) =>
          threadManagement.streamStoredEventsFrom({
            threadId: thread === "parent" ? scope.thread.threadId : initial.childThreadId,
            afterSequence,
            eventType,
          }),
        ),
        { concurrency: "unbounded" },
      ).pipe(
        Stream.mapError(streamError),
        Stream.mapEffect(() => readTask(scope, taskId, false, true)),
        Stream.filter(endsTaskWait),
        Stream.runHead,
      );
    }).pipe(Effect.timeoutOption(Duration.millis(timeoutMs)), Effect.map(Option.flatten));

  /**
   * The modes a task's runs execute at: its own, or for a task bound to a
   * thread, also that thread's modes as they are now, since its runs are
   * messages to that thread.
   */
  const scheduledTaskRunModes = (task: ScheduledTask) =>
    Effect.gen(function* () {
      const modes = [{ runtimeMode: task.runtimeMode, interactionMode: task.interactionMode }];
      if (task.threadId === null) return modes;
      const bound = yield* threadManagement
        .getThreadShell(task.threadId)
        .pipe(Effect.mapError(threadManagementFailure));
      return bound === null || bound.deletedAt !== null ? modes : [...modes, bound];
    });

  const withinLimits = (
    limits: {
      readonly runtimeMode: RuntimeMode;
      readonly interactionMode: ProviderInteractionMode;
    },
    modes: { readonly runtimeMode: RuntimeMode; readonly interactionMode: ProviderInteractionMode },
  ) =>
    runtimeModeRank(modes.runtimeMode) <= runtimeModeRank(limits.runtimeMode) &&
    interactionModeRank(modes.interactionMode) <= interactionModeRank(limits.interactionMode);

  /**
   * A task as the caller may see it. Its webhook URL starts runs, so only a
   * caller that may start one sees it: never a client approved for read-only
   * access, and a thread caller only with a live turn, at modes covering every
   * mode the task runs at.
   */
  const summarizeScheduledTask = (
    scope: McpInvocationScope,
    caller: {
      readonly parent: Pick<OrchestrationV2ThreadProjection, "thread" | "runs"> | undefined;
      readonly limits: {
        readonly runtimeMode: RuntimeMode;
        readonly interactionMode: ProviderInteractionMode;
      };
    },
    task: ScheduledTask,
  ) =>
    Effect.gen(function* () {
      const live =
        caller.parent === undefined
          ? scope.client?.access !== "read-only"
          : Exit.isSuccess(yield* Effect.exit(assertLiveCaller(scope, caller.parent)));
      // This runs after a save, so a failed lookup of the bound thread hides
      // the webhook URL instead of reporting a saved task as an error.
      const modes = yield* scheduledTaskRunModes(task).pipe(Effect.option);
      return scheduledTaskSummary(
        task,
        live &&
          Option.isSome(modes) &&
          modes.value.every((mode) => withinLimits(caller.limits, mode)),
      );
    });

  /**
   * A scheduled task the caller may change: one whose runs execute at modes no
   * broader than the caller's own, so editing its prompt cannot run work above
   * the caller's limits.
   */
  const loadScheduledTask = (
    scheduledTaskId: ScheduledTask["id"],
    limits: {
      readonly runtimeMode: RuntimeMode;
      readonly interactionMode: ProviderInteractionMode;
    },
  ): Effect.Effect<ScheduledTask, OrchestratorMcpFailure> =>
    Effect.gen(function* () {
      const { tasks } = yield* scheduledTasks
        .list()
        .pipe(
          Effect.mapError((error) =>
            failure("orchestration_error", `Could not load scheduled task: ${error.message}`),
          ),
        );
      const task = tasks.find((candidate) => candidate.id === scheduledTaskId);
      if (task === undefined) {
        return yield* failure("task_not_found", `Scheduled task ${scheduledTaskId} was not found.`);
      }
      for (const modes of yield* scheduledTaskRunModes(task)) {
        yield* resolveRuntimeMode(limits.runtimeMode, modes.runtimeMode);
        yield* resolveInteractionMode(limits.interactionMode, modes.interactionMode);
      }
      return task;
    });

  return OrchestratorMcpService.of({
    scheduleTask: (scope, input) =>
      Effect.gen(function* () {
        const { parent, limits } = yield* loadCaller(scope);
        const projectId = yield* resolveProjectTarget(parent, input.projectId);
        yield* assertLiveCallerForOtherProject(scope, parent, projectId);
        const project = yield* requireProject(projectId);
        // Binding means "wake this thread", which only a thread caller in that project has.
        const bindToCurrentThread =
          input.bindToCurrentThread ??
          (parent !== undefined && parent.thread.projectId === projectId);
        if (
          bindToCurrentThread &&
          (parent === undefined || parent.thread.projectId !== projectId)
        ) {
          return yield* failure(
            "invalid_request",
            parent === undefined
              ? "bindToCurrentThread needs an agent running inside a Leonidas thread."
              : "bindToCurrentThread binds to this thread, which belongs to a different project.",
          );
        }
        const modelSelection =
          parent?.thread.modelSelection ?? (yield* projectDefaultModelSelection(project));
        const derivedTitle = input.prompt.split("\n")[0]?.trim() ?? "";
        const title =
          input.title ?? (derivedTitle.length > 0 ? derivedTitle.slice(0, 80) : "Scheduled task");
        const upsertInput: ScheduledTaskUpsertInput = {
          title,
          prompt: input.prompt,
          enabled: input.enabled ?? true,
          schedule: input.schedule,
          projectId,
          threadId: bindToCurrentThread && parent !== undefined ? parent.thread.id : null,
          workspaceStrategy: yield* scheduledTaskWorkspaceStrategy(
            bindToCurrentThread,
            defaultBaseRef(project.workspaceRoot),
          ),
          modelSelection,
          // Runs start while nobody watches, so a new task never inherits full access.
          runtimeMode:
            runtimeModeRank(limits.runtimeMode) > runtimeModeRank("auto")
              ? "auto"
              : limits.runtimeMode,
          interactionMode: limits.interactionMode,
          createdBy: "agent",
          creationSource: "mcp",
          // Scope the idempotency key by provider session so two callers
          // reusing the same clientRequestId cannot collide on one task row.
          ...(input.clientRequestId === undefined
            ? {}
            : {
                commandId: stableCommandId({
                  scope,
                  requestKey: input.clientRequestId,
                  operation: "schedule-task",
                }),
              }),
        };
        const { task } = yield* scheduledTasks
          .upsert(upsertInput)
          .pipe(
            Effect.mapError((error) =>
              failure("orchestration_error", `Could not schedule task: ${error.message}`),
            ),
          );
        return yield* summarizeScheduledTask(scope, { parent, limits }, task);
      }),
    listScheduledTasks: (scope, input) =>
      Effect.gen(function* () {
        const { parent, limits } = yield* loadCaller(scope);
        const projectId = input.projectId ?? parent?.thread.projectId;
        const { tasks } = yield* scheduledTasks
          .list()
          .pipe(
            Effect.mapError((error) =>
              failure("orchestration_error", `Could not list scheduled tasks: ${error.message}`),
            ),
          );
        return {
          tasks: yield* Effect.forEach(
            tasks.filter((task) => projectId === undefined || task.projectId === projectId),
            (task) => summarizeScheduledTask(scope, { parent, limits }, task),
          ),
        };
      }),
    boardTaskList: (scope, input) =>
      Effect.gen(function* () {
        const { parent } = yield* loadCaller(scope);
        const workspace = yield* boardWorkspace;
        const self = scope.thread?.threadId;
        const thisChat = input.thisChat === true;
        // A chat's card may sit in another project, so thisChat ignores the caller's project.
        const slug = thisChat
          ? input.projectSlug
          : (input.projectSlug ?? callerBoardSlug(workspace, parent?.thread.projectId));
        const statuses =
          input.status === undefined || input.status.length === 0
            ? BOARD_OPEN_STATUSES
            : input.status;
        const query = input.query?.toLowerCase();
        const live = yield* liveShells;
        const matching = workspace.tasks
          .filter(
            (task) =>
              statuses.includes(task.status) &&
              (slug === undefined || task.projectSlug === slug) &&
              (input.mine !== true || task.claimedBy === workspace.member) &&
              (!thisChat || (self !== undefined && linkedThreadIds(task).includes(self))) &&
              (query === undefined ||
                task.title.toLowerCase().includes(query) ||
                task.id.toLowerCase().includes(query)),
          )
          .toSorted(compareBoardTasks);
        return {
          member: workspace.member,
          total: matching.length,
          tasks: matching
            .slice(0, input.limit ?? BOARD_DEFAULT_LIMIT)
            .map((task) => boardTaskRow(task, live, self)),
        };
      }),
    boardTaskGet: (scope, input) =>
      Effect.gen(function* () {
        yield* loadCaller(scope);
        const workspace = yield* boardWorkspace;
        const task = workspace.tasks.find((candidate) => candidate.id === input.taskId);
        if (task === undefined) {
          return yield* failure("task_not_found", `No task card ${input.taskId} was found.`);
        }
        return boardTaskDetail(task, yield* liveShells, scope.thread?.threadId);
      }),
    boardTaskUpdate: (scope, input) =>
      Effect.gen(function* () {
        const { parent } = yield* loadCaller(scope);
        if (input.claim === true && input.release === true) {
          return yield* failure("invalid_request", "claim and release cannot both be true.");
        }
        const projectList = yield* boardProjects;
        const workspace = yield* boardWorkspaceOf(projectList);
        const existing = workspace.tasks.find((candidate) => candidate.id === input.taskId);
        const status =
          input.status ??
          (input.claim === true && existing?.status === "todo" ? "in_progress" : undefined);
        // Linking the chat makes its run end move an in-progress card to review, so only an
        // update that takes up the card links it. A note or stopping point alone does not.
        const takesUp =
          input.claim !== undefined ||
          input.release !== undefined ||
          status !== undefined ||
          input.check !== undefined ||
          input.verified !== undefined;
        const agent = {
          ...(scope.thread === undefined
            ? {}
            : {
                providerInstanceId: scope.thread.providerInstanceId,
                ...(takesUp ? { threadId: scope.thread.threadId } : {}),
              }),
          ...(parent === undefined ? {} : { model: parent.thread.modelSelection.model }),
        };
        const updated = yield* taskBoard
          .cardUpdate(
            {
              taskId: input.taskId,
              actor: workspace.member,
              ...(Object.keys(agent).length === 0 ? {} : { agent }),
              ...(status === undefined ? {} : { status }),
              ...(input.priority === undefined ? {} : { priority: input.priority }),
              ...(input.due === undefined ? {} : { due: input.due }),
              ...(input.milestone === undefined ? {} : { milestone: input.milestone }),
              ...(input.projectSlug === undefined ? {} : { projectSlug: input.projectSlug }),
              ...(input.projectId === undefined ? {} : { projectId: input.projectId }),
              ...(input.note === undefined ? {} : { note: input.note }),
              ...(input.check === undefined ? {} : { check: input.check }),
              ...(input.stoppingPoint === undefined ? {} : { stoppingPoint: input.stoppingPoint }),
              ...(input.verified === undefined ? {} : { verified: input.verified }),
              ...(input.claim === true
                ? { claimedBy: workspace.member }
                : input.release === true
                  ? { claimedBy: null }
                  : {}),
            },
            projectList,
          )
          .pipe(Effect.mapError(boardTaskFailure));
        const self = scope.thread?.threadId;
        const draft = taskMoveDraft({
          task: updated,
          from: existing?.status,
          to: updated.status,
          agent: scope.thread?.providerInstanceId ?? "Agent",
          threadId: self,
          note: input.note,
          at: updated.updatedAt,
        });
        if (draft !== null) {
          // The card is written; a lost notice must not fail the agent's update.
          yield* taskBoard.aiosRoot(projectList).pipe(
            Effect.flatMap((root) => appendDraft(root, draft)),
            Effect.catchTags({
              FeedEventError: (error) =>
                Effect.logWarning("Could not write the task notice", { error: error.message }),
            }),
          );
        }
        const row = boardTaskRow(updated, yield* liveShells, self);
        const takes = input.claim === true || status === "in_progress";
        return takes && row.otherChats.length > 0
          ? {
              ...row,
              warning: `Other chats work on this card now: ${row.otherChats
                .map((chat) => chat.title)
                .join(", ")}. Do not repeat their work; read the card history first.`,
            }
          : row;
      }),
    boardTaskCreate: (scope, input) =>
      Effect.gen(function* () {
        const { parent } = yield* loadCaller(scope);
        const projectList = yield* boardProjects;
        const workspace = yield* boardWorkspaceOf(projectList);
        const slug = input.projectSlug ?? callerBoardSlug(workspace, parent?.thread.projectId);
        // The create check: a bad card gets its errors back and the agent tries again. After the
        // third failed try the card is saved and flagged, so no work item is lost.
        const check = checkNewCard({ title: input.title, description: input.description });
        const tryKey = createTryKey(scope.thread?.threadId ?? "no-thread", input.title);
        let checkFailed: string | undefined;
        if (check.ok) {
          createTries.clear(tryKey);
        } else {
          const failedTries = createTries.fail(tryKey);
          if (failedTries < CREATE_CHECK_MAX_TRIES) {
            return yield* failure(
              "invalid_request",
              `Create check failed (try ${failedTries} of ${CREATE_CHECK_MAX_TRIES}). ${check.errors.join(" ")}`,
            );
          }
          createTries.clear(tryKey);
          checkFailed = check.errors.join(" ");
        }
        // Duty runs only: the daily new-card cap refuses, and duplicates and loops flag the card.
        const dutyDir = Option.map(dutyConfig, (config) => config.stateDir);
        const duty = Option.isNone(dutyDir)
          ? { refuse: null, flags: [] as ReadonlyArray<string> }
          : guardNewCard(dutyDir.value, workspace.tasks, scope.thread?.threadId, input, new Date());
        if (duty.refuse !== null) return yield* failure("invalid_request", duty.refuse);
        checkFailed =
          [checkFailed, ...duty.flags].filter((part) => part !== undefined).join(" ") || undefined;
        const created = yield* taskBoard
          .cardCreate(
            {
              title: input.title,
              actor: workspace.member,
              ...(scope.thread === undefined ? {} : { createdByThreadId: scope.thread.threadId }),
              ...(checkFailed === undefined ? {} : { checkFailed }),
              ...(input.parent === undefined ? {} : { parent: input.parent }),
              ...(input.request === undefined ? {} : { request: input.request }),
              ...(input.domain === undefined ? {} : { domain: input.domain }),
              ...(input.description === undefined ? {} : { description: input.description }),
              ...(input.due === undefined ? {} : { due: input.due }),
              ...(input.milestone === undefined ? {} : { milestone: input.milestone }),
              ...(input.priority === undefined ? {} : { priority: input.priority }),
              ...(slug === undefined ? {} : { projectSlug: slug }),
            },
            projectList,
          )
          .pipe(Effect.mapError(boardTaskFailure));
        if (Option.isSome(dutyDir))
          noteCreatedCard(dutyDir.value, scope.thread?.threadId, created.id, new Date());
        // The lane comes from the AIOS's own gate script. A failed write must not lose the card.
        const lane = yield* taskBoard.cardLane(created).pipe(Effect.orElseSucceed(() => null));
        const row = boardTaskRow(created);
        return lane === "grill"
          ? {
              ...row,
              warning:
                "The Delegation Gate set lane grill. An agent cannot run this card until its Done when claims are testable and no decision stays open.",
            }
          : row;
      }),
    // The tool schema already checked the fields; this stamps and appends.
    eventEmit: (_scope, input) =>
      boardProjects.pipe(
        Effect.flatMap((list) => taskBoard.aiosRoot(list)),
        Effect.flatMap((root) => appendDraft(root, input)),
        Effect.catchTags({
          FeedEventError: (error) => Effect.fail(failure("invalid_request", error.message)),
        }),
      ),
    focusList: (scope, input) =>
      Effect.gen(function* () {
        const { parent } = yield* loadCaller(scope);
        const snapshot = yield* taskBoard.focus(yield* boardProjects);
        const projectId = parent?.thread.projectId;
        if (input.all === true) return snapshot;
        return {
          ...snapshot,
          sections: snapshot.sections.filter(
            (section) =>
              section.slug === null || (projectId !== undefined && section.projectId === projectId),
          ),
        };
      }),
    focusCheck: (scope, input) =>
      Effect.gen(function* () {
        yield* loadCaller(scope);
        return yield* taskBoard
          .focusUpdate(
            { op: "set_done", id: input.id, done: input.done ?? true },
            yield* boardProjects,
          )
          .pipe(Effect.mapError(boardTaskFailure));
      }),
    updateScheduledTask: (scope, input) =>
      Effect.gen(function* () {
        const { parent, limits } = yield* loadCaller(scope);
        const existing = yield* loadScheduledTask(input.scheduledTaskId, limits);
        yield* assertLiveCallerForOtherProject(scope, parent, existing.projectId);
        if (
          input.bindToCurrentThread === true &&
          (parent === undefined || parent.thread.projectId !== existing.projectId)
        ) {
          return yield* failure(
            "invalid_request",
            parent === undefined
              ? "bindToCurrentThread needs an agent running inside a Leonidas thread."
              : "bindToCurrentThread binds to this thread, which belongs to a different project.",
          );
        }
        const threadId =
          input.bindToCurrentThread === undefined
            ? existing.threadId
            : input.bindToCurrentThread && parent !== undefined
              ? parent.thread.id
              : null;
        // Rebinding changes where runs execute, so the workspace strategy must
        // follow: unbinding a root-strategy task would otherwise run loose
        // prompts in the shared project checkout.
        const workspaceStrategy =
          input.bindToCurrentThread === undefined
            ? existing.workspaceStrategy
            : yield* scheduledTaskWorkspaceStrategy(
                input.bindToCurrentThread,
                requireProject(existing.projectId).pipe(
                  Effect.flatMap((project) => defaultBaseRef(project.workspaceRoot)),
                  Effect.orElseSucceed(() => "main"),
                ),
              );
        const upsertInput: ScheduledTaskUpsertInput = {
          id: existing.id,
          title: input.title ?? existing.title,
          prompt: input.prompt ?? existing.prompt,
          enabled: input.enabled ?? existing.enabled,
          schedule: input.schedule ?? existing.schedule,
          projectId: existing.projectId,
          threadId,
          workspaceStrategy,
          modelSelection: existing.modelSelection,
          runtimeMode: existing.runtimeMode,
          interactionMode: existing.interactionMode,
          createdBy: existing.createdBy,
          creationSource: existing.creationSource,
        };
        const { task } = yield* scheduledTasks
          .upsert(upsertInput)
          .pipe(
            Effect.mapError((error) =>
              failure("orchestration_error", `Could not update scheduled task: ${error.message}`),
            ),
          );
        return yield* summarizeScheduledTask(scope, { parent, limits }, task);
      }),
    deleteScheduledTask: (scope, input) =>
      Effect.gen(function* () {
        const { parent, limits } = yield* loadCaller(scope);
        const existing = yield* loadScheduledTask(input.scheduledTaskId, limits);
        yield* assertLiveCallerForOtherProject(scope, parent, existing.projectId);
        yield* scheduledTasks
          .delete({ id: existing.id })
          .pipe(
            Effect.mapError((error) =>
              failure("orchestration_error", `Could not delete scheduled task: ${error.message}`),
            ),
          );
        return { scheduledTaskId: existing.id, deleted: true };
      }),
    requestSecret: (scope, input) =>
      Effect.gen(function* () {
        // The card is shown in, and answered from, the caller's own thread.
        const { scope: threadScope, parent } = yield* loadThreadCaller(scope, "leo_request_secret");
        const threadId = threadScope.thread.threadId;
        const run = ThreadManagementService.latestActiveRun(parent);
        if (
          run === undefined ||
          run.rootNodeId === null ||
          run.providerInstanceId !== threadScope.thread.providerInstanceId
        ) {
          return yield* failure(
            "parent_not_active",
            "Asking for a secret requires an active run owned by this MCP provider session.",
          );
        }
        const runId = run.id;
        const nodeId = run.rootNodeId;
        const key = yield* requestKey(input.clientRequestId);
        // Turn item ids are global; scope the key to this thread. A retry with
        // the same clientRequestId finds this card, answered or not.
        const turnItemId = TurnItemId.make(
          `turn-item:secret-request:${stablePart(threadId)}:${stablePart(key)}`,
        );
        const record = (secretStatus: "pending" | "cancelled") =>
          threadManagement
            .dispatch({
              type: "secret_request.record",
              commandId: stableCommandId({
                scope,
                requestKey: key,
                operation: `secret-${secretStatus}`,
              }),
              threadId: threadId,
              runId,
              nodeId,
              turnItemId,
              label: input.label,
              reason: input.reason,
              ...(input.placeholder === undefined ? {} : { placeholder: input.placeholder }),
              secretStatus,
            })
            .pipe(
              Effect.mapError((error) =>
                failure(
                  "orchestration_error",
                  `Could not record the secret request: ${errorMessage(error)}`,
                ),
              ),
            );
        yield* record("pending");
        // Only this call can hand the agent its ref, so the card must not
        // outlive it: a timeout, a failed wait or an aborted call closes it as
        // cancelled. If even that fails, the server still refuses an answer
        // once the run ends, and an unused value expires.
        const closeCard = record("cancelled").pipe(
          Effect.catch((error) =>
            Effect.logWarning("Could not close a secret request card", { error: error.message }),
          ),
        );

        // The user answers the card (secrets.answerRequest), or it ends with
        // the run; poll it like a delegated task.
        const answered = yield* Effect.gen(function* () {
          while (true) {
            const projection = yield* threadManagement
              .getThreadRecords(threadId, ["runs", "turnItems"], {
                turnItemTypes: ["secret_request"],
                messageRoles: [],
              })
              .pipe(
                Effect.mapError((error) =>
                  failure(
                    "orchestration_error",
                    `Unable to read the secret request: ${errorMessage(error)}`,
                  ),
                ),
              );
            const item = projection.turnItems.find((candidate) => candidate.id === turnItemId);
            if (item?.type === "secret_request" && item.secretStatus !== "pending") {
              return item.secretStatus;
            }
            const current = projection.runs.find((candidate) => candidate.id === runId);
            if (current === undefined || isRunEnded(current.status)) {
              yield* record("cancelled");
              return "cancelled" as const;
            }
            yield* Effect.sleep(Duration.millis(SECRET_REQUEST_POLL_INTERVAL_MS));
          }
        }).pipe(
          Effect.timeoutOption(
            Duration.millis(
              Math.min(input.timeoutMs ?? DEFAULT_WAIT_TIMEOUT_MS, MAX_WAIT_TIMEOUT_MS),
            ),
          ),
          Effect.onExit((exit) => (Exit.isSuccess(exit) ? Effect.void : closeCard)),
        );
        if (Option.isNone(answered)) yield* closeCard;
        // An answer that raced the timeout still wins: the card is answered once.
        const status = Option.isSome(answered)
          ? answered.value
          : yield* threadManagement
              .getThreadRecords(threadId, ["turnItems"], {
                turnItemTypes: ["secret_request"],
                messageRoles: [],
              })
              .pipe(
                Effect.map((records) => {
                  const item = records.turnItems.find((candidate) => candidate.id === turnItemId);
                  return item?.type === "secret_request" &&
                    (item.secretStatus === "saved" || item.secretStatus === "declined")
                    ? item.secretStatus
                    : ("timed_out" as const);
                }),
                Effect.orElseSucceed(() => "timed_out" as const),
              );
        yield* Effect.annotateCurrentSpan({ "secret_request.status": status });
        yield* Metrics.increment(Metrics.secretRequestsTotal, { status });
        if (status !== "saved") return { status };
        // Saved means the value was stored before the card said so; a missing
        // value is a storage fault, not an answer the agent can act on.
        const secretRef = yield* secretRequests.savedRef({ threadId: threadId, turnItemId });
        if (Option.isNone(secretRef)) {
          return yield* failure(
            "orchestration_error",
            "The user saved the secret, but it could not be read. Ask again with a new clientRequestId.",
          );
        }
        return { status, secretRef: secretRef.value };
      }).pipe(Effect.withSpan("OrchestratorMcpService.requestSecret")),

    planUpdate: Effect.fn("OrchestratorMcpService.planUpdate")(function* (
      scope: McpInvocationScope,
      input: OrchestratorMcpPlanUpdateInput,
    ) {
      const { scope: threadScope, parent } = yield* loadThreadCaller(scope, "leo_plan_update");
      const run = ThreadManagementService.latestActiveRun(parent);
      if (
        run === undefined ||
        run.rootNodeId === null ||
        run.providerInstanceId !== threadScope.thread.providerInstanceId
      ) {
        return yield* failure(
          "parent_not_active",
          "Updating the plan requires an active run owned by this MCP provider session.",
        );
      }
      const key = yield* requestKey(undefined);
      yield* threadManagement
        .dispatch({
          type: "plan.record",
          commandId: stableCommandId({ scope, requestKey: key, operation: "plan-update" }),
          threadId: threadScope.thread.threadId,
          runId: run.id,
          nodeId: run.rootNodeId,
          steps: input.steps.map((step) => ({ text: step.text, status: step.status })),
          ...(input.explanation === undefined ? {} : { explanation: input.explanation }),
        })
        .pipe(
          Effect.mapError((error) =>
            failure("orchestration_error", `Could not update the plan: ${errorMessage(error)}`),
          ),
        );
      return {
        steps: input.steps.length,
        completed: input.steps.filter((step) => step.status === "completed").length,
      };
    }),
    askUser: Effect.fn("OrchestratorMcpService.askUser")(function* (
      scope: McpInvocationScope,
      input: OrchestratorMcpAskUserInput,
    ) {
      const { scope: threadScope, parent } = yield* loadThreadCaller(scope, "leo_ask_user");
      const threadId = threadScope.thread.threadId;
      const run = ThreadManagementService.latestActiveRun(parent);
      if (
        run === undefined ||
        run.rootNodeId === null ||
        run.providerInstanceId !== threadScope.thread.providerInstanceId
      ) {
        return yield* failure(
          "parent_not_active",
          "Asking the user a question requires an active run owned by this MCP provider session.",
        );
      }
      const seenIds = new Set<string>();
      const questions = input.questions.map((question, index) => ({
        id: question.id ?? `q${index + 1}`,
        header: question.header,
        question: question.question,
        options: question.options.map((option) => ({
          label: option.label,
          description: option.description,
        })),
        ...(question.multiSelect === undefined ? {} : { multiSelect: question.multiSelect }),
        ...(question.allowCustomAnswer === undefined
          ? {}
          : { allowCustomAnswer: question.allowCustomAnswer }),
      }));
      for (const question of questions) {
        if (seenIds.has(question.id)) {
          return yield* failure(
            "invalid_request",
            `Duplicate question id "${question.id}". Give each question a unique id.`,
          );
        }
        seenIds.add(question.id);
      }

      const runId = run.id;
      const nodeId = run.rootNodeId;
      const providers = yield* loadProviders;
      const clientCapMs =
        providers.find((provider) => provider.instanceId === run.providerInstanceId)?.driver ===
        "antigravity"
          ? yield* AskUserClientCapMillis
          : undefined;
      // A capped client calls again to keep waiting. Without a clientRequestId, the
      // questions identify the card, so the repeat call does not open a second one.
      const key =
        clientCapMs === undefined || input.clientRequestId !== undefined
          ? yield* requestKey(input.clientRequestId)
          : yield* crypto
              .digest("SHA-256", new TextEncoder().encode(encodeCardIdentity([runId, questions])))
              .pipe(Effect.map(Hex.encode), Effect.orDie);
      const stableSuffix = `${stablePart(threadId)}:${stablePart(key)}`;
      const requestId = RuntimeRequestId.make(`runtime-request:mcp-user-input:${stableSuffix}`);
      const requestNodeId = NodeId.make(`node:mcp-user-input:${stableSuffix}`);
      const turnItemId = TurnItemId.make(`turn-item:mcp-user-input:${stableSuffix}`);

      const record = (requestStatus: "pending" | "cancelled") =>
        threadManagement
          .dispatch({
            type: "user_input_request.record",
            commandId: stableCommandId({
              scope,
              requestKey: key,
              operation: `ask-user-${requestStatus}`,
            }),
            threadId,
            runId,
            nodeId,
            requestNodeId,
            requestId,
            turnItemId,
            questions,
            requestStatus,
          })
          .pipe(
            Effect.mapError((error) =>
              failure(
                "orchestration_error",
                `Could not record the user question: ${errorMessage(error)}`,
              ),
            ),
          );
      yield* record("pending");

      const closeCard = record("cancelled").pipe(
        Effect.catch((error) =>
          Effect.logWarning("Could not close a user question card", { error: error.message }),
        ),
      );

      const resolvedResult = (
        request: OrchestrationV2RuntimeRequest | undefined,
      ): OrchestratorMcpAskUserResult | undefined => {
        if (request === undefined || request.status === "pending") return undefined;
        if (request.status === "resolved") {
          if (request.decision === "cancel" || request.decision === "decline") {
            return { status: "cancelled", requestId };
          }
          return {
            status: "answered",
            requestId,
            answers: request.answers ?? {},
            ...(request.additionalContext === undefined
              ? {}
              : { additionalContext: request.additionalContext }),
          };
        }
        return { status: "cancelled", requestId };
      };

      const requestedMs = Math.min(input.timeoutMs ?? DEFAULT_WAIT_TIMEOUT_MS, MAX_WAIT_TIMEOUT_MS);
      const keepsCardOpen = clientCapMs !== undefined && clientCapMs < requestedMs;

      const awaitAnswer = Effect.gen(function* () {
        while (true) {
          const projection = yield* threadManagement
            .getThreadRecords(threadId, ["runs", "runtimeRequests"], {
              turnItemTypes: [],
              messageRoles: [],
            })
            .pipe(
              Effect.mapError((error) =>
                failure(
                  "orchestration_error",
                  `Unable to read the user question: ${errorMessage(error)}`,
                ),
              ),
            );
          const request = projection.runtimeRequests.find(
            (candidate) => candidate.id === requestId,
          );
          const done = resolvedResult(request);
          if (done !== undefined) return done;
          const current = projection.runs.find((candidate) => candidate.id === runId);
          if (current === undefined || isRunEnded(current.status)) {
            yield* record("cancelled");
            return { status: "cancelled" as const, requestId };
          }
          yield* Effect.sleep(Duration.millis(SECRET_REQUEST_POLL_INTERVAL_MS));
        }
      });

      const outcome = yield* awaitAnswer.pipe(
        Effect.timeoutOption(Duration.millis(keepsCardOpen ? clientCapMs : requestedMs)),
        Effect.onExit((exit) => (Exit.isSuccess(exit) ? Effect.void : closeCard)),
      );

      if (Option.isSome(outcome)) return outcome.value;
      if (keepsCardOpen) {
        // No call is waiting now. Close the card when the run ends or the full wait passes.
        const records = yield* threadManagement
          .getThreadRecords(threadId, ["runtimeRequests"], {
            turnItemTypes: [],
            messageRoles: [],
          })
          .pipe(Effect.orElseSucceed(() => undefined));
        const createdAt = records?.runtimeRequests.find(
          (candidate) => candidate.id === requestId,
        )?.createdAt;
        const now = yield* DateTime.now;
        const remainingMs =
          createdAt === undefined
            ? 0
            : requestedMs - (DateTime.toEpochMillis(now) - DateTime.toEpochMillis(createdAt));
        if (remainingMs > 0 && watchedCards.has(requestId)) {
          return { status: "timed_out" as const, requestId };
        }
        if (remainingMs > 0) {
          watchedCards.add(requestId);
          yield* awaitAnswer.pipe(
            Effect.timeoutOption(Duration.millis(remainingMs)),
            Effect.flatMap(Option.match({ onNone: () => closeCard, onSome: () => Effect.void })),
            Effect.catch((error) =>
              Effect.logWarning("Could not watch a user question card", { error: error.message }),
            ),
            Effect.ensuring(Effect.sync(() => watchedCards.delete(requestId))),
            Effect.forkIn(serviceScope),
          );
          return { status: "timed_out" as const, requestId };
        }
      }
      yield* closeCard;
      // An answer that raced the timeout still wins: the card is answered once.
      return yield* threadManagement
        .getThreadRecords(threadId, ["runtimeRequests"], {
          turnItemTypes: [],
          messageRoles: [],
        })
        .pipe(
          Effect.map((records) => {
            const request = records.runtimeRequests.find((candidate) => candidate.id === requestId);
            if (request?.status === "resolved") {
              return resolvedResult(request) ?? { status: "timed_out" as const, requestId };
            }
            return { status: "timed_out" as const, requestId };
          }),
          Effect.orElseSucceed(() => ({ status: "timed_out" as const, requestId })),
        );
    }),

    capabilities: (scope, input) =>
      Effect.gen(function* () {
        const { parent, limits } = yield* loadCaller(scope);
        const allProviders = yield* loadProviders;
        // Option descriptors repeat per model and made up about 80% of this result, so they
        // come back only once the caller has narrowed to the provider it will target.
        const onlyInstanceId = input?.providerInstanceId;
        const providers =
          onlyInstanceId === undefined
            ? allProviders
            : allProviders.filter((provider) => provider.instanceId === onlyInstanceId);
        const includeOptions = onlyInstanceId !== undefined;
        const orchestrationCapableInstanceIds = yield* loadOrchestrationCapableInstanceIds();
        // Models the user hid from pickers stay out of the catalog agents choose from.
        const modelPreferences = yield* serverSettings.getSettings.pipe(
          Effect.map((settings) => settings.providerModelPreferences ?? {}),
          Effect.mapError(() => failure("orchestration_error", "Unable to read server settings.")),
        );
        return {
          parentThreadId: parent?.thread.id ?? null,
          inheritedProviderInstanceId: parent?.thread.modelSelection.instanceId ?? null,
          inheritedModel: parent?.thread.modelSelection.model ?? null,
          runtimeMode: limits.runtimeMode,
          interactionMode: limits.interactionMode,
          providers: providers.map((provider) => {
            const constraints = providerConstraints(
              provider,
              orchestrationCapableInstanceIds.has(provider.instanceId),
            );
            const visibleModels =
              provider?.models.filter(
                (model) =>
                  model.isCustom ||
                  !modelPreferences[provider.instanceId]?.hiddenModels.includes(model.slug),
              ) ?? [];
            // A catalog router can list 300+ models (about 30 KB); the overview keeps a sample
            // and the total, and narrowing to one provider returns every model.
            const cut = !includeOptions && visibleModels.length > MAX_OVERVIEW_MODELS;
            return {
              providerInstanceId: provider.instanceId,
              driverKind: provider.driver,
              displayName: provider?.displayName ?? null,
              models: (cut ? visibleModels.slice(0, MAX_OVERVIEW_MODELS) : visibleModels).map(
                (model) => ({
                  id: model.slug,
                  label: model.name ?? null,
                  ...(!includeOptions || model.capabilities?.optionDescriptors === undefined
                    ? {}
                    : { options: model.capabilities.optionDescriptors }),
                }),
              ),
              ...(cut ? { modelCount: visibleModels.length } : {}),
              ...(provider.supportedRuntimeModes === undefined ||
              provider.supportedRuntimeModes.length === 0
                ? {}
                : { runtimeModes: [...provider.supportedRuntimeModes] }),
              canRunChildTask: constraints.length === 0,
              canRunCrossProviderChildTask: constraints.length === 0,
              constraints: [...constraints],
            };
          }),
          ...(includeOptions ? {} : { modelOptionsOmitted: true as const }),
          features: {
            appOwnedSubagents: true,
            asyncPolling: true,
            cancellation: true,
            batchThreadCreation: true,
            threadManagement: true,
            incrementalThreadRead: true,
            scheduledTasks: true,
            maxBatchThreads: 20,
          },
        };
      }),
    rankingInputs: Effect.fn("OrchestratorMcpService.rankingInputs")(function* (
      scope: McpInvocationScope,
    ) {
      const { parent } = yield* loadCaller(scope);
      const providers = yield* loadProviders;
      const capableIds = yield* loadOrchestrationCapableInstanceIds();
      const settings = yield* serverSettings.getSettings.pipe(
        Effect.mapError(() => failure("orchestration_error", "Unable to read server settings.")),
      );
      const preferences = settings.providerModelPreferences ?? {};
      const nowMs = yield* Clock.currentTimeMillis;
      const cwd =
        parent === undefined
          ? null
          : (parent.thread.worktreePath ??
            (yield* projects.getById(parent.thread.projectId).pipe(
              Effect.map((project) =>
                Option.isSome(project) ? project.value.workspaceRoot : null,
              ),
              Effect.orElseSucceed(() => null),
            )));
      // A broken model-tiers.json must not stop a ranking: the Settings lists still apply.
      const aios =
        cwd === null
          ? null
          : yield* Effect.try(() => readAiosModelTiersNear(`${cwd}/.agents/subagents/x.md`)).pipe(
              Effect.orElseSucceed(() => null),
            );
      return {
        models: providers
          .filter(
            (provider) =>
              providerConstraints(provider, capableIds.has(provider.instanceId)).length === 0,
          )
          .flatMap((provider) => {
            const peak = peakPercent(provider, nowMs);
            return provider.models
              .filter(
                (model) =>
                  model.isCustom ||
                  !preferences[provider.instanceId]?.hiddenModels.includes(model.slug),
              )
              .map((model) => ({
                providerInstanceId: provider.instanceId,
                model: model.slug,
                label: model.name ?? null,
                ...(peak === null ? {} : { quotaLeftPercent: 100 - peak }),
              }));
          }),
        // The AIOS file leads the pin order; a ban in either place counts.
        banned: [...(aios?.banned ?? []), ...settings.subagentBannedModels],
        pinned: [...(aios?.pinned ?? []), ...settings.subagentPinnedModels],
        measuredCosts: yield* subagentRuns
          .measuredCosts(
            DateTime.formatIso(DateTime.makeUnsafe(nowMs - MEASURED_COST_WINDOW_DAYS * 86_400_000)),
            usageService.rateFor,
          )
          // Missing history must not stop a ranking: the price rule still applies.
          .pipe(Effect.orElseSucceed(() => [])),
      };
    }),
    delegateTask: (callerScope, input) =>
      Effect.gen(function* () {
        const { scope, parent } = yield* loadThreadCaller(callerScope, "leo_delegate_task");
        const parentRun = parent.runs
          .filter((run) => isRunStarted(run.status))
          .toSorted((left, right) => right.ordinal - left.ordinal)[0];
        if (
          parentRun === undefined ||
          parentRun.rootNodeId === null ||
          parentRun.providerInstanceId !== scope.thread.providerInstanceId
        ) {
          return yield* failure(
            "parent_not_active",
            "Delegated tasks require an active run owned by this MCP provider session.",
          );
        }
        const providers = yield* loadProviders;
        const delegationSettings = yield* serverSettings.getSettings.pipe(
          Effect.mapError(() => failure("orchestration_error", "Unable to read server settings.")),
        );
        // The folder that holds .agents/ for subagent specs and model tiers.
        const parentCwd = Effect.gen(function* () {
          return (
            parent.thread.worktreePath ??
            (yield* projects.getById(parent.thread.projectId).pipe(
              Effect.map((project) =>
                Option.isSome(project) ? project.value.workspaceRoot : null,
              ),
              Effect.orElseSucceed(() => null),
            ))
          );
        });
        const persona =
          input.subagent === undefined
            ? undefined
            : yield* Effect.gen(function* () {
                const cwd = yield* parentCwd;
                if (cwd === null) {
                  return yield* failure(
                    "invalid_request",
                    "Subagents need a project folder to find .agents/subagents/.",
                  );
                }
                const subagentName = input.subagent as string;
                return yield* Effect.try({
                  try: () => loadSubagentPersona(cwd, subagentName),
                  catch: (error) => failure("invalid_request", errorMessage(error)),
                });
              });
        // A persona that names a model but no account runs on an account that offers it.
        const personaCapable =
          persona !== undefined && persona.spec.model !== null && persona.spec.account === null
            ? yield* loadOrchestrationCapableInstanceIds()
            : undefined;
        const personaInstanceId =
          persona !== undefined && persona.spec.model !== null && personaCapable !== undefined
            ? instanceForModel(
                providers,
                persona.spec.model,
                parent.thread.modelSelection.instanceId,
                (provider) =>
                  personaCapable.has(provider.instanceId) &&
                  providerConstraints(provider, true).length === 0,
              )
            : undefined;
        const routedTarget: OrchestratorMcpTarget | undefined =
          persona !== undefined && input.target?.model === undefined && persona.spec.model !== null
            ? {
                ...input.target,
                model: persona.spec.model,
                ...(persona.spec.effort !== null && input.target?.options === undefined
                  ? { options: [{ id: "effort", value: persona.spec.effort }] }
                  : {}),
                ...(persona.spec.account !== null
                  ? {
                      providerInstanceId: persona.spec
                        .account as OrchestratorMcpTarget["providerInstanceId"],
                    }
                  : personaInstanceId === undefined
                    ? {}
                    : {
                        providerInstanceId:
                          personaInstanceId as OrchestratorMcpTarget["providerInstanceId"],
                      }),
              }
            : input.target;
        const backgroundTarget = yield* resolveBackgroundTaskTarget({
          parent,
          target: routedTarget,
          providers,
        });
        const target = yield* resolveTargetRechecking({
          parent,
          target: backgroundTarget,
          providers,
        });
        const runtimeMode = yield* resolveRuntimeMode(
          parent.thread.runtimeMode,
          input.runtimeMode,
          target,
        );
        const interactionMode = yield* resolveInteractionMode(
          parent.thread.interactionMode,
          input.interactionMode,
        );
        // An engine that ignores the persona must not run it as a plain child.
        const personaEngine =
          persona === undefined
            ? undefined
            : (() => {
                const provider = providers.find(
                  (entry) => entry.instanceId === target.modelSelection.instanceId,
                );
                return personaEngineSupport({
                  driver: provider?.driver ?? "",
                  subagent: persona.spec.name,
                  engineName: provider?.displayName ?? target.modelSelection.instanceId,
                });
              })();
        if (personaEngine?.kind === "unsupported") {
          return yield* failure("invalid_request", personaEngine.message);
        }
        // A raw child starts with only the message (see subagents/delegateContext.ts).
        const contextDecision = resolveDelegateContext({
          request: input,
          driver:
            providers.find((entry) => entry.instanceId === target.modelSelection.instanceId)
              ?.driver ?? "",
        });
        if (contextDecision.kind === "error") {
          return yield* failure("invalid_request", contextDecision.message);
        }
        const fromProjectChat =
          delegationSettings.projectChatEnabled && parent.thread.projectChat === true;
        const missing = fromProjectChat ? missingBriefParts(input.task) : [];
        if (missing.length > 0) {
          return yield* failure(
            "invalid_request",
            `The Project chat sends a rewritten brief. Add these lines to \`task\`: ${missing
              .map((part) => `\`${part}:\``)
              .join(", ")}.`,
          );
        }
        // The card the brief's Context names, so the app can show it in progress and tick it.
        const namedCard = fromProjectChat
          ? helperCard(
              input.task,
              yield* boardWorkspace.pipe(
                Effect.map((workspace) => workspace.tasks),
                Effect.catchCause(() => Effect.succeed([])),
              ),
              input.acceptance?.gate,
              input.acceptance !== undefined,
            )
          : undefined;
        // A worktree when asked for, and by default for a Project chat helper that writes.
        const wantsWorktree =
          input.workspaceStrategy === undefined &&
          (input.isolation === "worktree" ||
            (fromProjectChat &&
              input.isolation !== "shared" &&
              helperWrites(
                input.role,
                persona !== undefined
                  ? personaTools(persona.spec)
                  : contextDecision.kind === "raw"
                    ? contextDecision.persona.tools
                    : undefined,
              ) &&
              // A folder without git has no worktree to make, so the helper shares it.
              (Option.isNone(gitWorkflow) ||
                (yield* parentCwd.pipe(
                  Effect.flatMap((cwd) => gitWorkflow.value.isRepository(cwd ?? "")),
                  Effect.orElseSucceed(() => false),
                )))));
        const workspaceStrategy =
          input.workspaceStrategy ??
          (wantsWorktree
            ? { type: "worktree" as const, baseRef: parent.thread.branch ?? "HEAD" }
            : undefined);
        const targetProvider = providers.find(
          (provider) => provider.instanceId === target.modelSelection.instanceId,
        );
        const quotaBlock = spawnQuotaBlock({
          target: targetProvider,
          providers,
          blockPercent: delegationSettings.subagentQuotaBlockPercent,
          nowMs: yield* Clock.currentTimeMillis,
          isRunnable: (provider) =>
            provider.models.length > 0 && providerConstraints(provider, true).length === 0,
        });
        if (quotaBlock !== null) {
          return yield* failure("provider_unavailable", quotaBlock);
        }
        // The same id on a retry, so a call that timed out on the client joins its open card.
        const approvalId = spawnApprovalId({
          threadId: scope.thread.threadId,
          clientRequestId: input.clientRequestId,
          task: input.task,
          instanceId: target.modelSelection.instanceId,
          model: target.modelSelection.model,
        });
        const cardDetails = {
          effort: modelSelectionEffort(target.modelSelection),
          runtimeMode,
          workspace: yield* parentCwd,
          task: input.task,
          accountUsage: describeAccountUsage(targetProvider),
        };
        // The spawn gate (ADR-0098): who is asking, how many children run, what the account spent today.
        const dayStart = DateTime.startOf(
          DateTime.makeZonedUnsafe(yield* Clock.currentTimeMillis, {
            timeZone: DateTime.zoneMakeLocal(),
          }),
          "day",
        );
        const spawnFactsInput = {
          threadId: scope.thread.threadId,
          account: target.modelSelection.instanceId,
          sinceIso: DateTime.formatIso(DateTime.toUtc(dayStart)),
        };
        const spawnFacts = yield* subagentRuns
          .spawnContext(spawnFactsInput, usageService.rateFor)
          .pipe(
            Effect.mapError(() =>
              failure("orchestration_error", "Unable to read the subagent runs."),
            ),
          );
        const gate = {
          // A failed recount keeps the first count, so the gate never fails open on it.
          recountRunning: subagentRuns.spawnContext(spawnFactsInput, usageService.rateFor).pipe(
            Effect.map((facts) => facts.runningChildren),
            Effect.orElseSucceed(() => spawnFacts.runningChildren),
          ),
          callerDepth: spawnFacts.depth,
          callerCanSpawn: spawnFacts.callerCanSpawn,
          runningChildren: spawnFacts.runningChildren,
          todaySpendUsd: spawnFacts.spendUsd,
          dailyCapUsd: subagentCapFor(targetProvider, delegationSettings.subagentDailyCapUsd),
          agentStartsAllowed: delegationSettings.subagentAgentStartsEnabled,
          maxRunningChildren: delegationSettings.subagentMaxRunningChildren,
          bannedModels: delegationSettings.subagentBannedModels,
          ...(input.userRequested === undefined ? {} : { userRequested: input.userRequested }),
          rate:
            usageService.rateFor === undefined
              ? null
              : yield* usageService.rateFor(target.modelSelection.model),
        };
        const parentProvider = providers.find(
          (provider) => provider.instanceId === parentRun.providerInstanceId,
        );
        const spawnWaitFor = spawnCallWaitForDriver(
          parentProvider?.driver,
          yield* AskUserClientCapMillis,
        );
        // The child slot stays taken until the dispatch stores the child, then it is released.
        const releaseChildSlot =
          persona === undefined
            ? yield* confirmDelegatedSpawn({
                parent,
                cwd: yield* parentCwd,
                task: input.task,
                model: target.modelSelection.model,
                account: targetProvider?.displayName ?? target.modelSelection.instanceId,
                instanceId: target.modelSelection.instanceId,
                reason: input.title ?? input.task,
                appFreeModels: delegationSettings.subagentFreeTierModels,
                approvalId,
                gate,
                waitFor: spawnWaitFor,
                details: cardDetails,
              })
            : yield* confirmPersonaSpawn({
                persona,
                parent,
                instanceId: target.modelSelection.instanceId,
                ...(personaEngine?.kind === "larger" ? { engineNote: personaEngine.note } : {}),
                model: target.modelSelection.model,
                account:
                  providers.find(
                    (provider) => provider.instanceId === target.modelSelection.instanceId,
                  )?.displayName ?? target.modelSelection.instanceId,
                reason: input.title ?? input.task,
                appFreeModels: delegationSettings.subagentFreeTierModels,
                approvalId,
                gate,
                waitFor: spawnWaitFor,
                details: cardDetails,
              });
        const key = yield* requestKey(input.clientRequestId);
        const commandId = stableCommandId({
          scope,
          requestKey: key,
          operation: "delegate-task",
        });
        const result = yield* threadManagement
          .dispatch({
            type: "delegated_task.request",
            createdBy: "agent",
            creationSource: "mcp",
            commandId,
            parentThreadId: scope.thread.threadId,
            parentRunId: parentRun.id,
            parentNodeId: parentRun.rootNodeId,
            task: taskPrompt(input),
            ...(input.title === undefined ? {} : { title: input.title }),
            modelSelection: target.modelSelection,
            ...(input.reason === undefined ? {} : { routingReason: input.reason }),
            ...(persona === undefined
              ? contextDecision.kind === "raw"
                ? { persona: contextDecision.persona }
                : {}
              : {
                  persona: {
                    name: persona.spec.name,
                    systemPrompt: persona.systemPrompt,
                    tools: personaTools(persona.spec),
                    canSpawn: persona.spec.canSpawn,
                  },
                }),
            runtimeMode,
            interactionMode,
            ...(namedCard === undefined ? {} : { card: namedCard }),
            // Async delegations wake the parent on every child terminal; wait
            // delegations deliver through the blocking tool call, so a wake is
            // only needed if the parent settled first (timeout, disconnect).
            completionWake: input.mode === "wait" ? "settled_only" : "always",
            ...(workspaceStrategy !== undefined
              ? {
                  workspaceStrategy: workspaceStrategy,
                  ...(workspaceStrategy.type === "existing_worktree"
                    ? {
                        worktreePath: workspaceStrategy.worktreePath,
                        branch: workspaceStrategy.branch ?? null,
                      }
                    : workspaceStrategy.type === "root"
                      ? {
                          worktreePath: null,
                          branch: workspaceStrategy.branch ?? null,
                        }
                      : workspaceStrategy.branch !== undefined
                        ? {
                            branch: workspaceStrategy.branch,
                          }
                        : {}),
                }
              : {}),
          })
          .pipe(
            Effect.ensuring(Effect.sync(releaseChildSlot)),
            Effect.mapError((error) =>
              failure(
                "orchestration_error",
                `Unable to create delegated task: ${errorMessage(error)}`,
              ),
            ),
          );
        const taskEvent = result.storedEvents.find(
          (stored) =>
            stored.event.type === "subagent.updated" && stored.event.payload.origin === "app_owned",
        );
        if (taskEvent?.event.type !== "subagent.updated") {
          return yield* failure(
            "orchestration_error",
            "Delegated task command did not produce a task projection.",
          );
        }
        const taskId = taskEvent.event.payload.id;
        // Registered before the worktree is prepared, so the child cannot finish first.
        if (input.acceptance !== undefined && Option.isSome(taskAcceptance)) {
          yield* taskAcceptance.value.register(taskId, input.acceptance.command);
        }
        // A worktree child waits in `preparing` until its checkout is made. A failure
        // there fails the child's run, so it never hangs.
        const childThreadId = taskEvent.event.payload.childThreadId;
        if (workspaceStrategy?.type === "worktree" && childThreadId !== null) {
          const { runs } = yield* threadManagement
            .getThreadRecords(childThreadId, ["runs"])
            .pipe(
              Effect.mapError((error) =>
                failure(
                  "orchestration_error",
                  `Unable to prepare the child's worktree: ${errorMessage(error)}`,
                ),
              ),
            );
          const preparing = runs.find((run) => run.status === "preparing");
          if (preparing !== undefined) {
            yield* threadLaunch.prepareRun({
              commandId: stableCommandId({
                scope,
                requestKey: key,
                operation: "delegate-task-prepare",
              }),
              threadId: childThreadId,
              runId: preparing.id,
            });
          }
        }

        if (input.mode !== "wait") {
          return yield* readTask(scope, taskId, false, true);
        }
        const timeoutMs = Math.min(
          MAX_WAIT_TIMEOUT_MS,
          Math.max(1, input.timeoutMs ?? DEFAULT_WAIT_TIMEOUT_MS),
        );
        const waited = yield* waitForTask(scope, taskId, timeoutMs);
        if (Option.isSome(waited) && isTerminalTaskStatus(waited.value.status)) {
          return waited.value;
        }
        // A timeout, question or approval ends the blocking wait before completion.
        // Upgrade delivery so a later terminal wakes the parent even mid-turn. Best
        // effort; on failure the settled_only policy still wakes a settled
        // parent.
        yield* threadManagement
          .dispatch({
            type: "delegated_task.wake-policy",
            commandId: stableCommandId({
              scope,
              requestKey: key,
              operation: "delegate-task-wake-policy",
            }),
            parentThreadId: scope.thread.threadId,
            taskId,
            completionWake: "always",
          })
          .pipe(
            // The tool result is the timed-out task either way, so failures
            // stay warnings. Keep the two shapes apart: a rejected receipt
            // means this exact command id already failed (a replay of a
            // no-op upgrade), while anything else is a fresh dispatch fault.
            Effect.catch((error) =>
              Effect.logWarning("orchestrator-mcp.delegate-task.wake-policy-failed", {
                taskId,
                outcome:
                  error._tag === "OrchestratorCommandPreviouslyRejectedError"
                    ? "previously_rejected"
                    : "dispatch_failed",
                error,
              }),
            ),
            Effect.catchCause((cause) =>
              Effect.logWarning("orchestrator-mcp.delegate-task.wake-policy-failed", {
                taskId,
                outcome: "defect",
                cause,
              }),
            ),
          );
        return Option.isSome(waited) ? waited.value : yield* readTask(scope, taskId, true, true);
      }),
    taskStatus: (callerScope, taskId) =>
      Effect.gen(function* () {
        const scope = yield* requireThreadScope(callerScope, "leo_task_status");
        return yield* readTask(scope, taskId, false, true);
      }),
    cancelTask: (callerScope, input) =>
      Effect.gen(function* () {
        const scope = yield* requireThreadScope(callerScope, "leo_task_cancel");
        const current = yield* readTask(scope, input.taskId);
        const key = yield* requestKey(input.clientRequestId);
        const parentProjection = yield* loadProjection(scope.thread.threadId);
        // Cancelling stops the child and every task under it, each a write to a
        // thread its user may have raised above the parent's modes since it was
        // delegated. All of them are checked before anything is stopped.
        const assertStoppable = (threadId: ThreadId): Effect.Effect<void, OrchestratorMcpFailure> =>
          Effect.gen(function* () {
            const shell = yield* threadManagement
              .getThreadShell(threadId)
              .pipe(Effect.mapError(threadManagementFailure));
            // A deleted thread takes no stop, but the tasks under it still do.
            if (shell !== null && shell.deletedAt === null) {
              yield* resolveRuntimeMode(parentProjection.thread.runtimeMode, shell.runtimeMode);
              yield* resolveInteractionMode(
                parentProjection.thread.interactionMode,
                shell.interactionMode,
              );
            }
            const { subagents } = yield* threadManagement
              .getThreadRecords(threadId, ["subagents"])
              .pipe(Effect.mapError(threadManagementFailure));
            for (const task of subagents) {
              if (task.origin === "app_owned" && task.childThreadId !== null) {
                yield* assertStoppable(task.childThreadId);
              }
            }
          });
        yield* assertStoppable(current.childThreadId);
        const parentTask = parentProjection.subagents.find(
          (task) => task.id === input.taskId && task.origin === "app_owned",
        );
        const disposeCompletionDelivery =
          parentTask?.completionDelivery?.state === "disposed"
            ? Effect.void
            : threadManagement
                .dispatch({
                  type: "delegated_task.completion-delivery.dispose",
                  commandId: stableCommandId({
                    scope,
                    requestKey: key,
                    operation: "cancel-task-completion-delivery",
                  }),
                  parentThreadId: scope.thread.threadId,
                  taskId: input.taskId,
                })
                .pipe(
                  Effect.asVoid,
                  Effect.mapError((error) =>
                    failure(
                      "orchestration_error",
                      `Unable to dispose delegated task ${input.taskId} completion delivery: ${errorMessage(error)}`,
                    ),
                  ),
                );
        // Cancelling stops the child thread the way Stop does, including work that came
        // after a published result: follow-up runs, pull request watch wakes, and the
        // tasks it delegated. The published result stays terminal.
        const stopChild = Effect.gen(function* () {
          const commandId = stableCommandId({ scope, requestKey: key, operation: "cancel-task" });
          const reason = input.reason;
          yield* threadManagement
            .dispatch({
              type: "thread.stop",
              commandId,
              threadId: current.childThreadId,
              ...(reason === undefined ? {} : { reason }),
            })
            .pipe(
              Effect.mapError((error) =>
                failure(
                  "task_not_cancellable",
                  `Unable to stop delegated task ${input.taskId}: ${errorMessage(error)}`,
                ),
              ),
            );
          // A retry with the same clientRequestId repeats only the stops that failed.
          yield* threadManagement
            .stopDelegatedTasks({ threadId: current.childThreadId, commandId, reason })
            .pipe(
              Effect.mapError((error) =>
                failure(
                  "task_not_cancellable",
                  `Stopped delegated task ${input.taskId}, but not every task it delegated: ${errorMessage(error)}`,
                ),
              ),
            );
        });
        // Checked above; a user raising one of these threads meanwhile is
        // caught again under that thread's lock, which leaves it running.
        const refused = yield* Ref.make<DispatchModeRefusal | undefined>(undefined);
        const stopWithinLimit = stopChild.pipe(
          Effect.provideService(DispatchModeLimit, {
            runtimeMode: parentProjection.thread.runtimeMode,
            interactionMode: parentProjection.thread.interactionMode,
            refused,
          }),
          Effect.catch((error) =>
            Effect.flatMap(Ref.get(refused), (refusal) =>
              Effect.fail(
                refusal === undefined
                  ? error
                  : failure(
                      refusal.mode === "runtime"
                        ? "runtime_mode_escalation_denied"
                        : "interaction_mode_escalation_denied",
                      `Thread ${refusal.threadId} now runs in ${refusal.runtimeMode}/${refusal.interactionMode} mode, above this thread's; its user changed it while the task was being cancelled.`,
                    ),
              ),
            ),
          ),
        );
        if (isTerminalTaskStatus(current.status)) {
          yield* stopWithinLimit;
          yield* disposeCompletionDelivery;
          return {
            taskId: input.taskId,
            status: current.status,
          } satisfies OrchestratorMcpTaskCancelResult;
        }
        // A task waiting on its own delegates has work to stop below it. One with neither
        // a running turn nor delegates (such as one awaiting a restart) keeps its delivery.
        const child = yield* loadProjection(current.childThreadId);
        const queuedRun = child.runs.find(
          (run) => run.id === current.childRunId && run.status === "queued",
        );
        if (queuedRun !== undefined) {
          yield* threadManagement
            .dispatch({
              type: "queued-run.cancel",
              commandId: stableCommandId({
                scope,
                requestKey: key,
                operation: "cancel-queued-task",
              }),
              threadId: current.childThreadId,
              runId: queuedRun.id,
            })
            .pipe(Effect.mapError(threadManagementFailure));
          yield* disposeCompletionDelivery;
          return { taskId: input.taskId, status: "cancel_requested" };
        }
        if (
          current.workState !== "waiting_for_children" &&
          ThreadManagementService.latestActiveRun(child) === undefined
        ) {
          return yield* failure(
            "task_not_cancellable",
            `Delegated task ${input.taskId} has no interruptible child run.`,
          );
        }
        yield* stopWithinLimit;
        yield* disposeCompletionDelivery.pipe(
          Effect.catchCause((cause) =>
            Effect.logWarning("orchestrator-mcp.cancel-task.delivery-dispose-failed", {
              taskId: input.taskId,
              cause,
            }),
          ),
        );
        return {
          taskId: input.taskId,
          status: "cancel_requested",
        };
      }),
    createThreads: (callerScope, input) =>
      Effect.gen(function* () {
        const { scope, parent } = yield* loadThreadCaller(callerScope, "leo_create_threads");
        const parentRun = ThreadManagementService.latestActiveRun(parent);
        if (
          parentRun === undefined ||
          parentRun.rootNodeId === null ||
          parentRun.providerInstanceId !== scope.thread.providerInstanceId
        ) {
          return yield* failure(
            "parent_not_active",
            "Thread creation requires an active run owned by this MCP provider session.",
          );
        }
        const parentNodeId = parentRun.rootNodeId;
        const providers = yield* loadProviders;
        const key = yield* requestKey(input.clientRequestId);
        const created = yield* Effect.forEach(
          input.threads,
          (request, index) =>
            Effect.gen(function* () {
              const target = yield* resolveTargetRechecking({
                parent,
                target: request.target,
                providers,
              });
              const runtimeMode = yield* resolveRuntimeMode(
                parent.thread.runtimeMode,
                request.runtimeMode,
                target,
              );
              const interactionMode = yield* resolveInteractionMode(
                parent.thread.interactionMode,
                request.interactionMode,
              );
              const threadId = stableThreadId({
                scope,
                requestKey: key,
                index,
              });
              const title = threadTitle({
                parentTitle: parent.thread.title,
                prompt: request.prompt,
                title: request.title,
                index,
              });
              yield* threadManagement
                .dispatch({
                  type: "thread.create",
                  createdBy: "agent",
                  creationSource: "mcp",
                  commandId: stableCommandId({
                    scope,
                    requestKey: key,
                    operation: "create-thread",
                    index,
                  }),
                  threadId,
                  projectId: parent.thread.projectId,
                  title,
                  modelSelection: target.modelSelection,
                  runtimeMode,
                  interactionMode,
                  branch: parent.thread.branch,
                  worktreePath: parent.thread.worktreePath,
                })
                .pipe(
                  Effect.mapError((error) =>
                    failure(
                      "orchestration_error",
                      `Unable to create thread ${index + 1}: ${errorMessage(error)}`,
                    ),
                  ),
                );
              if (request.prompt !== undefined) {
                yield* threadManagement
                  .dispatch({
                    type: "message.dispatch",
                    createdBy: "agent",
                    creationSource: "mcp",
                    commandId: stableCommandId({
                      scope,
                      requestKey: key,
                      operation: "dispatch-thread",
                      index,
                    }),
                    threadId,
                    senderThreadId: scope.thread.threadId,
                    messageId: stableMessageId({
                      scope,
                      requestKey: key,
                      index,
                    }),
                    text: request.prompt,
                    attachments: [],
                    modelSelection: target.modelSelection,
                    dispatchMode: { type: "start_immediately" },
                  })
                  .pipe(
                    Effect.mapError((error) =>
                      failure(
                        "orchestration_error",
                        `Unable to start thread ${index + 1}: ${errorMessage(error)}`,
                      ),
                    ),
                  );
              }
              const projection = yield* loadProjection(threadId);
              const run = projection.runs.at(-1);
              yield* threadManagement
                .dispatch({
                  type: "thread.created.record",
                  commandId: stableCommandId({
                    scope,
                    requestKey: key,
                    operation: "record-created-thread",
                    index,
                  }),
                  parentThreadId: scope.thread.threadId,
                  parentRunId: parentRun.id,
                  parentNodeId,
                  targetThreadId: threadId,
                  targetRunId: run?.id ?? null,
                })
                .pipe(
                  Effect.mapError((error) =>
                    failure(
                      "orchestration_error",
                      `Unable to record thread ${index + 1} in the parent timeline: ${errorMessage(error)}`,
                    ),
                  ),
                );
              return {
                threadId,
                runId: run?.id ?? null,
                status: run?.status ?? "idle",
                title: projection.thread.title,
                createdBy: projection.thread.createdBy,
                creationSource: projection.thread.creationSource,
                providerInstanceId: target.modelSelection.instanceId,
                model: target.modelSelection.model,
              } satisfies OrchestratorMcpCreatedThread;
            }),
          { concurrency: 1 },
        );
        return { threads: created };
      }),
    listThreads: (scope, input) =>
      Effect.gen(function* () {
        const { parent } = yield* loadCaller(scope);
        const projectId = yield* resolveProjectTarget(parent, input.projectId);
        const projectThreads = yield* threadManagement
          .listProjectThreads({
            projectId,
            includeSubagents: input.includeSubagents !== false,
          })
          .pipe(
            Effect.mapError((error) =>
              failure("orchestration_error", `Unable to list threads: ${errorMessage(error)}`),
            ),
          );
        const nowMs = yield* Clock.currentTimeMillis;
        const statuses = input.statuses === undefined ? null : new Set(input.statuses);
        const titleContains = input.titleContains?.toLocaleLowerCase();
        const filtered = projectThreads
          .filter(
            (thread) =>
              statuses === null || statuses.has(thread.activityRunStatus ?? thread.status),
          )
          .filter(
            (thread) =>
              input.settled === undefined || threadSettlement(thread).settled === input.settled,
          )
          .filter(
            (thread) => input.snoozed === undefined || isSnoozed(thread, nowMs) === input.snoozed,
          )
          .filter(
            (thread) =>
              titleContains === undefined ||
              thread.title.toLocaleLowerCase().includes(titleContains),
          );
        const cursor = input.cursor ?? 0;
        const limit = input.limit ?? DEFAULT_THREAD_LIST_LIMIT;
        const page = filtered.slice(cursor, cursor + limit);
        const nextCursor = cursor + page.length < filtered.length ? cursor + page.length : null;
        return {
          projectId,
          currentThreadId: parent?.thread.id ?? null,
          threads: page.map((shell) => listItemFromShell(shell, nowMs)),
          nextCursor,
          total: filtered.length,
        } satisfies OrchestratorMcpThreadListResult;
      }),
    readThread: (scope, input) =>
      Effect.gen(function* () {
        const { parent, target, shell } = yield* loadReadableThread(scope, input.threadId);
        const view = input.view ?? "messages";
        const afterPosition = input.afterPosition ?? -1;
        const limit = input.limit ?? threadReadDefaultLimit(view);
        const maxChars = input.maxCharsPerItem ?? DEFAULT_THREAD_ITEM_MAX_CHARS;
        const timeline = yield* threadManagement
          .getTimelinePage(input.threadId, {
            afterPosition,
            limit,
            view,
            ...(input.itemId === undefined ? {} : { itemId: input.itemId }),
          })
          .pipe(Effect.mapError(threadManagementFailure));
        const page = timeline.items;
        const messageIdsByThread = new Map<ThreadId, Array<MessageId>>();
        for (const row of page) {
          if (row.item.type !== "user_message" && row.item.type !== "assistant_message") continue;
          const ids = messageIdsByThread.get(row.sourceThreadId) ?? [];
          ids.push(row.item.messageId);
          messageIdsByThread.set(row.sourceThreadId, ids);
        }
        const sourceMessages = yield* Effect.forEach(
          [...messageIdsByThread],
          ([threadId, messageIds]) =>
            threadManagement.getThreadRecords(threadId, ["messages"], { messageIds }).pipe(
              Effect.map((records) => [threadId, records.messages] as const),
              Effect.mapError(threadManagementFailure),
            ),
          { concurrency: 1 },
        );
        const messagesByThreadId = new Map(sourceMessages);
        const returnedRunIds = new Set(
          page
            .filter((row) => row.sourceThreadId === target.thread.id)
            .map((row) => row.item.runId),
        );
        const tasks =
          parent === undefined ? [] : directAppOwnedChildTasks(parent, target, returnedRunIds);
        if (
          parent !== undefined &&
          scope.thread !== undefined &&
          tasks.length > 0 &&
          (input.textOffset ?? 0) === 0
        ) {
          for (const task of tasks) {
            const transfer = taskResultTransfer(parent, target, task);
            const resultRunId = transfer?.sourcePoint.runId ?? delegatedTaskRun(target, task)?.id;
            const resultRunIds = resultRunId === undefined ? [] : [resultRunId];
            const resultRecords = yield* threadManagement
              .getThreadRecords(target.thread.id, ["messages", "turnItems"], {
                messageRoles: ["assistant"],
                messageRunIds: resultRunIds,
                turnItemRunIds: resultRunIds,
                turnItemTypes: ["assistant_message", "error"],
              })
              .pipe(Effect.mapError(threadManagementFailure));
            if (
              pageIncludesTerminalTaskResult({
                parent,
                page,
                task,
                target: { ...target, ...resultRecords },
                maxChars,
              })
            ) {
              yield* readTask(
                scope as McpThreadInvocationScope,
                task.id,
                false,
                true,
                "thread-read-acknowledge",
              );
            }
          }
        }
        return {
          thread: threadDetail(target, timeline.totalItems, shell, yield* Clock.currentTimeMillis),
          recentRuns: target.runs
            .toSorted((left, right) => right.ordinal - left.ordinal)
            .slice(0, input.runLimit ?? DEFAULT_THREAD_RUN_LIMIT)
            .map(threadRun),
          items: page.map((row) =>
            timelineItem({
              row,
              maxChars,
              messagesByThreadId,
              ...(input.itemId === undefined ? {} : { textOffset: input.textOffset ?? 0 }),
            }),
          ),
          nextPosition: page.at(-1)?.position ?? null,
          hasMore: timeline.hasMore,
        } satisfies OrchestratorMcpThreadReadResult;
      }),
    sendToThread: (scope, input) =>
      Effect.gen(function* () {
        const { parent, limits, target } = yield* loadScopedThread(scope, input.threadId);
        yield* assertLiveCallerForOtherThread(scope, parent, target);
        yield* resolveRuntimeMode(limits.runtimeMode, target.thread.runtimeMode);
        yield* resolveInteractionMode(limits.interactionMode, target.thread.interactionMode);

        const mode = input.mode ?? "auto";
        const key = yield* requestKey(input.clientRequestId);
        const messageId = stableOperationMessageId({
          scope,
          requestKey: key,
          operation: "thread-send",
        });
        const result = yield* threadManagement
          .sendToThread({
            projectId: target.thread.projectId,
            commandId: stableCommandId({
              scope,
              requestKey: key,
              operation: "thread-send",
            }),
            threadId: input.threadId,
            ...(parent === undefined ? {} : { senderThreadId: parent.thread.id }),
            messageId,
            text: input.message,
            attachments: [],
            mode,
            createdBy: "agent",
            creationSource: "mcp",
          })
          .pipe(
            Effect.mapError((error) =>
              isThreadManagementError(error)
                ? threadManagementFailure(error)
                : failure(
                    "orchestration_error",
                    `Unable to send to thread ${input.threadId}: ${errorMessage(error)}`,
                  ),
            ),
          );
        return {
          threadId: input.threadId,
          messageId,
          runId: result.run.id,
          ...(result.run.delegatedTaskId === undefined
            ? {}
            : { taskId: result.run.delegatedTaskId }),
          status: result.run.status,
          delivery: result.delivery,
        } satisfies OrchestratorMcpThreadSendResult;
      }),
    waitForThread: (scope, input) =>
      Effect.gen(function* () {
        const { target } = yield* loadScopedThread(scope, input.threadId);
        const result = yield* threadManagement
          .waitForThread({
            projectId: target.thread.projectId,
            threadId: input.threadId,
            ...(input.runId === undefined ? {} : { runId: input.runId }),
            timeoutMs: Math.min(
              MAX_WAIT_TIMEOUT_MS,
              Math.max(1, input.timeoutMs ?? DEFAULT_WAIT_TIMEOUT_MS),
            ),
          })
          .pipe(Effect.mapError(threadManagementFailure));
        return {
          threadId: input.threadId,
          runId: result.run?.id ?? null,
          status: result.run?.status ?? "idle",
          timedOut: result.timedOut,
        } satisfies OrchestratorMcpThreadWaitResult;
      }),
    interruptThread: (scope, input) =>
      Effect.gen(function* () {
        const { parent, limits, target } = yield* loadScopedThread(scope, input.threadId);
        yield* assertLiveCallerForOtherThread(scope, parent, target);
        // Stopping another thread's work is a write: it must run within the caller's modes.
        yield* resolveRuntimeMode(limits.runtimeMode, target.thread.runtimeMode);
        yield* resolveInteractionMode(limits.interactionMode, target.thread.interactionMode);
        const key = yield* requestKey(input.clientRequestId);
        const result = yield* threadManagement
          .interruptThread({
            projectId: target.thread.projectId,
            commandId: stableCommandId({
              scope,
              requestKey: key,
              operation: "thread-interrupt",
            }),
            threadId: input.threadId,
            ...(input.runId === undefined ? {} : { runId: input.runId }),
            ...(input.reason === undefined ? {} : { reason: input.reason }),
          })
          .pipe(
            Effect.mapError((error) =>
              isThreadManagementError(error)
                ? threadManagementFailure(error)
                : failure(
                    "orchestration_error",
                    `Unable to interrupt thread ${input.threadId}: ${errorMessage(error)}`,
                  ),
            ),
          );
        if (result.type === "no_active_run") {
          return {
            threadId: input.threadId,
            runId: null,
            status: "no_active_run",
          } satisfies OrchestratorMcpThreadInterruptResult;
        }
        return {
          threadId: input.threadId,
          runId: result.run.id,
          status: result.type === "already_terminal" ? result.run.status : "interrupt_requested",
        } satisfies OrchestratorMcpThreadInterruptResult;
      }),
  });
});

export const layer: Layer.Layer<
  OrchestratorMcpService,
  never,
  | Crypto.Crypto
  | ThreadManagementService.ThreadManagementService
  | ThreadLaunchService.ThreadLaunchService
  | ProviderRegistry.ProviderRegistry
  | ProviderAdapterRegistry.ProviderAdapterRegistryV2
  | ScheduledTaskService.ScheduledTaskService
  | ProjectService.ProjectService
  | SecretRequests.SecretRequests
  | TaskBoardService.TaskBoardService
  | ServerSettings.ServerSettingsService
  | SubagentRuns.SubagentRuns
  | UsageService.UsageService
> = Layer.effect(OrchestratorMcpService, make);
