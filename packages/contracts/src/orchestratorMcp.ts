import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import * as SchemaTransformation from "effect/SchemaTransformation";

import {
  ContextTransferId,
  IsoDateTime,
  MessageId,
  NodeId,
  NonNegativeInt,
  PositiveInt,
  ProjectId,
  RunId,
  RuntimeRequestId,
  ScheduledTaskId,
  SecretRef,
  ThreadId,
  TrimmedNonEmptyString,
  TurnItemId,
} from "./baseSchemas.ts";
import {
  ScheduledTaskRunStatus,
  ScheduledTaskSchedule,
  ScheduledTaskUpsertSchedule,
} from "./scheduledTask.ts";
import {
  ProviderInteractionMode,
  ProviderRequestKind,
  ProviderUserInputAnswers,
  RuntimeMode,
} from "./providerPolicy.ts";
import { PullRequestState } from "./pullRequest.ts";
import {
  TaskBoardDueDate,
  TaskBoardMilestoneVersion,
  TaskBoardParentSlug,
  TaskBoardRequestKind,
  TaskBoardTaskPriority,
  TaskBoardChecklistTick,
  TaskBoardTaskStatus,
} from "./taskBoard.ts";
import {
  ThreadLinkedPullRequest,
  ThreadPullRequestKey,
  ThreadPullRequestLinkSource,
} from "./threadPullRequest.ts";
import { ThreadTitleRegeneration } from "./threadTitle.ts";
import {
  OrchestrationV2Actor,
  OrchestrationV2CreationSource,
  OrchestrationV2RunStatus,
  OrchestrationV2ThreadLaunchWorkspaceStrategy,
  OrchestrationV2TurnItemStatus,
} from "./orchestrationV2.ts";
import {
  ProviderOptionDescriptor,
  ProviderOptionSelection,
  ProviderOptionSelectionValue,
} from "./model.ts";
import { ProviderDriverKind, ProviderInstanceId } from "./providerInstance.ts";

const OrchestratorMcpPrompt = TrimmedNonEmptyString.check(Schema.isMaxLength(120_000));
const OrchestratorMcpTitle = TrimmedNonEmptyString.check(Schema.isMaxLength(512));
const OrchestratorMcpClientRequestId = TrimmedNonEmptyString.check(
  Schema.isMaxLength(256),
).annotate({ description: "Reuse it to retry the same call. A new call gets a new key." });

/**
 * OpenCode 1.15 has been observed serializing nested MCP union objects as JSON
 * strings. Keep the structured object as the documented form while accepting
 * that compatibility shape at the tool boundary and decoding it immediately.
 */
const OrchestratorMcpScheduleFromJsonString = Schema.fromJsonString(
  ScheduledTaskUpsertSchedule,
).annotate({
  description: "JSON-text schedule. Prefer the object form.",
});

const OrchestratorMcpSchedule = Schema.Union([
  ScheduledTaskUpsertSchedule,
  OrchestratorMcpScheduleFromJsonString,
]).annotate({
  description:
    "Trigger: {type:'interval',everyMs}, {type:'fixed_time',timeOfDay,weekdays?}, or {type:'webhook'}.",
});

const OrchestratorMcpTargetOptionsFromRecord = Schema.Record(
  Schema.String,
  ProviderOptionSelectionValue,
).pipe(
  Schema.decodeTo(
    Schema.Array(ProviderOptionSelection),
    SchemaTransformation.transformEffect({
      decode: (record) =>
        Effect.succeed(Object.entries(record).map(([id, value]) => ({ id, value }))),
      encode: (selections: ReadonlyArray<ProviderOptionSelection>) =>
        Effect.succeed(
          Object.fromEntries(selections.map((selection) => [selection.id, selection.value])),
        ),
    }),
  ),
);

export const OrchestratorMcpTargetOptions = Schema.Union([
  Schema.Array(ProviderOptionSelection),
  OrchestratorMcpTargetOptionsFromRecord,
]);
export type OrchestratorMcpTargetOptions = typeof OrchestratorMcpTargetOptions.Type;

export const OrchestratorMcpTarget = Schema.Struct({
  providerInstanceId: Schema.optional(
    ProviderInstanceId.annotate({
      description: "Provider instance id from `leo_orchestrator_capabilities`.",
    }),
  ),
  driverKind: Schema.optional(
    ProviderDriverKind.annotate({
      description: "Prefer `providerInstanceId`.",
    }),
  ),
  model: Schema.optional(
    TrimmedNonEmptyString.annotate({
      description: "Model id advertised for the selected provider instance.",
    }),
  ),
  options: Schema.optional(
    OrchestratorMcpTargetOptions.annotate({
      description:
        "Model options from orchestrator_capabilities. For the same provider instance and model, overrides individual inherited values; [] or {} clears them. Claude: {effort: 'max', fastMode: true}; Codex: {reasoningEffort: 'max', serviceTier: 'priority'}. Only use options advertised by the selected model.",
    }),
  ),
});
export type OrchestratorMcpTarget = typeof OrchestratorMcpTarget.Type;

export const OrchestratorMcpRuntimeMode = Schema.Union([Schema.Literal("inherit"), RuntimeMode]);
export type OrchestratorMcpRuntimeMode = typeof OrchestratorMcpRuntimeMode.Type;

export const OrchestratorMcpInteractionMode = Schema.Union([
  Schema.Literal("inherit"),
  ProviderInteractionMode,
]);
export type OrchestratorMcpInteractionMode = typeof OrchestratorMcpInteractionMode.Type;

export const OrchestratorMcpTaskRole = Schema.Literals([
  "implementation",
  "research",
  "review",
  "design",
  "test",
  "general",
]);
export type OrchestratorMcpTaskRole = typeof OrchestratorMcpTaskRole.Type;

export const OrchestratorMcpDelegatedTaskStatus = Schema.Literals([
  "queued",
  "running",
  "waiting",
  "completed",
  "failed",
  "cancelled",
  "interrupted",
]);
export type OrchestratorMcpDelegatedTaskStatus = typeof OrchestratorMcpDelegatedTaskStatus.Type;

export const OrchestratorMcpTerminalDelegatedTaskStatus = Schema.Literals([
  "completed",
  "failed",
  "cancelled",
  "interrupted",
]);
export type OrchestratorMcpTerminalDelegatedTaskStatus =
  typeof OrchestratorMcpTerminalDelegatedTaskStatus.Type;

export const OrchestratorMcpDelegateTaskInput = Schema.Struct({
  task: OrchestratorMcpPrompt,
  target: Schema.optional(OrchestratorMcpTarget),
  title: Schema.optional(OrchestratorMcpTitle),
  role: Schema.optional(OrchestratorMcpTaskRole),
  reason: Schema.optional(
    TrimmedNonEmptyString.check(Schema.isMaxLength(200)).annotate({
      description: "Why this model and effort fit the task, in a few words. The user sees it.",
    }),
  ),
  userRequested: Schema.optional(
    Schema.Boolean.annotate({
      description:
        "True only when the user asked for a helper in this chat. It passes the Settings switch that stops agent-started helpers and allows more helpers at once. Never set it on your own.",
    }),
  ),
  subagent: Schema.optional(
    TrimmedNonEmptyString.check(Schema.isMaxLength(64)).annotate({
      description:
        "Name of a subagent in .agents/subagents/. The child starts as that persona. Its model applies when `target` names none.",
    }),
  ),
  context: Schema.optional(
    Schema.Literals(["auto", "raw", "full"]).annotate({
      description:
        "What the child loads at start. 'raw': only your message, no instruction files, no skills; it can Read files when it needs them. 'full': the normal start with the project's instruction files. Default 'auto': full for a worktree child, an implementation role or a named subagent, raw otherwise. Put everything the child needs in `task`. A raw child that lacks context replies `NEEDS_CONTEXT:`; start it again with 'full'.",
    }),
  ),
  tools: Schema.optional(
    Schema.Array(TrimmedNonEmptyString.check(Schema.isMaxLength(64)))
      .check(Schema.isMaxLength(16))
      .annotate({
        description:
          "Raw child only. The built-in tools it may use. Default Read, Grep and Glob. Pass an empty list for a child that only answers from the message.",
      }),
  ),
  isolation: Schema.optional(
    Schema.Literals(["shared", "worktree"]).annotate({
      description:
        "Defaults to shared: use the parent's checkout. Worktree creates a separate checkout from the parent's current local commit before starting the child. Uncommitted edits are not copied.",
    }),
  ),
  mode: Schema.optional(
    Schema.Literals(["async", "wait"]).annotate({
      description:
        "Default 'async'. 'wait' only if this turn needs the result. A blocking question or pending approval in the child ends the wait early.",
    }),
  ),
  timeoutMs: Schema.optional(Schema.Finite).annotate({
    description:
      "Mode 'wait' only. Default 10 min. A timeout returns waitTimedOut=true and does not cancel the child.",
  }),
  clientRequestId: Schema.optional(OrchestratorMcpClientRequestId),
  acceptance: Schema.optional(
    Schema.Struct({
      command: TrimmedNonEmptyString.check(Schema.isMaxLength(2_000)).annotate({
        description:
          "Command run once in the child's worktree when it completes. On Windows it runs in PowerShell (pwsh, else powershell.exe), elsewhere in sh. Exit code 0 passes, so end a test with `exit 1` when it fails: printing False still exits 0.",
      }),
      gate: Schema.optional(
        PositiveInt.annotate({
          description:
            "Number of the card's Done when item, from 1, that this command proves. A pass ticks it. Optional when the card has one item.",
        }),
      ),
    }).annotate({
      description:
        "Optional check on the child's work. The result has an `acceptance` block (verdict, output tail). The child is not retried.",
    }),
  ),
  runtimeMode: Schema.optional(
    OrchestratorMcpRuntimeMode.annotate({
      description:
        "Defaults to inherit; omit it unless the user asks for a supervised child. A narrower mode is not a read-only switch: on most providers, approval-required and auto-accept-edits pause the child at each action that needs approval until a person approves it in the child's thread, which this thread cannot do. To limit what the child does, say so in the task. A mode ranked above this thread's is rejected; that ranking does not promise the child's provider permissions are narrower than this thread's.",
    }),
  ),
  interactionMode: Schema.optional(OrchestratorMcpInteractionMode),
  workspaceStrategy: Schema.optional(
    OrchestrationV2ThreadLaunchWorkspaceStrategy.annotate({
      description:
        "Optional workspace strategy for isolated speculative branching ({type:\x27worktree\x27, baseRef, branch?, startFromOrigin?} or {type:\x27existing_worktree\x27, worktreePath, branch?} or {type:\x27root\x27, branch?}). When omitted, child inherits the parent\x27s worktree.",
    }),
  ),
});
export type OrchestratorMcpDelegateTaskInput = typeof OrchestratorMcpDelegateTaskInput.Type;

/** Provider-reported cost of a delegated child thread. Null means not reported. */
export const OrchestratorMcpDelegatedTaskUsage = Schema.Struct({
  usageStatus: Schema.Literals(["complete", "partial", "unavailable"]),
  inputTokens: Schema.NullOr(NonNegativeInt),
  outputTokens: Schema.NullOr(NonNegativeInt),
  cachedInputTokens: Schema.NullOr(NonNegativeInt),
  reasoningTokens: Schema.NullOr(NonNegativeInt),
  providerTurnCount: NonNegativeInt,
  runCount: NonNegativeInt,
  wallTimeMs: Schema.NullOr(NonNegativeInt),
});
export type OrchestratorMcpDelegatedTaskUsage = typeof OrchestratorMcpDelegatedTaskUsage.Type;

/** Verdict of a delegate_task acceptance command. "error" means the command could not run. */
export const OrchestratorMcpAcceptanceResult = Schema.Struct({
  command: Schema.String,
  verdict: Schema.Literals(["pass", "fail", "error"]),
  exitCode: Schema.NullOr(Schema.Number),
  outputTail: Schema.String,
});
export type OrchestratorMcpAcceptanceResult = typeof OrchestratorMcpAcceptanceResult.Type;

export const OrchestratorMcpDelegateTaskResult = Schema.Struct({
  taskId: NodeId,
  childThreadId: ThreadId,
  childRunId: Schema.NullOr(RunId),
  childNodeId: NodeId,
  status: OrchestratorMcpDelegatedTaskStatus,
  workState: Schema.Literals(["working", "waiting_for_children", "result_available"]),
  hasPendingChildRuns: Schema.Boolean,
  latestTerminalRunId: Schema.NullOr(RunId),
  latestTerminalStatus: Schema.NullOr(OrchestratorMcpTerminalDelegatedTaskStatus),
  latestTerminalSummary: Schema.NullOr(Schema.String),
  latestTerminalResultContextTransferId: Schema.NullOr(ContextTransferId),
  providerInstanceId: ProviderInstanceId,
  model: Schema.NullOr(Schema.String),
  options: Schema.optional(
    Schema.Array(ProviderOptionSelection).annotate({
      description:
        "Stored model option selections for the child run, or its thread before a run starts. Omitted selections use provider defaults.",
    }),
  ),
  summary: Schema.NullOr(Schema.String),
  routingReason: Schema.optional(TrimmedNonEmptyString),
  resultContextTransferId: Schema.NullOr(ContextTransferId),
  hasPendingQuestion: Schema.Boolean.annotate({
    description:
      "Blocking question ends mode=wait. Pass threadId=childThreadId to t3_pending_request_list, t3_pending_request_read (with requestId) and t3_pending_request_respond, or ask the user; the task's completion still wakes this thread.",
  }),
  pendingApproval: Schema.NullOr(
    Schema.Struct({ requestId: RuntimeRequestId, kind: ProviderRequestKind, runId: RunId }),
  ).annotate({
    description:
      "Identity of the oldest pending live approval for this task's own unfinished work, or null. Ends mode=wait without cancelling the child; completion still wakes this thread. This grants no approval authority. Read the fresh full request in childThreadId before responding: the record can outlive its provider callback. Decisions remain with the child's existing approval holder; pending request tools answer questions only.",
  }),
  waitTimedOut: Schema.Boolean.annotate({
    description: "True only on the timed-out wait call. The child keeps running.",
  }),
  worktreePath: Schema.optional(Schema.NullOr(TrimmedNonEmptyString)),
  branch: Schema.optional(Schema.NullOr(TrimmedNonEmptyString)),
  usage: Schema.optional(OrchestratorMcpDelegatedTaskUsage),
  acceptance: Schema.optional(OrchestratorMcpAcceptanceResult),
});
export type OrchestratorMcpDelegateTaskResult = typeof OrchestratorMcpDelegateTaskResult.Type;

export const OrchestratorMcpTaskStatusInput = Schema.Struct({
  taskId: NodeId,
});
export type OrchestratorMcpTaskStatusInput = typeof OrchestratorMcpTaskStatusInput.Type;

export const OrchestratorMcpTaskCancelInput = Schema.Struct({
  taskId: NodeId,
  reason: Schema.optional(Schema.String.check(Schema.isMaxLength(2_000))),
  clientRequestId: Schema.optional(OrchestratorMcpClientRequestId),
});
export type OrchestratorMcpTaskCancelInput = typeof OrchestratorMcpTaskCancelInput.Type;

export const OrchestratorMcpTaskCancelResult = Schema.Struct({
  taskId: NodeId,
  status: Schema.Literals(["cancel_requested", "completed", "failed", "cancelled", "interrupted"]),
});
export type OrchestratorMcpTaskCancelResult = typeof OrchestratorMcpTaskCancelResult.Type;

export const OrchestratorMcpCreateThreadRequest = Schema.Struct({
  prompt: Schema.optional(OrchestratorMcpPrompt),
  title: Schema.optional(OrchestratorMcpTitle),
  target: Schema.optional(OrchestratorMcpTarget),
  runtimeMode: Schema.optional(OrchestratorMcpRuntimeMode),
  interactionMode: Schema.optional(OrchestratorMcpInteractionMode),
});
export type OrchestratorMcpCreateThreadRequest = typeof OrchestratorMcpCreateThreadRequest.Type;

export const OrchestratorMcpCreateThreadsInput = Schema.Struct({
  threads: Schema.Array(OrchestratorMcpCreateThreadRequest).check(
    Schema.isMinLength(1),
    Schema.isMaxLength(20),
  ),
  clientRequestId: Schema.optional(OrchestratorMcpClientRequestId),
});
export type OrchestratorMcpCreateThreadsInput = typeof OrchestratorMcpCreateThreadsInput.Type;

export const OrchestratorMcpCreatedThreadStatus = Schema.Union([
  Schema.Literal("idle"),
  Schema.Literal("preparing"),
  Schema.Literal("starting"),
  OrchestratorMcpDelegatedTaskStatus,
  Schema.Literal("rolled_back"),
]);
export type OrchestratorMcpCreatedThreadStatus = typeof OrchestratorMcpCreatedThreadStatus.Type;

export const OrchestratorMcpCreatedThread = Schema.Struct({
  threadId: ThreadId,
  runId: Schema.NullOr(RunId),
  status: OrchestratorMcpCreatedThreadStatus,
  title: Schema.String,
  createdBy: OrchestrationV2Actor,
  creationSource: OrchestrationV2CreationSource,
  providerInstanceId: ProviderInstanceId,
  model: Schema.String,
});
export type OrchestratorMcpCreatedThread = typeof OrchestratorMcpCreatedThread.Type;

export const OrchestratorMcpCreateThreadsResult = Schema.Struct({
  threads: Schema.Array(OrchestratorMcpCreatedThread),
});
export type OrchestratorMcpCreateThreadsResult = typeof OrchestratorMcpCreateThreadsResult.Type;

export const OrchestratorMcpThreadStatus = Schema.Union([
  Schema.Literal("idle"),
  OrchestrationV2RunStatus,
]);
export type OrchestratorMcpThreadStatus = typeof OrchestratorMcpThreadStatus.Type;

const OrchestratorMcpProjectTarget = Schema.optional(
  ProjectId.annotate({
    description: "Project to use. Default: your thread's project. Required outside a thread.",
  }),
);

export const OrchestratorMcpThreadListInput = Schema.Struct({
  projectId: OrchestratorMcpProjectTarget,
  statuses: Schema.optional(
    Schema.Array(OrchestratorMcpThreadStatus).check(Schema.isMaxLength(10)),
  ),
  titleContains: Schema.optional(TrimmedNonEmptyString.check(Schema.isMaxLength(256))),
  settled: Schema.optional(Schema.Boolean),
  snoozed: Schema.optional(Schema.Boolean),
  includeSubagents: Schema.optional(Schema.Boolean),
  cursor: Schema.optional(NonNegativeInt),
  limit: Schema.optional(PositiveInt.check(Schema.isLessThanOrEqualTo(100))),
});
export type OrchestratorMcpThreadListInput = typeof OrchestratorMcpThreadListInput.Type;

/** A pull request linked to a thread; `state` is null until the host has been read. */
export const OrchestratorMcpThreadPullRequest = Schema.Struct({
  ...ThreadPullRequestKey.fields,
  url: TrimmedNonEmptyString,
  source: ThreadPullRequestLinkSource,
  state: Schema.NullOr(PullRequestState),
});
export type OrchestratorMcpThreadPullRequest = typeof OrchestratorMcpThreadPullRequest.Type;

export const OrchestratorMcpThreadListItem = Schema.Struct({
  threadId: ThreadId,
  title: Schema.String,
  createdBy: OrchestrationV2Actor,
  creationSource: OrchestrationV2CreationSource,
  status: OrchestratorMcpThreadStatus,
  latestRunId: Schema.NullOr(RunId),
  providerInstanceId: ProviderInstanceId,
  model: Schema.String,
  runtimeMode: RuntimeMode,
  interactionMode: ProviderInteractionMode,
  linkedPullRequest: Schema.NullOr(ThreadLinkedPullRequest),
  /** Missing on older servers. */
  pullRequests: Schema.optional(Schema.Array(OrchestratorMcpThreadPullRequest)),
  settled: Schema.Boolean,
  settledAt: Schema.NullOr(IsoDateTime),
  snoozed: Schema.Boolean,
  snoozedUntil: Schema.NullOr(IsoDateTime),
  parentThreadId: Schema.NullOr(ThreadId),
  relationshipToParent: Schema.NullOr(Schema.Literals(["fork", "subagent"])),
  itemCount: NonNegativeInt,
  createdAt: IsoDateTime,
  updatedAt: IsoDateTime,
});
export type OrchestratorMcpThreadListItem = typeof OrchestratorMcpThreadListItem.Type;

export const OrchestratorMcpThreadListResult = Schema.Struct({
  projectId: ProjectId,
  currentThreadId: Schema.NullOr(ThreadId),
  threads: Schema.Array(OrchestratorMcpThreadListItem),
  nextCursor: Schema.NullOr(NonNegativeInt),
  total: NonNegativeInt,
});
export type OrchestratorMcpThreadListResult = typeof OrchestratorMcpThreadListResult.Type;

export const OrchestratorMcpThreadReadInput = Schema.Struct({
  threadId: ThreadId,
  itemId: Schema.optional(TurnItemId),
  textOffset: Schema.optional(NonNegativeInt),
  view: Schema.optional(Schema.Literals(["messages", "activity"])),
  afterPosition: Schema.optional(NonNegativeInt),
  limit: Schema.optional(PositiveInt.check(Schema.isLessThanOrEqualTo(100))).annotate({
    description: "Max items, 1 to 100.",
  }),
  runLimit: Schema.optional(PositiveInt.check(Schema.isLessThanOrEqualTo(50))).annotate({
    description: "Max recent runs, 1 to 50.",
  }),
  maxCharsPerItem: Schema.optional(PositiveInt.check(Schema.isLessThanOrEqualTo(50_000))).annotate({
    description: "Max chars per item, 1 to 50000.",
  }),
});
export type OrchestratorMcpThreadReadInput = typeof OrchestratorMcpThreadReadInput.Type;

export const OrchestratorMcpThreadDetail = Schema.Struct({
  threadId: ThreadId,
  projectId: ProjectId,
  title: Schema.String,
  createdBy: OrchestrationV2Actor,
  creationSource: OrchestrationV2CreationSource,
  status: OrchestratorMcpThreadStatus,
  latestRunId: Schema.NullOr(RunId),
  activeRunId: Schema.NullOr(RunId),
  providerInstanceId: ProviderInstanceId,
  model: Schema.String,
  runtimeMode: RuntimeMode,
  interactionMode: ProviderInteractionMode,
  linkedPullRequest: Schema.NullOr(ThreadLinkedPullRequest),
  /** Missing on older servers. */
  pullRequests: Schema.optional(Schema.Array(OrchestratorMcpThreadPullRequest)),
  titleRegeneration: Schema.NullOr(ThreadTitleRegeneration),
  branch: Schema.NullOr(Schema.String),
  worktreePath: Schema.NullOr(Schema.String),
  parentThreadId: Schema.NullOr(ThreadId),
  relationshipToParent: Schema.NullOr(Schema.Literals(["fork", "subagent"])),
  runCount: NonNegativeInt,
  itemCount: NonNegativeInt,
  pendingRequestCount: NonNegativeInt,
  archived: Schema.Boolean,
  settled: Schema.Boolean,
  settledAt: Schema.NullOr(IsoDateTime),
  snoozed: Schema.Boolean,
  snoozedUntil: Schema.NullOr(IsoDateTime),
  createdAt: IsoDateTime,
  updatedAt: IsoDateTime,
});
export type OrchestratorMcpThreadDetail = typeof OrchestratorMcpThreadDetail.Type;

export const OrchestratorMcpThreadRun = Schema.Struct({
  runId: RunId,
  ordinal: PositiveInt,
  status: OrchestrationV2RunStatus,
  providerInstanceId: ProviderInstanceId,
  model: Schema.String,
  requestedAt: IsoDateTime,
  startedAt: Schema.NullOr(IsoDateTime),
  completedAt: Schema.NullOr(IsoDateTime),
});
export type OrchestratorMcpThreadRun = typeof OrchestratorMcpThreadRun.Type;

export const OrchestratorMcpThreadTimelineItem = Schema.Struct({
  position: NonNegativeInt,
  visibility: Schema.Literals(["local", "inherited", "synthetic"]),
  sourceThreadId: ThreadId,
  itemId: TurnItemId,
  subagentId: Schema.optional(NodeId),
  runId: Schema.NullOr(RunId),
  messageId: Schema.NullOr(MessageId),
  createdBy: Schema.NullOr(OrchestrationV2Actor),
  creationSource: Schema.NullOr(OrchestrationV2CreationSource),
  senderThreadId: Schema.optional(ThreadId),
  type: Schema.String,
  status: OrchestrationV2TurnItemStatus,
  title: Schema.NullOr(Schema.String),
  text: Schema.NullOr(Schema.String),
  textTruncated: Schema.Boolean,
  nextTextOffset: Schema.optional(Schema.NullOr(NonNegativeInt)),
  updatedAt: IsoDateTime,
});
export type OrchestratorMcpThreadTimelineItem = typeof OrchestratorMcpThreadTimelineItem.Type;

export const OrchestratorMcpThreadReadResult = Schema.Struct({
  thread: OrchestratorMcpThreadDetail,
  recentRuns: Schema.Array(OrchestratorMcpThreadRun),
  items: Schema.Array(OrchestratorMcpThreadTimelineItem),
  nextPosition: Schema.NullOr(NonNegativeInt),
  hasMore: Schema.Boolean,
});
export type OrchestratorMcpThreadReadResult = typeof OrchestratorMcpThreadReadResult.Type;

export const OrchestratorMcpThreadSendInput = Schema.Struct({
  threadId: ThreadId,
  message: OrchestratorMcpPrompt,
  mode: Schema.optional(Schema.Literals(["auto", "queue", "steer", "restart"])),
  clientRequestId: Schema.optional(OrchestratorMcpClientRequestId),
});
export type OrchestratorMcpThreadSendInput = typeof OrchestratorMcpThreadSendInput.Type;

export const OrchestratorMcpThreadSendResult = Schema.Struct({
  threadId: ThreadId,
  messageId: MessageId,
  runId: RunId,
  taskId: Schema.optional(NodeId),
  status: OrchestrationV2RunStatus,
  delivery: Schema.Literals(["started", "queued", "steered", "restarted"]),
});
export type OrchestratorMcpThreadSendResult = typeof OrchestratorMcpThreadSendResult.Type;

export const OrchestratorMcpThreadWaitInput = Schema.Struct({
  threadId: ThreadId,
  runId: Schema.optional(RunId),
  timeoutMs: Schema.optional(Schema.Finite),
});
export type OrchestratorMcpThreadWaitInput = typeof OrchestratorMcpThreadWaitInput.Type;

export const OrchestratorMcpThreadWaitResult = Schema.Struct({
  threadId: ThreadId,
  runId: Schema.NullOr(RunId),
  status: OrchestratorMcpThreadStatus,
  timedOut: Schema.Boolean,
});
export type OrchestratorMcpThreadWaitResult = typeof OrchestratorMcpThreadWaitResult.Type;

export const OrchestratorMcpThreadInterruptInput = Schema.Struct({
  threadId: ThreadId,
  runId: Schema.optional(RunId),
  reason: Schema.optional(Schema.String.check(Schema.isMaxLength(2_000))),
  clientRequestId: Schema.optional(OrchestratorMcpClientRequestId),
});
export type OrchestratorMcpThreadInterruptInput = typeof OrchestratorMcpThreadInterruptInput.Type;

export const OrchestratorMcpThreadInterruptResult = Schema.Struct({
  threadId: ThreadId,
  runId: Schema.NullOr(RunId),
  status: Schema.Union([
    Schema.Literal("interrupt_requested"),
    Schema.Literal("no_active_run"),
    Schema.Literals(["completed", "failed", "cancelled", "interrupted", "rolled_back"]),
  ]),
});
export type OrchestratorMcpThreadInterruptResult = typeof OrchestratorMcpThreadInterruptResult.Type;

export const OrchestratorMcpProviderCapability = Schema.Struct({
  providerInstanceId: ProviderInstanceId,
  driverKind: ProviderDriverKind,
  displayName: Schema.NullOr(Schema.String),
  models: Schema.Array(
    Schema.Struct({
      id: Schema.String,
      label: Schema.NullOr(Schema.String),
      options: Schema.optional(Schema.Array(ProviderOptionDescriptor)),
    }),
  ),
  /** Total model count; set only when `models` was cut short. Pass providerInstanceId for all. */
  modelCount: Schema.optional(Schema.Number),
  /** Runtime modes the provider offers; omitted when it offers all of them. */
  runtimeModes: Schema.optional(Schema.Array(RuntimeMode)),
  canRunChildTask: Schema.Boolean,
  canRunCrossProviderChildTask: Schema.Boolean,
  constraints: Schema.Array(Schema.String),
});
export type OrchestratorMcpProviderCapability = typeof OrchestratorMcpProviderCapability.Type;

export const OrchestratorMcpCapabilitiesInput = Schema.Struct({
  providerInstanceId: Schema.optional(
    ProviderInstanceId.annotate({
      description:
        "List only this provider instance, with each model's selectable options. Omit to list every provider with at most 8 models each and no per-model options, which keeps the result small.",
    }),
  ),
});
export type OrchestratorMcpCapabilitiesInput = typeof OrchestratorMcpCapabilitiesInput.Type;

export const OrchestratorMcpCapabilitiesResult = Schema.Struct({
  parentThreadId: Schema.NullOr(ThreadId),
  inheritedProviderInstanceId: Schema.NullOr(ProviderInstanceId),
  inheritedModel: Schema.NullOr(Schema.String),
  inheritedOptions: Schema.optional(Schema.Array(ProviderOptionSelection)),
  runtimeMode: RuntimeMode,
  interactionMode: ProviderInteractionMode,
  providers: Schema.Array(OrchestratorMcpProviderCapability),
  /** True when models were listed without `options`; pass providerInstanceId to get them. */
  modelOptionsOmitted: Schema.optional(Schema.Literal(true)),
  features: Schema.Struct({
    appOwnedSubagents: Schema.Boolean,
    asyncPolling: Schema.Boolean,
    cancellation: Schema.Boolean,
    batchThreadCreation: Schema.Boolean,
    threadManagement: Schema.Boolean,
    incrementalThreadRead: Schema.Boolean,
    scheduledTasks: Schema.Boolean,
    maxBatchThreads: Schema.Number,
  }),
});
export type OrchestratorMcpCapabilitiesResult = typeof OrchestratorMcpCapabilitiesResult.Type;

export const OrchestratorMcpRankModelsInput = Schema.Struct({
  trigger: Schema.Literals(["search", "slices", "review", "longRun", "plannedExecution"]).annotate({
    description:
      "Why you spawn: search (wide search or reading), slices (independent slices), review (read-only second opinion), longRun (long tests, builds or waits), plannedExecution (you plan, a cheap child executes).",
  }),
});
export type OrchestratorMcpRankModelsInput = typeof OrchestratorMcpRankModelsInput.Type;

export const OrchestratorMcpRankModelsResult = Schema.Struct({
  trigger: Schema.String,
  /** The one benchmark metric every ranked model was compared on; null when none covers enough models. */
  scoreKey: Schema.NullOr(Schema.String),
  ranked: Schema.Array(
    Schema.Struct({
      providerInstanceId: Schema.String,
      model: Schema.String,
      tier: Schema.Literals(["cheap", "paid"]),
      tierBasis: Schema.Literals(["price", "measured"]),
      pinned: Schema.Boolean,
      /** Scores within 85 percent of the best ranked model. */
      fit: Schema.Boolean,
      score: Schema.NullOr(Schema.Number),
      outputPriceUsdPerMillion: Schema.NullOr(Schema.Number),
    }),
  ),
  /** Models left out: banned by the user, or on an account near its limit. */
  skipped: Schema.Array(
    Schema.Struct({
      providerInstanceId: Schema.String,
      model: Schema.String,
      reason: Schema.Literals(["banned", "near-limit"]),
    }),
  ),
  note: Schema.String,
});
export type OrchestratorMcpRankModelsResult = typeof OrchestratorMcpRankModelsResult.Type;

export const OrchestratorMcpScheduleTaskInput = Schema.Struct({
  projectId: OrchestratorMcpProjectTarget,
  prompt: OrchestratorMcpPrompt,
  schedule: OrchestratorMcpSchedule,
  title: Schema.optional(OrchestratorMcpTitle),
  enabled: Schema.optional(
    Schema.Boolean.annotate({ description: "Whether the schedule starts enabled; defaults true." }),
  ),
  bindToCurrentThread: Schema.optional(
    Schema.Boolean.annotate({
      description: "Default true: runs post in this thread. False: new thread per run.",
    }),
  ),
  clientRequestId: Schema.optional(OrchestratorMcpClientRequestId),
});
export type OrchestratorMcpScheduleTaskInput = typeof OrchestratorMcpScheduleTaskInput.Type;

/** `leo_schedule_task` creates a task, or updates one when `scheduledTaskId` is given. */
export const OrchestratorMcpSaveScheduledTaskInput = Schema.Struct({
  ...OrchestratorMcpScheduleTaskInput.fields,
  scheduledTaskId: Schema.optional(ScheduledTaskId),
  prompt: Schema.optional(OrchestratorMcpPrompt),
  schedule: Schema.optional(OrchestratorMcpSchedule),
});
export type OrchestratorMcpSaveScheduledTaskInput =
  typeof OrchestratorMcpSaveScheduledTaskInput.Type;

/** Summary of a scheduled task returned by the schedule/list/update tools. */
export const OrchestratorMcpScheduledTask = Schema.Struct({
  scheduledTaskId: ScheduledTaskId,
  title: Schema.String,
  prompt: Schema.String,
  enabled: Schema.Boolean,
  projectId: ProjectId,
  boundThreadId: Schema.NullOr(ThreadId),
  schedule: ScheduledTaskSchedule,
  nextRunAt: Schema.NullOr(IsoDateTime),
  lastRunStatus: ScheduledTaskRunStatus,
  webhookUrl: Schema.optional(Schema.String).annotate({
    description:
      "Public URL for the sender. Absent: no T3 Connect tunnel. The user must enable T3 Connect remote access.",
  }),
  webhookSignature: Schema.optional(Schema.Literals(["none", "set"])),
});
export type OrchestratorMcpScheduledTask = typeof OrchestratorMcpScheduledTask.Type;

export const OrchestratorMcpScheduleTaskResult = OrchestratorMcpScheduledTask;
export type OrchestratorMcpScheduleTaskResult = typeof OrchestratorMcpScheduleTaskResult.Type;

export const OrchestratorMcpListScheduledTasksInput = Schema.Struct({
  projectId: Schema.optional(
    ProjectId.annotate({
      description: "Default: your thread's project, or all outside a thread.",
    }),
  ),
});
export type OrchestratorMcpListScheduledTasksInput =
  typeof OrchestratorMcpListScheduledTasksInput.Type;

export const OrchestratorMcpListScheduledTasksResult = Schema.Struct({
  tasks: Schema.Array(OrchestratorMcpScheduledTask),
});
export type OrchestratorMcpListScheduledTasksResult =
  typeof OrchestratorMcpListScheduledTasksResult.Type;

export const OrchestratorMcpUpdateScheduledTaskInput = Schema.Struct({
  scheduledTaskId: ScheduledTaskId,
  prompt: Schema.optional(OrchestratorMcpPrompt),
  title: Schema.optional(OrchestratorMcpTitle),
  schedule: Schema.optional(OrchestratorMcpSchedule),
  enabled: Schema.optional(Schema.Boolean),
  bindToCurrentThread: Schema.optional(Schema.Boolean),
});
export type OrchestratorMcpUpdateScheduledTaskInput =
  typeof OrchestratorMcpUpdateScheduledTaskInput.Type;

export const OrchestratorMcpRequestSecretInput = Schema.Struct({
  label: TrimmedNonEmptyString.annotate({
    description: "Card title, such as 'GitHub webhook secret'.",
  }),
  reason: TrimmedNonEmptyString.annotate({
    description: "What it is for and where to get it.",
  }),
  placeholder: Schema.optional(TrimmedNonEmptyString),
  timeoutMs: Schema.optional(
    Schema.Int.check(Schema.isBetween({ minimum: 1_000, maximum: 60 * 60 * 1_000 })),
  ).annotate({ description: "Default 10 min." }),
  clientRequestId: Schema.optional(OrchestratorMcpClientRequestId).annotate({
    description: "Retry key for this ask. New key after a timeout or cancel.",
  }),
});
export type OrchestratorMcpRequestSecretInput = typeof OrchestratorMcpRequestSecretInput.Type;

export const OrchestratorMcpRequestSecretResult = Schema.Union([
  Schema.Struct({
    status: Schema.Literal("saved"),
    secretRef: SecretRef.annotate({
      description: "One-use. Pass to a tool that accepts a secretRef. You never see the value.",
    }),
  }),
  Schema.Struct({
    status: Schema.Literals(["declined", "cancelled", "timed_out"]).annotate({
      description:
        "declined: user chose not to. cancelled: ended with the run. timed_out: no answer in time. Ask again with a new `clientRequestId` if still needed.",
    }),
  }),
]);
export type OrchestratorMcpRequestSecretResult = typeof OrchestratorMcpRequestSecretResult.Type;

const OrchestratorMcpAskUserOption = Schema.Struct({
  label: TrimmedNonEmptyString.annotate({
    description:
      "Short option title (5 words max). Put the recommended option first and end its label with ' (Recommended)'.",
  }),
  description: TrimmedNonEmptyString.annotate({
    description:
      "Use the same form for every option, 20 words max: 'Why: <reason>. Wins when: <condition>.'",
  }),
});

const OrchestratorMcpAskUserQuestion = Schema.Struct({
  id: Schema.optional(TrimmedNonEmptyString).annotate({
    description:
      "Optional stable key for this question in the returned answers map. Defaults to q1, q2, ...",
  }),
  header: TrimmedNonEmptyString.annotate({
    description: "Short title for the question (a few words).",
  }),
  question: TrimmedNonEmptyString.annotate({
    description:
      "Concise question and context in plain text. Put options in the options array, never here.",
  }),
  options: Schema.Array(OrchestratorMcpAskUserOption)
    .check(Schema.isMinLength(2), Schema.isMaxLength(4))
    .annotate({ description: "2 to 4 concrete options, recommended option first." }),
  multiSelect: Schema.optional(Schema.Boolean).annotate({
    description: "Set true to let the user select more than one option.",
  }),
  allowCustomAnswer: Schema.optional(Schema.Boolean).annotate({
    description: "Set false to disable the custom answer input. Defaults to true.",
  }),
});
export const OrchestratorMcpAskUserInput = Schema.Struct({
  questions: Schema.Array(OrchestratorMcpAskUserQuestion)
    .check(Schema.isMinLength(1), Schema.isMaxLength(4))
    .annotate({ description: "1 to 4 independent questions to show in the card." }),
  timeoutMs: Schema.optional(
    Schema.Int.check(Schema.isBetween({ minimum: 1_000, maximum: 60 * 60 * 1_000 })),
  ).annotate({ description: "Default 10 min." }),
  clientRequestId: Schema.optional(OrchestratorMcpClientRequestId).annotate({
    description: "Retry key for this ask. New key after a timeout or cancel.",
  }),
});
export type OrchestratorMcpAskUserInput = typeof OrchestratorMcpAskUserInput.Type;

export const OrchestratorMcpAskUserResult = Schema.Union([
  Schema.Struct({
    status: Schema.Literal("answered"),
    requestId: RuntimeRequestId,
    answers: ProviderUserInputAnswers.annotate({
      description: "Answers keyed by question id.",
    }),
    additionalContext: Schema.optional(TrimmedNonEmptyString).annotate({
      description: "Optional turn-wide extra context provided alongside the answers.",
    }),
  }),
  Schema.Struct({
    status: Schema.Literals(["cancelled", "timed_out"]).annotate({
      description:
        "cancelled: user cancelled or run ended. timed_out: no answer yet. Antigravity: call again with the same arguments, because the card may still be open. Others: the card closed, so use a new `clientRequestId` to ask again.",
    }),
    requestId: RuntimeRequestId,
  }),
]);
export type OrchestratorMcpAskUserResult = typeof OrchestratorMcpAskUserResult.Type;

export const OrchestratorMcpPlanUpdateInput = Schema.Struct({
  steps: Schema.Array(
    Schema.Struct({
      text: TrimmedNonEmptyString.annotate({ description: "One concrete step, short." }),
      status: Schema.Literals(["pending", "running", "completed"]).annotate({
        description: "At most one step is running at a time.",
      }),
    }),
  )
    .check(Schema.isMinLength(1), Schema.isMaxLength(30))
    .annotate({ description: "The full step list. Each call replaces the thread plan." }),
  explanation: Schema.optional(Schema.String).annotate({
    description: "Optional one-line reason when you rewrite the steps.",
  }),
});
export type OrchestratorMcpPlanUpdateInput = typeof OrchestratorMcpPlanUpdateInput.Type;

export const OrchestratorMcpPlanUpdateResult = Schema.Struct({
  steps: Schema.Int,
  completed: Schema.Int,
});
export type OrchestratorMcpPlanUpdateResult = typeof OrchestratorMcpPlanUpdateResult.Type;

export const OrchestratorMcpDeleteScheduledTaskInput = Schema.Struct({
  scheduledTaskId: ScheduledTaskId,
});
export type OrchestratorMcpDeleteScheduledTaskInput =
  typeof OrchestratorMcpDeleteScheduledTaskInput.Type;

export const OrchestratorMcpDeleteScheduledTaskResult = Schema.Struct({
  scheduledTaskId: ScheduledTaskId,
  deleted: Schema.Boolean,
});
export type OrchestratorMcpDeleteScheduledTaskResult =
  typeof OrchestratorMcpDeleteScheduledTaskResult.Type;

const BoardTaskId = TrimmedNonEmptyString.annotate({
  description: "Task id as returned by board_task_list.",
});
const BoardProjectSlug = TrimmedNonEmptyString.annotate({
  description: "AIOS project slug, e.g. 'leonidas-code'.",
});

export const OrchestratorMcpBoardTaskListInput = Schema.Struct({
  projectSlug: Schema.optional(
    BoardProjectSlug.annotate({
      description:
        "Only list this AIOS project's tasks. Omit for the calling thread's project, or for every project when the caller is not in a project thread.",
    }),
  ),
  status: Schema.optional(
    Schema.Array(TaskBoardTaskStatus).annotate({
      description:
        "Statuses to include. Defaults to open work: todo, in_progress, review, blocked.",
    }),
  ),
  mine: Schema.optional(
    Schema.Boolean.annotate({ description: "True lists only tasks claimed by the current user." }),
  ),
  thisChat: Schema.optional(
    Schema.Boolean.annotate({
      description:
        "True lists only cards linked to this chat, in any project. Use it to find your card after a handoff or compaction.",
    }),
  ),
  query: Schema.optional(
    TrimmedNonEmptyString.annotate({
      description: "Only tasks whose title or id contains this text (case-insensitive).",
    }),
  ),
  limit: Schema.optional(
    Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 100 })).annotate({
      description: "Maximum rows to return. Default 25, max 100.",
    }),
  ),
});
export type OrchestratorMcpBoardTaskListInput = typeof OrchestratorMcpBoardTaskListInput.Type;

/** One task as a compact list row. */
export const OrchestratorMcpBoardTaskRow = Schema.Struct({
  id: Schema.String,
  title: Schema.String,
  status: TaskBoardTaskStatus,
  priority: TaskBoardTaskPriority,
  projectSlug: Schema.NullOr(Schema.String),
  claimedBy: Schema.NullOr(Schema.String),
  due: Schema.NullOr(Schema.String),
  milestone: Schema.optional(Schema.NullOr(TaskBoardMilestoneVersion)),
  checklist: Schema.NullOr(Schema.Struct({ done: Schema.Number, total: Schema.Number })),
  updatedAt: Schema.String.annotate({ description: "ISO timestamp." }),
  otherChats: Schema.Array(
    Schema.Struct({ threadId: Schema.String, title: Schema.String, model: Schema.String }),
  ).annotate({
    description:
      "Other chats that run or wait on this card now. Do not start parallel work on a card another chat holds.",
  }),
  warning: Schema.optional(Schema.String),
});
export type OrchestratorMcpBoardTaskRow = typeof OrchestratorMcpBoardTaskRow.Type;

export const OrchestratorMcpBoardTaskListResult = Schema.Struct({
  member: Schema.String.annotate({ description: "The current user's name on the board." }),
  total: Schema.Number.annotate({
    description: "How many tasks match; tasks holds at most limit of them.",
  }),
  tasks: Schema.Array(OrchestratorMcpBoardTaskRow),
});
export type OrchestratorMcpBoardTaskListResult = typeof OrchestratorMcpBoardTaskListResult.Type;

export const OrchestratorMcpBoardTaskGetInput = Schema.Struct({ taskId: BoardTaskId });
export type OrchestratorMcpBoardTaskGetInput = typeof OrchestratorMcpBoardTaskGetInput.Type;

export const OrchestratorMcpFocusListInput = Schema.Struct({
  all: Schema.optional(
    Schema.Boolean.annotate({
      description: "True lists every section. Default: this thread's project plus Global.",
    }),
  ),
});
export type OrchestratorMcpFocusListInput = typeof OrchestratorMcpFocusListInput.Type;

export const OrchestratorMcpFocusCheckInput = Schema.Struct({
  id: Schema.String.annotate({ description: "Item id from focus_list." }),
  done: Schema.optional(
    Schema.Boolean.annotate({ description: "False clears the tick. Default true." }),
  ),
});
export type OrchestratorMcpFocusCheckInput = typeof OrchestratorMcpFocusCheckInput.Type;

export const OrchestratorMcpBoardTaskDetail = Schema.Struct({
  ...OrchestratorMcpBoardTaskRow.fields,
  description: Schema.String,
  verify: Schema.NullOr(Schema.String).annotate({
    description: "How to confirm the task is done.",
  }),
  startFiles: Schema.Array(Schema.String),
  blockedBy: Schema.Array(Schema.String),
  labels: Schema.Array(Schema.String),
  checklistItems: Schema.Array(
    Schema.Struct({ item: Schema.Number, text: Schema.String, done: Schema.Boolean }),
  ).annotate({
    description:
      "The card's Done when items. Tick them with board_task_update check, by item number.",
  }),
  history: Schema.Array(
    Schema.Struct({
      at: Schema.String,
      action: Schema.String,
      actor: Schema.String,
      note: Schema.NullOr(Schema.String),
    }),
  ).annotate({ description: "The most recent 15 activity entries, oldest first." }),
});
export type OrchestratorMcpBoardTaskDetail = typeof OrchestratorMcpBoardTaskDetail.Type;

export const OrchestratorMcpBoardTaskUpdateInput = Schema.Struct({
  taskId: BoardTaskId,
  due: Schema.optional(Schema.NullOr(TaskBoardDueDate)).annotate({
    description: "Due calendar date (YYYY-MM-DD), or null to remove it.",
  }),
  milestone: Schema.optional(Schema.NullOr(TaskBoardMilestoneVersion)).annotate({
    description: "Milestone version for this task, or null to remove it.",
  }),
  status: Schema.optional(
    TaskBoardTaskStatus.annotate({
      description:
        "New status. Use in_progress when starting, review when it needs a human check, done when finished and verified.",
    }),
  ),
  note: Schema.optional(
    Schema.String.check(Schema.isMaxLength(4_000)).annotate({
      description:
        "Progress or completion note added to the task's activity log. For review or done, include what you verified and the result.",
    }),
  ),
  priority: Schema.optional(TaskBoardTaskPriority),
  check: Schema.optional(
    Schema.Array(TaskBoardChecklistTick).check(Schema.isMaxLength(50)).annotate({
      description:
        "Done when items to tick (done: true) or clear (done: false), by the item number from board_task_get.",
    }),
  ),
  stoppingPoint: Schema.optional(
    Schema.String.check(Schema.isMaxLength(600)).annotate({
      description: "Where to restart: done, next, blocked. Replaces the old text.",
    }),
  ),
  verified: Schema.optional(
    Schema.Boolean.annotate({
      description: "True only after the card's Verify check passed. Unticking a gate clears it.",
    }),
  ),
  claim: Schema.optional(
    Schema.Boolean.annotate({
      description:
        "True claims the task for the current user, and moves a todo task to in_progress.",
    }),
  ),
  release: Schema.optional(
    Schema.Boolean.annotate({ description: "True clears the task's claim." }),
  ),
  projectSlug: Schema.optional(
    Schema.NullOr(TrimmedNonEmptyString).annotate({
      description: "Move the task to this AIOS project, or null to unlink it from its project.",
    }),
  ),
  projectId: Schema.optional(
    ProjectId.annotate({
      description:
        "Only for a task that exists on a project's shared board but not in the local task folders.",
    }),
  ),
});
export type OrchestratorMcpBoardTaskUpdateInput = typeof OrchestratorMcpBoardTaskUpdateInput.Type;

export const OrchestratorMcpBoardTaskCreateInput = Schema.Struct({
  due: Schema.optional(Schema.NullOr(TaskBoardDueDate)),
  milestone: Schema.optional(Schema.NullOr(TaskBoardMilestoneVersion)),
  title: TrimmedNonEmptyString.check(Schema.isMaxLength(256)).annotate({
    description: "Short imperative title.",
  }),
  description: Schema.optional(
    Schema.String.check(Schema.isMaxLength(20_000)).annotate({
      description: "What needs doing and how to tell it is done.",
    }),
  ),
  priority: Schema.optional(TaskBoardTaskPriority),
  projectSlug: Schema.optional(
    BoardProjectSlug.annotate({
      description: "AIOS project to file the task under. Omit for the calling thread's project.",
    }),
  ),
  parent: Schema.optional(
    TaskBoardParentSlug.annotate({
      description: "Card slug of the parent task. Set it to file a child task of that task.",
    }),
  ),
  request: Schema.optional(
    TaskBoardRequestKind.annotate({
      description: "Set it when the task waits for a human: approval, question, review or manual.",
    }),
  ),
  domain: Schema.optional(
    TrimmedNonEmptyString.check(Schema.isMaxLength(100)).annotate({
      description: "Action domain of the work, as named in INTENT.md. Trust is earned per domain.",
    }),
  ),
});
export type OrchestratorMcpBoardTaskCreateInput = typeof OrchestratorMcpBoardTaskCreateInput.Type;

export class OrchestratorMcpFailure extends Schema.TaggedError<OrchestratorMcpFailure>()(
  "OrchestratorMcpFailure",
  {
    code: Schema.Literals([
      "capability_denied",
      "approval_pending",
      "parent_not_active",
      "provider_unavailable",
      "model_unavailable",
      "runtime_mode_escalation_denied",
      "interaction_mode_escalation_denied",
      "task_not_found",
      "task_not_cancellable",
      "thread_not_found",
      "run_not_found",
      "thread_not_sendable",
      "thread_not_interruptible",
      "invalid_request",
      "orchestration_error",
      "thread_credential_required",
      "target_required",
    ]),
    message: Schema.String,
  },
) {}
