import { cacheActionImpact } from "@t3tools/client-runtime/cache-awareness";
import { useBenchmarkUi } from "../../benchmarkUiStore";
import { useStaleCacheBanner, useStaleCacheTokens } from "./staleCacheBanner";
import { useModelBenchmarkIndex } from "../../hooks/useModelBenchmarkIndex";
import { useStartupSettled } from "../../hooks/useStartupSettled";
import { useStableCallback } from "../../hooks/useStableCallback";
import { useEnvironmentSettings } from "../../hooks/useSettings";
import { pickerModelStats } from "../../lib/pickerModelStats";
import { isInFilesPanel } from "../../lib/previewFocus";
import { estimateSwitchCost, withSwitchCost } from "../../lib/switchCost";
import {
  cacheObservation,
  CacheConfigurationNotice,
  useCacheActionWarning,
  usePendingCacheNote,
} from "./CacheAwareness";
import { ComposerRewriteBar, type RewriteSelection } from "../voice/ComposerRewriteBar";
import { ComposerVoiceButton } from "../voice/ComposerVoiceButton";
import { useComposerScribeCapture } from "../voice/useComposerScribeCapture";
import { useVoiceHost, VoiceSlot } from "../voice/VoiceSlot";
import { formatProviderSkillDisplayName } from "@t3tools/shared/inlineSkills";
import { usePromptPrediction } from "./usePromptPrediction";
import { type ComposerSession } from "./composerSession";
import { useComposerHeldRequestIds } from "./composerTypingGuard";
import { isElementOfAnyWindow, useOwnerWindow } from "../../lib/ownerWindow";
import { DESKTOP_PASTE_AS_TEXT_EVENT } from "../../lib/desktopPasteAsText";

import { isLocalEnvironmentDisabled } from "../../localEnvironment";
import { usePrimaryEnvironmentId } from "../../state/environments";
import { useRightPanelStore } from "~/rightPanelStore";
const AttachmentFilePreview = lazy(() =>
  import("../files/AttachmentFilePreview").then((module) => ({
    default: module.AttachmentFilePreview,
  })),
);
import { Dialog, DialogPopup, DialogTitle } from "../ui/dialog";
import { filterComposerPullRequestMatches } from "@t3tools/shared/composerPullRequestMatches";
import { importPastedComposerText, readPastedComposerContext } from "../composerInlineTokenPaste";
import { elementContextToPreviewAnnotation } from "../../lib/elementContext";
import { RefreshIcon } from "~/components/ui/refresh-icon";
import {
  questionAttachmentDraftId,
  countQuestionAttachments,
  useQuestionAttachmentPreparation,
  changeQuestionAttachmentPreparation,
} from "../../questionAttachments";
import type {
  KeybindingCommand,
  AssistantCitation,
  ChatFileAttachment,
  EnvironmentId,
  ModelSelection,
  ProjectId,
  PullRequestListInput,
  ProviderApprovalDecision,
  ThreadContextRecord,
  ProviderInteractionMode,
  ResolvedKeybindingsConfig,
  RuntimeMode,
  RuntimeRequestId,
  ScopedThreadRef,
  ServerProviderSkill,
  ThreadId,
} from "@t3tools/contracts";
import {
  AuthOrchestrationOperateScope,
  ProviderInstanceId,
  PROVIDER_SEND_TURN_MAX_ATTACHMENTS,
  PROVIDER_SEND_TURN_MAX_IMAGE_BYTES,
  PROVIDER_SEND_TURN_MAX_INPUT_CHARS,
  PROVIDER_WORKSPACE_SNAPSHOT_TTL_MS,
} from "@t3tools/contracts";
import type { EnvironmentConnectionPresentation } from "@t3tools/client-runtime/connection";
import {
  isPasteAsTextShortcut,
  nextPastedTextFileName,
  pastedTextDisposition,
  wouldTextPasteExceedLimit,
} from "@t3tools/client-runtime/text-paste";
import { serializeComposerFileLink } from "@t3tools/shared/composerTrigger";
import { subscribeThreadAction, type ThreadAction } from "./threadActionBus";
import { useSplitPane } from "../split/splitPaneContext";
import { folderDropTarget, resolveDroppedFolderPath } from "./folderDrop";
import {
  createModelSelection,
  isClaudeUltrathinkPrompt,
  normalizeModelSlug,
} from "@t3tools/shared/model";
import { USAGE_LIMITS_COMMAND } from "@t3tools/shared/usageLimits";
import {
  Suspense,
  lazy,
  memo,
  type ReactNode,
  useCallback,
  useDeferredValue,
  useEffect,
  useEffectEvent,
  useId,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { createPortal, flushSync } from "react-dom";
import {
  clampCollapsedComposerCursor,
  type ComposerTrigger,
  type ComposerSubmissionIntent,
  collapseExpandedComposerCursor,
  composerSubmissionIntentForKey,
  composerStateAtPromptEnd,
  detectComposerTrigger,
  expandCollapsedComposerCursor,
  formatAssistantCitationForComposer,
  replaceTextRange,
} from "../../composer-logic";
import { DISCONNECTED_COMPOSER_PLACEHOLDER } from "../../composerPlaceholder";
import { listContinuationForEnter, listIndentForTab } from "../../composer-list-continuation";
import { deriveComposerSendState, readFileAsDataUrl } from "../ChatView.logic";
import {
  dataTransferHasComposerMention,
  makeComposerMentionDragHandlers,
} from "./composerMentionDrag";
import {
  composerFloatingLayerProps,
  isInsideCollapsedComposerControls,
  isInsideRestingComposerControlScope,
} from "./composerEventScope";
import {
  type ComposerFileAttachment,
  type ComposerImageAttachment,
  type DraftId,
  type PersistedComposerFileAttachment,
  type PersistedComposerImageAttachment,
  composerFileDedupKey,
  composerFileMatchesReattachMarker,
  composerFileNeedsReattach,
  composerDraftHasUserContent,
  composerTargetKey,
  hydrateImagesFromPersisted,
  useComposerDraftStore,
  useComposerThreadDraft,
} from "../../composerDraftStore";
import {
  MAX_STASH_ENTRIES,
  partitionStashAttachments,
  usePromptStashStore,
  type PromptStashEntry,
} from "../../promptStashStore";
import { ComposerPlusMenu } from "./ComposerPlusMenu";
import { ComposerReplyStyleControl } from "./ComposerReplyStyleControl";
import { useAutoPickSkills } from "./useAutoPickSkills";
import { useComposerSubagents } from "../subagents/useComposerSubagents";
import { searchSubagentOptions } from "../subagents/subagentThread.logic";
import {
  countMentionedSkills,
  hoistCommandToPromptStart,
  prefixPromptWithSkill,
  SKILL_CONTEXT_WARNING_THRESHOLD,
} from "./composerSkillPrefix";
import { ComposerStashBadge } from "./ComposerStashBadge";
import { ComposerTrayTakeover } from "./ComposerTrayTakeover";
import { ComposerPromptLibrary } from "./ComposerPromptLibrary";
import { ComposerSavedItems } from "./ComposerSavedItems";
import { insertPromptText } from "./promptLibrary";
import { ComposerStashMenu } from "./ComposerStashMenu";

import { useComposerTriggerState } from "./useComposerTriggerState";
import { useComposerFocusState } from "./useComposerFocusState";
import { useComposerMultilinePrompt } from "./useComposerMultilinePrompt";
import { ComposerTasksBadge, type ComposerTasksProgress } from "./ComposerTasksBadge";
import { ComposerActivityRow } from "./ComposerActivityStatus";
import {
  reconcileAttachmentContextReferences,
  type RetainedAttachmentContextPayloads,
} from "./composerContextUndo";
import type { ThreadSyncPhase } from "../../threadSync";
import { ComposerBanner } from "./ComposerBanner";
import { ComposerSurface } from "./ComposerSurface";
import {
  ComposerBannerStack,
  type ComposerBannerStackContent,
  type ComposerBannerStackItem,
} from "./ComposerBannerStack";
import { compressImageForStash, prepareImageForAttachment } from "../../lib/imageCompression";
import {
  fileAttachmentTooLargeMessage,
  formatAttachmentSize,
} from "@t3tools/client-runtime/state/attachments";
import {
  attachmentsToReleaseOnUploadCapabilityLoss,
  composerOtherFilesForPresentation,
  classifyComposerAttachmentFile,
  fileAttachmentCapabilityBlockReason,
  fileAttachmentStagingLimit,
  isPreviewableComposerVideo,
  normalizeComposerImageFileMimeType,
  readClipboardFiles,
  shouldHandleComposerAttachmentPaste,
} from "./composerAttachmentFiles";
import {
  readAttachmentUpload,
  releaseAttachmentUpload,
  releaseDraftAttachment,
  releasePersistedAttachmentUpload,
  retryAttachmentUpload,
  startAttachmentUpload,
  useAttachmentUploadStore,
  verifyStashedAttachmentUpload,
} from "../../lib/attachmentUploadQueue";
import {
  attachmentUploadBlockReason,
  formatAttachmentUploadProgress,
} from "../../lib/attachmentUploadState";
import { isCommandPaletteOpen } from "../../commandPaletteBus";
import { getTerminalFocusOwner } from "../../lib/terminalFocus";
import type { AssistantCitationSourceAnchor } from "~/lib/assistantTextSelection";
import { resolveShortcutCommand, shortcutLabelForCommand } from "../../keybindings";
import {
  type TerminalContextDraft,
  type TerminalContextSelection,
} from "../../lib/terminalContext";
import { useComposerPathSearch } from "../../lib/composerPathSearchState";
import { replaceComposerContextReferences } from "@t3tools/shared/composerContextReferences";
import {
  getRestingComposerImagePreviewCounts,
  shouldCompactLongComposerDraft,
  shouldUseCompactComposerPrimaryActions,
  shouldUseCompactComposerFooter,
  shouldUseRestingComposerLayout,
} from "../composerFooterLayout";

import {
  type ComposerCitationCommentRequest,
  type ComposerPromptEditorHandle,
  ComposerPromptEditor,
} from "../ComposerPromptEditor";
import {
  ComposerContextActionsContext,
  composerContextRecordsFromDraft,
  uploadedContextRecordFromDraft,
} from "../composerContextPresentation";
import { useOpenPrLink } from "~/lib/openPullRequestLink";
import {
  collectInlineContextIds,
  type ComposerContextReference,
  ensureInlineContextReferences,
  formatInlineContextReference,
  insertInlineContextReference,
  inlineContextReferenceReplacement,
  toKindScopedComposerContextId,
} from "~/lib/composerContextReferences";
import {
  asKnownContextRecord,
  composerContextImportLookupIds,
  isSameComposerContextPayload,
  uploadedAttachmentContextRecord,
  fileContextReference,
  imageContextReference,
  previewAnnotationContextId,
  previewAnnotationContextRecord,
  previewAnnotationFromRecord,
  reviewCommentContextId,
  reviewCommentContextReference,
  reviewCommentContextRecord,
  reviewCommentFromRecord,
  terminalContextDraftFromRecord,
  terminalContextReference,
  terminalContextRecord,
  threadContextRecord,
  threadContextReference,
} from "~/lib/composerContextRecords";
import { matchComposerThreadItems } from "@t3tools/client-runtime/composerThreadItems";
import { THREAD_CONTEXT_DROP_EVENT, threadContextDropTargetProps } from "./threadContextDrag";
import { readThreadShell, useThreadShells } from "~/state/entities";
import { requestConfirmDialog } from "~/confirmDialog";
import { encodeComposerContextFragment } from "@t3tools/shared/composerContextClipboard";
import type { ComposerContextClipboardFragment, ComposerContextRecord } from "@t3tools/contracts";
import { resolveAssetUrl } from "~/assets/assetUrls";
import { assetEnvironment } from "~/state/assets";
import { readPreparedConnection } from "~/state/session";
import { useAtomQueryRunner } from "~/state/use-atom-query-runner";
import {
  pullRequestEnvironment,
  usePullRequestList,
  type EnvironmentQueryTarget,
} from "~/state/pullRequests";
import { useEnvironmentQuery } from "~/state/query";
import { useDebouncedValue } from "~/state/queries";
import { ProviderModelPicker } from "./ProviderModelPicker";
import { resolveModelPickerSelectedModel } from "./ModelPickerContent";
import {
  type ComposerCommandItem,
  ComposerCommandMenu,
  composerSuggestionOptionId,
} from "./ComposerCommandMenu";
import { applySkillFolderView } from "./composerSkillFolders.logic";
import { groupSkillItems } from "./composerSkillGroups.logic";
import { useSkillMenuPrefs } from "./useSkillMenuPrefs";
import { ComposerPendingApprovalActions } from "./ComposerPendingApprovalActions";
import { CompactComposerControlsMenu } from "./CompactComposerControlsMenu";
import { ComposerImageThumbnail } from "./ComposerImageThumbnail";
import { ComposerPrimaryActions } from "./ComposerPrimaryActions";
import { ComposerPendingApprovalPanel } from "./ComposerPendingApprovalPanel";
import { ComposerPendingUserInputPanel } from "./ComposerPendingUserInputPanel";
import { ComposerPlanFollowUpBanner } from "./ComposerPlanFollowUpBanner";
import { ComposerControl, ComposerControlSeparator } from "./ComposerControl";
import { resolveComposerMenuActiveItemId } from "./composerMenuHighlight";
import { buildPullRequestReferenceContext } from "../pullRequest/pullRequestDetail.logic";
import {
  matchesPullRequestQuery,
  rankPullRequestMatches,
} from "../pullRequest/pullRequestList.logic";
import {
  searchSlashCommandItems,
  slashCommandItemsForPromptPosition,
} from "./composerSlashCommandSearch";
import { resolveModelTraits } from "../../modelTraits";
import { DownshiftNotice } from "./DownshiftNotice";
import { ComposerReasoningColumn } from "./ComposerReasoningColumn";

import type { ComposerContextSlice } from "./composerContextSlice";
import type { ComposerAttachmentSlice } from "./composerAttachments";
import type { ComposerLayoutSlice } from "./composerLayout";

import { PhoneChatSettings } from "./PhoneChatSettings";
import { PhoneAccountRow, PhoneEffortGrid, PhonePermissionRows } from "./PhoneChatSettingsRows";
import { computePromptDraftStats, formatPromptDraftStats } from "./promptDraftStats";
import {
  providerSupportsManualCompaction,
  resolveContextWindowModelDisplayName,
} from "./ContextWindowMeter.logic";
import { buildAttachmentVideoPreview, buildExpandedImagePreview } from "./ExpandedImagePreview";
import {
  SNAP_SHOT_ATTACHMENT_FRAME_CLASS,
  SnapShotAttachmentDetails,
} from "./SnapShotAttachmentDetails";
import {
  getPendingSnapShotAnimations,
  pendingSnapShotAnimationIdsForTarget,
  shouldAnimateSnapShotArrival,
  subscribeToPendingSnapShotAnimations,
} from "../../lib/snapShotAnimation";
import { resizeSnapShotSource } from "../../lib/snapShotSource";
import { basenameOfPath } from "../../pierre-icons.helpers";
import { cn, isMacPlatform, randomUUID } from "~/lib/utils";
import {
  getBlockedSendNotice,
  getComposerPromptLengthValidationMessage,
  getComposerSubmissionValidationMessage,
  submitComposerDraft,
} from "./composerSubmission";
import { ComposerPromptLengthValidation } from "./ComposerPromptLengthValidation";
import { PierreEntryIcon } from "./PierreEntryIcon";
import { pendingDraftWork } from "./pendingDraftWork";
import { isTimelineScrollTarget } from "./timelineScrollTarget";
import {
  createComposerScrollGestureState,
  recordComposerScrollGestureEvent,
  shouldCollapseComposerForScrollKey,
  resetComposerScrollGesture,
  suppressActiveComposerScrollGesture,
} from "./composerScrollGesture";

import { observeResize } from "~/lib/observeResize";

const COMPOSER_PULL_REQUEST_LIST_LIMIT = 99;
const COMPOSER_PULL_REQUEST_RESULT_LIMIT = 12;
const EMPTY_PULL_REQUEST_LIST_TARGETS: ReadonlyArray<EnvironmentQueryTarget<PullRequestListInput>> =
  [];

import { Button } from "../ui/button";
import { Maximize2Icon, Minimize2Icon } from "lucide-react";

import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import { ComposerOptionsButton } from "./ComposerOptionsButton";
import { ComposerSnipButton, useDesktopSnips } from "./ComposerSnipButton";
import { TraitsMenu } from "./TraitsPicker";
import { toastManager } from "../ui/toast";
import { AtSignIcon, CircleAlertIcon, PlayIcon, ShieldIcon, XIcon } from "lucide-react";
import { proposedPlanTitle } from "@t3tools/shared/proposedPlanText";
import { type AppModelOption, getAppModelOptionsForInstance } from "../../modelSelection";
import type { UnifiedSettings } from "@t3tools/contracts/settings";
import {
  isVideoAttachment,
  type ChatMessage,
  type SessionPhase,
  type Thread,
  type ThreadShell,
  videoMimeType,
} from "../../types";
import {
  buildComposerPromptHistoryEntries,
  stepComposerPromptHistory,
  type ComposerPromptHistoryPosition,
} from "./composerPromptHistory";
import type { PendingUserInputDraftAnswer } from "../../pendingUserInput";
import type {
  LatestProposedPlanState,
  PendingApproval,
  PendingUserInput,
} from "../../session-logic";
import {
  resolveComposerDispatchMode,
  type ComposerDispatchMode,
} from "@t3tools/client-runtime/state/composer-dispatch";

import {
  getProviderSlashCommandsForSlashMenu,
  getProviderSkillsForSlashMenu,
  hasCompleteProviderWorkspaceSnapshot,
  hasCurrentProviderWorkspaceSnapshot,
  resolveProviderSkillsForCwd,
  resolveProviderSlashCommandsForCwd,
  withoutSkillsOff,
} from "@t3tools/client-runtime/providerSkills";
import { resolveSkillFolders } from "@t3tools/client-runtime/skillFolders";
import { buildSkillMenuSections } from "@t3tools/client-runtime/skillMenu";
import { searchProviderSkills } from "../../providerSkillSearch";
import { useDelayedStatus } from "../../hooks/useDelayedStatus";
import { useMediaQuery } from "../../hooks/useMediaQuery";
import { usePanelAnimationSettings } from "../../panelAnimations";
import { useAtomCommand } from "../../state/use-atom-command";
import { readEnvironmentScope } from "../../state/session";
import { serverEnvironment } from "../../state/server";
import type { ReviewCommentContext } from "../../reviewCommentContext";
import {
  ComposerFooterModeControls,
  ComposerContextActions,
  ComposerFooterPrimaryActions,
  runtimeModeOptions,
} from "./LeoComposerFooterControls";
import { useRestingComposerControlsLayout } from "./useLeoRestingComposerControlsLayout";
import {
  COMPOSER_SCROLL_COLLAPSE_THRESHOLD_PX,
  COMPOSER_SCROLL_GESTURE_RESET_MS,
  useComposerRestingTransition,
} from "./useLeoComposerRestingTransition";
import { ComposerCommandMenuLayer } from "./LeoComposerCommandMenuLayer";
import { ComposerVideoThumbnail, SnapShotAttachmentFrame } from "./ComposerMediaThumbnails";

const WORKSPACE_SNAPSHOT_RETRY_COOLDOWN_MS = 10_000;

const extendReplacementRangeForTrailingSpace = (
  text: string,
  rangeEnd: number,
  replacement: string,
): number => {
  if (!replacement.endsWith(" ")) {
    return rangeEnd;
  }
  return text[rangeEnd] === " " ? rangeEnd + 1 : rangeEnd;
};

// --------------------------------------------------------------------------
// Handle exposed to ChatView
// --------------------------------------------------------------------------

export interface ChatComposerHandle {
  focusAtEnd: () => void;
  focusAt: (cursor: number) => void;
  /** Expand the desktop composer at the timeline end without taking focus. */
  restoreAfterTimelineReachedEnd: () => void;
  collapseForTimelineScrollKey: (key: string) => void;
  addDroppedFiles: (files: File[]) => void;
  addDroppedFolders: (folders: File[]) => void;
  hasPendingAttachments: () => boolean;
  insertTextAtEnd: (
    text: string,
    options?: { ensureLeadingBoundary?: boolean; clipboardData?: DataTransfer },
  ) => boolean;
  /** Insert at the caret and focus right after the new text. Never sends. */
  insertTextAtCursor: (text: string, options?: { ensureLeadingBoundary?: boolean }) => boolean;
  /** Apply large-paste folding for text redirected from a blurred composer. */
  pasteTextAtEnd: (text: string, options?: { bypassAutoAttachment?: boolean }) => boolean;
  citeAssistantText: (
    citation: AssistantCitation,
    sourceAnchor: AssistantCitationSourceAnchor,
  ) => boolean;
  openModelPicker: () => void;
  toggleModelPicker: () => void;
  openControl: (command: KeybindingCommand) => void;
  isModelPickerOpen: () => boolean;
  /** True when a collapsed caret sits before everything in the draft, including when it is empty. */
  isCaretAtStart: () => boolean;
  compactContext: () => void;
  readSnapshot: () => {
    value: string;
    cursor: number;
    expandedCursor: number;
    contextIds: string[];
  };
  /** Reset composer cursor/trigger/highlight after external prompt mutations (e.g. onSend). */
  resetCursorState: (options?: {
    cursor?: number;
    prompt?: string;
    detectTrigger?: boolean;
  }) => void;
  /** Insert a terminal context from the terminal drawer. */
  addTerminalContext: (selection: TerminalContextSelection) => void;
  /** Validate the fully composed text immediately before a provider turn starts. */
  validateProviderInput: (providerInput: string) => boolean;
}

// --------------------------------------------------------------------------
// Props
// --------------------------------------------------------------------------

export interface ChatComposerProps {
  /** The project choice of a new chat, in the bar of the box. */
  projectPicker?: ReactNode;
  /** What the empty box says when nothing else needs saying. */
  idlePlaceholder?: string | undefined;
  composerDraftTarget: ScopedThreadRef | DraftId;
  environmentId: EnvironmentId;
  canOperateThread: boolean;
  session: ComposerSession;
  attachments: ComposerAttachmentSlice;
  routeKind: "server" | "draft";
  routeThreadRef: ScopedThreadRef;
  draftId: DraftId | null;
  supportsMultipleModels: boolean;

  // Thread context
  activeThreadId: ThreadId | null;
  activeThread: Thread | undefined;
  /** The routed server thread's shell, present before its detail loads. */
  activeThreadShell: ThreadShell | null;
  /** Timeline messages including optimistic sends, for ArrowUp prompt recall. */
  promptHistoryMessages: ReadonlyArray<ChatMessage>;
  forceExpandedOnMobile: boolean;
  projectSelectionRequired: boolean;

  // Session phase
  phase: SessionPhase;
  /** Stop is offered: a run is preparing, starting, or running. */
  canInterrupt: boolean;
  isConnecting: boolean;
  isSendBusy: boolean;
  canResume: boolean;
  isRevertingCheckpoint?: boolean;
  sendDisabledReason: string | null;
  isPreparingWorktree: boolean;
  bannerItems: ReadonlyArray<ComposerBannerStackItem | ComposerBannerStackContent>;
  /** Tokens a stale session would re-read; null when the thread is not offered compaction. */
  resumeCompactionTokens: number | null;
  /** The Compact chip is off, so the next send keeps full history. */
  keepFullHistory: boolean;
  /** Flips the Compact chip for the active thread. */
  onToggleKeepFullHistory: () => void;
  /** Picking /usage-limits from the menu is the action itself; the draft keeps nothing of it. */
  onUsageLimitsCommand?: (() => void) | undefined;
  environmentUnavailable: {
    readonly label: string;
    readonly connection: EnvironmentConnectionPresentation;
  } | null;

  // Pending approvals / inputs
  activePendingApproval: PendingApproval | null;
  pendingApprovals: PendingApproval[];
  pendingUserInputs: PendingUserInput[];
  activePendingProgress: {
    questionIndex: number;
    isLastQuestion: boolean;
    canAdvance: boolean;
    customAnswer: string;
    activeQuestion: {
      id: string;
      initialAnswer?: string | undefined;
      multiSelect?: boolean | undefined;
      allowCustomAnswer?: boolean | undefined;
    } | null;
  } | null;
  activePendingResolvedAnswers: Record<string, unknown> | null;
  activePendingIsResponding: boolean;
  activePendingDraftAnswers: Record<string, PendingUserInputDraftAnswer>;
  activePendingQuestionIndex: number;
  activePendingAdditionalContext: string;
  activePendingSubmitError?: string | null;
  onClearActivePendingSubmitError?: () => void;
  respondingRequestIds: RuntimeRequestId[];

  // Plan
  showPlanFollowUpPrompt: boolean;
  activeProposedPlan: LatestProposedPlanState | null;
  activeTasksProgress: ComposerTasksProgress | null;
  threadSyncPhase: ThreadSyncPhase | null;

  // Context window
  context: ComposerContextSlice;

  // Misc
  layout: ComposerLayoutSlice;
  resolvedTheme: "light" | "dark";
  settings: UnifiedSettings;
  keybindings: ResolvedKeybindingsConfig;
  terminalOpen: boolean;
  gitCwd: string | null;
  pullRequestProjectId: ProjectId | null;
  savedItemsProjectId: ProjectId | null;
  pullRequestRepository: string | null;

  composerRef: React.RefObject<ChatComposerHandle | null>;

  // Queued runs strip rendered above the composer (v2 queue/steer).
  queuedRunsControl?: ReactNode;
  /** The chat's task card tab. It is always the tab directly on the message box. */
  taskBar?: ReactNode;
  /** Folder and branch rows for the phone settings sheet. */
  phoneWorkspaceRows: ReactNode;

  // Callbacks
  onSend: (
    e?: { preventDefault: () => void },
    dispatchMode?: ComposerDispatchMode,
    submissionIntent?: ComposerSubmissionIntent,
  ) => void;
  onResume: () => void;
  onInterrupt: () => void;
  onImplementPlanInNewThread: () => void;
  onRespondToApproval: (
    requestId: RuntimeRequestId,
    decision: ProviderApprovalDecision,
  ) => Promise<unknown>;
  onSelectActivePendingUserInputOption: (questionId: string, optionValue: string) => void;
  onAdvanceActivePendingUserInput: () => void;
  onDismissActivePendingUserInput: (requestId: RuntimeRequestId) => void;
  onPreviousActivePendingUserInputQuestion: () => void;
  onChangeActivePendingUserInputCustomAnswer: (questionId: string, value: string) => void;
  onChangeActivePendingUserInputAdditionalContext: (value: string) => void;
  onSelectActivePendingUserInputQuestionIndex: (index: number) => void;
  onSkipActivePendingUserInputQuestion: (questionId: string, optionValue: string | null) => void;
  onSubmitActivePendingUserInput: (answersOverride?: Record<string, string | string[]>) => void;

  onProviderModelSelect: (
    instanceId: ProviderInstanceId,
    model: string,
    options?: { focusComposer?: boolean },
  ) => void;
  onOpenProviderSetup: (instanceId?: ProviderInstanceId) => void;
  getModelDisabledReason: (instanceId: ProviderInstanceId, model: string) => string | null;
  toggleInteractionMode: () => void;
  handleRuntimeModeChange: (mode: RuntimeMode) => void;
  handleInteractionModeChange: (mode: ProviderInteractionMode) => void;

  focusComposer: () => void;
  scheduleComposerFocus: () => void;
  setThreadError: (threadId: ThreadId | null, error: string | null) => void;
}

// --------------------------------------------------------------------------
// Component
// --------------------------------------------------------------------------

export const ChatComposer = memo(function ChatComposer(props: ChatComposerProps) {
  const {
    composerDraftTarget,
    environmentId,
    canOperateThread,
    session,
    routeKind,
    routeThreadRef,
    draftId,
    supportsMultipleModels,
    activeThreadId,
    activeThread,
    activeThreadShell,
    promptHistoryMessages,
    forceExpandedOnMobile,
    projectSelectionRequired,
    phase,
    canInterrupt,
    isConnecting,
    isSendBusy,
    canResume,
    isRevertingCheckpoint = false,
    sendDisabledReason: externalSendDisabledReason,
    isPreparingWorktree,
    environmentUnavailable,
    activePendingApproval: incomingPendingApproval,
    pendingApprovals,
    pendingUserInputs: incomingPendingUserInputs,
    activePendingProgress: incomingPendingProgress,
    activePendingResolvedAnswers,
    activePendingIsResponding: incomingPendingIsResponding,
    activePendingDraftAnswers,
    activePendingQuestionIndex,
    activePendingAdditionalContext,
    activePendingSubmitError,
    onClearActivePendingSubmitError,
    respondingRequestIds,
    showPlanFollowUpPrompt,
    activeProposedPlan,
    context,
    attachments,
    layout,
    resolvedTheme,
    settings,
    keybindings,
    terminalOpen,
    gitCwd,
    pullRequestProjectId,
    savedItemsProjectId,
    pullRequestRepository,
    composerRef,
    onSend,
    onResume,
    onInterrupt,
    onImplementPlanInNewThread,
    onRespondToApproval,
    onSelectActivePendingUserInputOption,
    onAdvanceActivePendingUserInput,
    onDismissActivePendingUserInput,
    onPreviousActivePendingUserInputQuestion,
    onChangeActivePendingUserInputCustomAnswer,
    onChangeActivePendingUserInputAdditionalContext,
    onSelectActivePendingUserInputQuestionIndex,
    onSkipActivePendingUserInputQuestion,
    onSubmitActivePendingUserInput,
    onProviderModelSelect: applyProviderModelSelect,
    onOpenProviderSetup,
    getModelDisabledReason,
    toggleInteractionMode,
    handleRuntimeModeChange,
    handleInteractionModeChange,
    focusComposer,
    scheduleComposerFocus,
    setThreadError,
  } = props;
  const {
    uploadsCapabilityKnown: attachmentUploadsCapabilityKnown,
    supportsUploads: supportsAttachmentUploads,
    supportsQuestionAttachments,
    maxFileBytes: maxFileAttachmentBytes,
    editingQueued: editingQueuedAttachments,
    onRemoveEditingQueued: onRemoveEditingQueuedAttachment,
    onExpandImage,
    onFileOpen,
  } = attachments;
  const {
    restingControlsHost,
    restingControlsHaveLeadingContext,
    settingsControlsHost,
    optionsRow,
    onRestingControlsVisibilityChange,
    getTimelineScrollableNode,
    isTimelineAtLogicalEnd,
    timelineOverflows,
    onComposerOverlayHeightChange,
    onRestingChange,
    onPageScrollKeyDown,
    onPageScrollKeyUp,
    onPageScrollRelease,
  } = layout;
  const {
    contextWindow: activeContextWindow,
    compactUnavailable: compactDisabled,
    compactDisabledReason,
    onCompact: onCompactContext,
    lightCopyUnavailable,
    onLightCopy,
    handoffUnavailable,
    onHandoff,
    onHandoffInPlace,
  } = context;
  const primaryEnvironmentId = usePrimaryEnvironmentId();
  const composerDraftTargetKey = composerTargetKey(composerDraftTarget);
  const {
    providerInstanceEntries,
    selectedProviderEntry,
    selectedInstanceId,
    selectedProvider,
    selectedModel,
    selectedProviderModels,
    modelOptions: composerModelOptions,
    interactionMode,
    interactionModeEnabled: planModeUiEnabled,
    runtimeMode,
    compatibleRuntimeMode,
    compatibleRuntimeModes,
    lockedProvider,
    lockedContinuationGroupKey,
    noProviderAvailable,
    providerCatalogPending,
    showProviderUnavailable,
    providerSetupInstanceId,
    providerSendBlockReason,
    activeThreadModelSelection,
    reportedModelSelection,
    multipleModelSelections,
    setMultipleModelSelections,
    typingGuard,
  } = session;
  const heldRequestIds = useComposerHeldRequestIds(typingGuard, composerDraftTargetKey, [
    ...pendingApprovals.map((request) => request.requestId),
    ...incomingPendingUserInputs.map((request) => request.requestId),
  ]);
  const {
    onDraftChange: onTypingGuardDraftChange,
    onFocus: onTypingGuardFocus,
    onBlur: onTypingGuardBlur,
    onSend: onTypingGuardSend,
  } = typingGuard;
  // Hold composer takeover while the user finishes their thread draft.
  const activePendingApproval =
    incomingPendingApproval && !heldRequestIds.has(incomingPendingApproval.requestId)
      ? incomingPendingApproval
      : null;
  const holdingUserInput = incomingPendingUserInputs[0]
    ? heldRequestIds.has(incomingPendingUserInputs[0].requestId)
    : false;
  const pendingUserInputs = holdingUserInput ? [] : incomingPendingUserInputs;
  const activePendingProgress = holdingUserInput ? null : incomingPendingProgress;
  const activePendingIsResponding = !holdingUserInput && incomingPendingIsResponding;
  // Question answers live inline inside ComposerPendingUserInputPanel; the main composer stays normal.
  const isLiteralPendingAnswer = false;
  // Opening a running thread resyncs for a few frames. Show the sync row, and
  // hide the tasks row for it, only when the sync lasts. Logic that depends on
  // the real phase keeps reading `props.threadSyncPhase`.
  const shownSyncPhase = useDelayedStatus(composerDraftTargetKey, props.threadSyncPhase);
  const activeTasksProgress = shownSyncPhase === null ? props.activeTasksProgress : null;
  const isEditingQueuedMessage = editingQueuedAttachments !== null;
  // ------------------------------------------------------------------
  // Store subscriptions (prompt / images / terminal contexts)
  // ------------------------------------------------------------------
  const composerDraft = useComposerThreadDraft(composerDraftTarget);
  // Live target key, for async flows that must notice a thread switch that
  // happened while they awaited.
  const composerDraftTargetKeyRef = useRef("");
  composerDraftTargetKeyRef.current = composerDraftTargetKey;
  const questionAttachmentTarget: DraftId | null = null;
  const attachmentDraftTarget = questionAttachmentTarget ?? composerDraftTarget;
  const attachmentDraft = useComposerThreadDraft(attachmentDraftTarget);
  const attachmentTargetKey = composerTargetKey(attachmentDraftTarget);
  // An import that finishes after a draft change must compare against the draft open *now*, not
  // the one captured in the closure that started it.
  const attachmentTargetKeyRef = useRef(attachmentTargetKey);
  attachmentTargetKeyRef.current = attachmentTargetKey;
  const prompt = composerDraft.prompt;
  const composerImages = attachmentDraft.images;
  const composerFiles = attachmentDraft.files;
  // A question answer has no chips: its files live in the question draft and show in the
  // strip. Only the thread prompt's references decide which files leave the strip.
  const inlineFileIdSet = useMemo(() => {
    if (questionAttachmentTarget) return new Set<string>();
    const contextIds = new Set(collectInlineContextIds(prompt));
    return new Set(
      composerFiles
        .filter((file) => contextIds.has(toKindScopedComposerContextId("file", file.id)))
        .map((file) => file.id),
    );
  }, [composerFiles, prompt, questionAttachmentTarget]);
  const composerVideos = composerFiles.filter((file) =>
    isPreviewableComposerVideo(file, environmentId),
  );
  const composerOtherFiles = composerOtherFilesForPresentation(
    composerFiles,
    environmentId,
    inlineFileIdSet,
  );
  const composerTerminalContexts = composerDraft.terminalContexts;
  const composerPreviewAnnotations = composerDraft.previewAnnotations;
  const composerReviewComments = composerDraft.reviewComments;
  const composerThreadContexts = composerDraft.threadContexts;
  const promptRef = useRef(prompt);
  const composerImagesRef = useRef<ComposerImageAttachment[]>(composerImages);
  const composerFilesRef = useRef<ComposerFileAttachment[]>(composerFiles);
  const composerTerminalContextsRef = useRef<TerminalContextDraft[]>(composerTerminalContexts);
  const pendingSnapShotAnimations = useSyncExternalStore(
    subscribeToPendingSnapShotAnimations,
    getPendingSnapShotAnimations,
    getPendingSnapShotAnimations,
  );
  const pendingSnapShotIds = useMemo(
    () => pendingSnapShotAnimationIdsForTarget(pendingSnapShotAnimations, composerDraftTarget),
    [composerDraftTarget, pendingSnapShotAnimations],
  );
  const pendingSnapShotIdSet = useMemo(() => new Set(pendingSnapShotIds), [pendingSnapShotIds]);
  const uncommittedSnapShotIds = pendingSnapShotIds.filter(
    (id) => !composerImages.some((image) => image.id === id),
  );
  const standaloneComposerImages = useMemo(() => {
    const previewAnnotationIds = new Set(
      composerPreviewAnnotations.map((annotation) => annotation.id),
    );
    return composerImages.filter((image) => !previewAnnotationIds.has(image.id));
  }, [composerImages, composerPreviewAnnotations]);
  const nonPersistedComposerImageIds = attachmentDraft.nonPersistedImageIds;
  const uploadsByImageId = useAttachmentUploadStore((state) => state.uploadsByImageId);
  const openPrLink = useOpenPrLink(routeThreadRef);
  const [previewFileId, setPreviewFileId] = useState<string | null>(null);
  const previewFile = composerFiles.find((file) => file.id === previewFileId);
  const composerContextActions = useMemo(
    () => ({
      environmentId,
      cwd: gitCwd ?? undefined,
      expandImage: (imageId: string) => {
        const preview = buildExpandedImagePreview(composerImages, imageId);
        if (preview) onExpandImage(preview);
      },
      openFile: setPreviewFileId,
      openMention: (path: string) => useRightPanelStore.getState().openFile(routeThreadRef, path),
      expandVideo: (fileId: string) => {
        const file = composerFiles.find((candidate) => candidate.id === fileId);
        if (!file || !isVideoAttachment(file)) return;
        const localPreview = buildExpandedImagePreview([file], file.id);
        if (localPreview) {
          onExpandImage(localPreview);
          return;
        }
        if (file.uploadedAttachmentId === undefined || file.uploadEnvironmentId !== environmentId) {
          return;
        }
        const persistedPreview = buildAttachmentVideoPreview(environmentId, {
          type: "file",
          id: file.uploadedAttachmentId,
          name: file.name,
          mimeType: file.mimeType,
          sizeBytes: file.sizeBytes,
        });
        if (persistedPreview) onExpandImage(persistedPreview);
      },
      openPullRequest: (event: React.MouseEvent<HTMLElement>, url: string) => {
        openPrLink(event, url);
      },
    }),
    [
      composerFiles,
      composerImages,
      gitCwd,
      environmentId,
      onExpandImage,
      openPrLink,
      routeThreadRef,
    ],
  );
  const composerContextRecords = useMemo(
    () =>
      composerContextRecordsFromDraft({
        terminalContexts: composerTerminalContexts,
        reviewComments: composerReviewComments,
        previewAnnotations: composerPreviewAnnotations,
        threadContexts: composerThreadContexts,
        images: composerImages,
        files: composerFiles,
        uploadsByImageId,
      }),
    [
      composerFiles,
      composerImages,
      composerPreviewAnnotations,
      composerReviewComments,
      composerTerminalContexts,
      composerThreadContexts,
      uploadsByImageId,
    ],
  );
  const needsReattachFileCount = composerFiles.filter(composerFileNeedsReattach).length;
  const fileStagingLimit = fileAttachmentStagingLimit({
    attachmentUploadsCapabilityKnown,
    supportsAttachmentUploads,
    maxFileAttachmentBytes,
  });
  const fileCapabilityBlockReason = fileAttachmentCapabilityBlockReason({
    files: composerFiles,
    attachmentUploadsCapabilityKnown,
    supportsAttachmentUploads,
    maxFileAttachmentBytes,
  });
  const attachmentBlockReason =
    (questionAttachmentTarget &&
    !supportsQuestionAttachments &&
    (composerImages.length > 0 || composerFiles.length > 0)
      ? "Update the computer to send files with answers to questions."
      : null) ??
    fileCapabilityBlockReason ??
    (supportsAttachmentUploads
      ? needsReattachFileCount > 0
        ? needsReattachFileCount === 1
          ? "Attach the file again, or remove it."
          : "Attach the files again, or remove them."
        : attachmentUploadBlockReason({
            imageIds: [...composerImages, ...composerFiles].map((attachment) => attachment.id),
            uploadsByImageId,
            environmentId,
          })
      : null);
  const setComposerDraftPrompt = useComposerDraftStore((store) => store.setPrompt);
  const addComposerDraftImages = useComposerDraftStore((store) => store.addImages);
  const removeComposerDraftImage = useComposerDraftStore((store) => store.removeImage);
  const addComposerDraftFiles = useComposerDraftStore((store) => store.addFiles);
  const removeComposerDraftFile = useComposerDraftStore((store) => store.removeFile);
  const setComposerDraftFileUpload = useComposerDraftStore((store) => store.setFileUpload);
  const insertComposerDraftTerminalContext = useComposerDraftStore(
    (store) => store.insertTerminalContext,
  );
  const setComposerDraftTerminalContexts = useComposerDraftStore(
    (store) => store.setTerminalContexts,
  );
  const removeComposerDraftPreviewAnnotation = useComposerDraftStore(
    (store) => store.removePreviewAnnotation,
  );
  const removeComposerDraftReviewComment = useComposerDraftStore(
    (store) => store.removeReviewComment,
  );
  const clearComposerDraftPersistedAttachments = useComposerDraftStore(
    (store) => store.clearPersistedAttachments,
  );
  const clearComposerDraftTerminalContexts = useComposerDraftStore(
    (store) => store.clearTerminalContexts,
  );
  const clearComposerDraftPromptAndImages = useComposerDraftStore(
    (store) => store.clearComposerPromptAndImages,
  );
  const syncComposerDraftPersistedAttachments = useComposerDraftStore(
    (store) => store.syncPersistedAttachments,
  );
  const getComposerDraft = useComposerDraftStore((store) => store.getComposerDraft);

  useEffect(() => {
    if (!attachmentUploadsCapabilityKnown) {
      return;
    }
    if (!supportsAttachmentUploads) {
      // The capability can flap on reconnect or version skew. Deleting a
      // persisted hydrated upload here would make the next send fail
      // verification while the file still sits in the draft.
      for (const attachment of attachmentsToReleaseOnUploadCapabilityLoss([
        ...composerImages,
        ...composerFiles,
      ])) {
        releaseAttachmentUpload(attachment.id);
      }
      return;
    }
    if (!canOperateThread) return;
    const invalidFiles =
      maxFileAttachmentBytes === null
        ? composerFiles
        : composerFiles.filter((file) => file.sizeBytes > maxFileAttachmentBytes);
    for (const attachment of attachmentsToReleaseOnUploadCapabilityLoss(invalidFiles)) {
      releaseAttachmentUpload(attachment.id);
    }
    const uploadableFiles =
      maxFileAttachmentBytes === null
        ? []
        : composerFiles.filter((file) => file.sizeBytes <= maxFileAttachmentBytes);
    const uploadableAttachments = [...composerImages, ...uploadableFiles];
    for (const attachment of uploadableAttachments) {
      // A needs-reattach file has no bytes to upload and no upload to verify.
      if (attachment.type === "file" && composerFileNeedsReattach(attachment)) {
        continue;
      }
      startAttachmentUpload({
        environmentId,
        image: attachment,
        draftTarget: attachmentDraftTarget,
      });
    }
  }, [
    attachmentUploadsCapabilityKnown,
    attachmentDraftTarget,
    canOperateThread,
    composerFiles,
    composerImages,
    environmentId,
    maxFileAttachmentBytes,
    supportsAttachmentUploads,
  ]);

  useEffect(() => {
    for (const file of composerFiles) {
      if (
        !attachmentUploadsCapabilityKnown ||
        !supportsAttachmentUploads ||
        maxFileAttachmentBytes === null ||
        file.sizeBytes > maxFileAttachmentBytes
      ) {
        continue;
      }
      const upload = uploadsByImageId[file.id];
      if (upload?.status === "ready" && upload.environmentId === environmentId) {
        setComposerDraftFileUpload(
          attachmentDraftTarget,
          file.id,
          environmentId,
          upload.attachmentId,
        );
      }
    }
  }, [
    attachmentUploadsCapabilityKnown,
    attachmentDraftTarget,
    composerFiles,
    environmentId,
    maxFileAttachmentBytes,
    setComposerDraftFileUpload,
    supportsAttachmentUploads,
    uploadsByImageId,
  ]);

  // ------------------------------------------------------------------
  // Model state
  // ------------------------------------------------------------------
  // Instance-aware projection of the wire provider list. One entry per
  const resolvedCompactDisabledReason =
    compactDisabledReason ??
    (noProviderAvailable
      ? "No AI account is ready to shorten the history. Add an AI account in Settings."
      : null);
  const compatibleRuntimeModeOptions = useMemo(
    () => runtimeModeOptions.filter((option) => compatibleRuntimeModes.includes(option.mode)),
    [compatibleRuntimeModes],
  );
  const sendDisabledReason =
    externalSendDisabledReason ??
    (multipleModelSelections?.length === 0 ? "Select at least one model." : null) ??
    attachmentBlockReason ??
    (multipleModelSelections === null ? providerSendBlockReason : null);
  const isSendDisabled = sendDisabledReason !== null;
  const selectedProviderStatus = useMemo(
    () => selectedProviderEntry?.snapshot ?? null,
    [selectedProviderEntry],
  );
  const compactCommandAvailable = providerSupportsManualCompaction(selectedProviderEntry);
  // Memoized so the composer menu memo below can cache between renders.
  const composerSubagents = useComposerSubagents(
    routeKind === "draft" && draftId ? draftId : routeThreadRef,
  );
  const projectSkillsOff = useEnvironmentSettings(environmentId, (s) =>
    savedItemsProjectId ? s.projectSettingsOverrides[savedItemsProjectId]?.skillsOff : undefined,
  );
  const selectedProviderSkills = useMemo(
    () =>
      withoutSkillsOff(
        selectedProviderStatus ? resolveProviderSkillsForCwd(selectedProviderStatus, gitCwd) : [],
        projectSkillsOff,
      ),
    [gitCwd, projectSkillsOff, selectedProviderStatus],
  );
  const mentionedSkillCount = useMemo(
    () => countMentionedSkills(prompt, new Set(selectedProviderSkills.map((skill) => skill.name))),
    [prompt, selectedProviderSkills],
  );
  useEffect(() => {
    if (mentionedSkillCount < SKILL_CONTEXT_WARNING_THRESHOLD) {
      skillWarningShownRef.current = false;
      return;
    }
    if (skillWarningShownRef.current) return;
    skillWarningShownRef.current = true;
    toastManager.add({
      type: "info",
      title: `This message uses ${mentionedSkillCount} skills`,
      description:
        "Each skill adds all of its steps to the message. This uses more of the model memory.",
    });
  }, [mentionedSkillCount]);
  const selectedProviderSlashCommands = useMemo(
    () =>
      selectedProviderStatus
        ? resolveProviderSlashCommandsForCwd(selectedProviderStatus, gitCwd)
        : [],
    [gitCwd, selectedProviderStatus],
  );
  const refreshProviders = useAtomCommand(serverEnvironment.refreshProviders, {
    reportFailure: false,
  });
  // The last scan this composer asked for. A request inside the TTL is not
  // repeated, so a client clock ahead of the server's cannot loop rescans.
  const workspaceRefreshKeyRef = useRef<{ key: string; requestedAt: number } | null>(null);
  const [workspaceRefreshRetry, setWorkspaceRefreshRetry] = useState<{
    key: string;
    notBefore: number;
  } | null>(null);
  const workspaceRefreshScopeKey =
    gitCwd && selectedProviderEntry
      ? `${environmentId}:${selectedProviderEntry.instanceId}:${gitCwd}`
      : null;
  const workspaceSlashCommandsPending =
    selectedProviderStatus?.workspaceSnapshots?.some(
      (snapshot) => snapshot.cwd === gitCwd && snapshot.slashCommandsPending === true,
    ) ?? false;
  useEffect(() => {
    if (
      !workspaceSlashCommandsPending ||
      !workspaceRefreshRetry ||
      workspaceRefreshRetry.key !== workspaceRefreshScopeKey
    )
      return;
    const timeout = setTimeout(
      () => {
        setWorkspaceRefreshRetry((current) => (current === workspaceRefreshRetry ? null : current));
      },
      Math.max(0, workspaceRefreshRetry.notBefore - Date.now()),
    );
    return () => clearTimeout(timeout);
  }, [workspaceRefreshRetry, workspaceRefreshScopeKey, workspaceSlashCommandsPending]);
  const hadWorkspaceSnapshotRef = useRef(false);
  useEffect(() => {
    const hasWorkspaceSnapshot = hasCompleteProviderWorkspaceSnapshot(
      selectedProviderStatus,
      gitCwd,
    );
    if (hadWorkspaceSnapshotRef.current && !hasWorkspaceSnapshot) {
      workspaceRefreshKeyRef.current = null;
      setWorkspaceRefreshRetry(null);
    }
    hadWorkspaceSnapshotRef.current = hasWorkspaceSnapshot;
  }, [gitCwd, selectedProviderStatus]);
  const startupSettled = useStartupSettled();
  useEffect(() => {
    if (!gitCwd || !selectedProviderEntry) return;
    if (!startupSettled && prompt.length === 0) return;
    const key = `${environmentId}:${selectedProviderEntry.instanceId}:${gitCwd}`;
    const now = Date.now();
    const lastRequest = workspaceRefreshKeyRef.current;
    if (
      lastRequest?.key === key &&
      now - lastRequest.requestedAt < PROVIDER_WORKSPACE_SNAPSHOT_TTL_MS
    )
      return;
    if (hasCurrentProviderWorkspaceSnapshot(selectedProviderStatus, gitCwd, now)) {
      setWorkspaceRefreshRetry(null);
      return;
    }
    const retry = workspaceRefreshRetry;
    if (retry?.key === key && now < retry.notBefore) return;
    const request = { key, requestedAt: now };
    workspaceRefreshKeyRef.current = request;
    const retryLater = () => {
      if (workspaceRefreshKeyRef.current !== request) return;
      workspaceRefreshKeyRef.current = null;
      setWorkspaceRefreshRetry({
        key,
        notBefore: Date.now() + WORKSPACE_SNAPSHOT_RETRY_COOLDOWN_MS,
      });
    };
    void refreshProviders({
      environmentId,
      input: { instanceId: selectedProviderEntry.instanceId, cwd: gitCwd },
    }).then((result) => {
      const hasWorkspaceSnapshot =
        result._tag === "Success" &&
        hasCompleteProviderWorkspaceSnapshot(
          result.value.providers.find(
            (provider) => provider.instanceId === selectedProviderEntry.instanceId,
          ),
          gitCwd,
        );
      if (!hasWorkspaceSnapshot) retryLater();
    }, retryLater);
  }, [
    environmentId,
    gitCwd,
    prompt,
    refreshProviders,
    selectedProviderEntry,
    startupSettled,
    workspaceRefreshRetry,
  ]);

  // Composer trait controls hide prompt-injected levels and only strip an existing prefix,
  // so pass the prompt only while ultrathink is active to keep modelTraits stable per keystroke.
  const ultrathinkPrompt = isClaudeUltrathinkPrompt(prompt) ? prompt : "";
  const selectedInstanceModelOptions = composerModelOptions?.[selectedInstanceId];
  const modelTraits = useMemo(
    () =>
      resolveModelTraits({
        provider: selectedProvider,
        instanceId: selectedInstanceId,
        model: selectedModel,
        models: selectedProviderModels,
        modelOptions: selectedInstanceModelOptions,
        reportedModelSelection,
        prompt: ultrathinkPrompt,
        defaultReasoningEffort: settings.defaultReasoningEffort,
        planModeEnabled: false,
      }),
    [
      selectedProvider,
      selectedInstanceId,
      selectedModel,
      selectedProviderModels,
      selectedInstanceModelOptions,
      reportedModelSelection,
      ultrathinkPrompt,
      settings.defaultReasoningEffort,
    ],
  );

  const selectedPromptEffort = modelTraits.promptEffort;
  const selectedModelOptionsForDispatch = modelTraits.modelOptionsForDispatch;
  const ultrathinkFrameClassName = modelTraits.ultrathink.active ? "ultrathink-frame" : undefined;
  const ultrathinkSurfaceClassName = modelTraits.ultrathink.active
    ? "ultrathink-surface"
    : undefined;
  const ultrathinkPickerIconClassName = modelTraits.ultrathink.active
    ? "ultrathink-chroma"
    : undefined;
  const selectedModelSelection = useMemo<ModelSelection>(
    () => createModelSelection(selectedInstanceId, selectedModel, selectedModelOptionsForDispatch),
    [selectedInstanceId, selectedModel, selectedModelOptionsForDispatch],
  );
  const cacheWarning = useCacheActionWarning();
  const benchmarkIndex = useModelBenchmarkIndex(startupSettled ? environmentId : null);
  const aaKeySaved =
    useEnvironmentSettings(environmentId, (s) => s.artificialAnalysisApiKey) !== "";
  const openBenchmarkWindow = useBenchmarkUi((state) => state.openWindow);
  const openBenchmarkKeyDialog = useBenchmarkUi((state) => state.openKeyDialog);
  const selectedModelName = selectedProviderModels.find(
    (option) => option.slug === selectedModel,
  )?.name;
  const selectedModelStats = useMemo(
    () =>
      benchmarkIndex
        ? pickerModelStats(benchmarkIndex, {
            modelId: selectedModel,
            ...(selectedModelName ? { displayName: selectedModelName } : {}),
          })
        : null,
    [benchmarkIndex, selectedModel, selectedModelName],
  );
  const pendingCacheNote = usePendingCacheNote(activeContextWindow, pendingUserInputs.length > 0);
  const selectedModelForPicker = selectedModel;
  // Instance-keyed option list so the picker can show each configured
  // instance (built-in + custom) as a first-class sidebar entry. The
  // options are server-reported models plus that exact instance's
  // configured custom models. A missing OpenCode selection is included as
  // an unavailable row until the catalog reports it again.
  const modelOptionsByInstance = useMemo<
    ReadonlyMap<ProviderInstanceId, ReadonlyArray<AppModelOption>>
  >(() => {
    const out = new Map<ProviderInstanceId, ReadonlyArray<AppModelOption>>();
    for (const entry of providerInstanceEntries) {
      out.set(
        entry.instanceId,
        getAppModelOptionsForInstance(
          settings,
          entry,
          entry.instanceId === selectedInstanceId ? selectedModelForPicker : null,
        ),
      );
    }
    return out;
  }, [providerInstanceEntries, selectedInstanceId, selectedModelForPicker, settings]);
  const selectedModelForPickerWithCustomFallback = useMemo(() => {
    const currentOptions = modelOptionsByInstance.get(selectedInstanceId) ?? [];
    return currentOptions.some((option) => option.slug === selectedModelForPicker)
      ? selectedModelForPicker
      : (normalizeModelSlug(selectedModelForPicker, selectedProvider) ?? selectedModelForPicker);
  }, [modelOptionsByInstance, selectedInstanceId, selectedModelForPicker, selectedProvider]);
  // What the next message costs on this model once a switch drops the cache.
  const switchCostTo = (instanceId: ProviderInstanceId, model: string) => {
    const name = modelOptionsByInstance
      .get(instanceId)
      ?.find((option) => option.slug === model)?.name;
    const stats = benchmarkIndex
      ? pickerModelStats(benchmarkIndex, { modelId: model, ...(name ? { displayName: name } : {}) })
      : null;
    return estimateSwitchCost(activeContextWindow?.usedTokens, stats?.inputPrice);
  };
  const onProviderModelSelect: ChatComposerProps["onProviderModelSelect"] = (
    instanceId,
    model,
    options,
  ) => {
    cacheWarning.run(
      withSwitchCost(
        cacheActionImpact(
          activeThreadModelSelection,
          { instanceId, model, options: activeThreadModelSelection?.options },
          (activeContextWindow?.cachedInputTokens ?? 0) > 0,
        ),
        switchCostTo(instanceId, model),
      ),
      () => applyProviderModelSelect(instanceId, model, options),
    );
  };

  // ------------------------------------------------------------------
  // Context window
  // ------------------------------------------------------------------

  const activeThreadModelDisplayName = useMemo(
    () => resolveContextWindowModelDisplayName(activeThreadModelSelection, modelOptionsByInstance),
    [activeThreadModelSelection, modelOptionsByInstance],
  );

  // ------------------------------------------------------------------
  // Composer-local state
  // ------------------------------------------------------------------
  const [composerCursor, setComposerCursor] = useState(() => {
    const value = prompt;
    return collapseExpandedComposerCursor(value, value.length, isLiteralPendingAnswer);
  });
  const {
    trigger: composerTrigger,
    setTrigger: setComposerTrigger,
    resolveTrigger: resolveComposerTrigger,
    dismissTrigger: dismissComposerTrigger,
    resetTrigger: resetComposerTrigger,
  } = useComposerTriggerState(() =>
    isLiteralPendingAnswer ? null : detectComposerTrigger(prompt, prompt.length),
  );
  const [composerHighlightedItemId, setComposerHighlightedItemId] = useState<string | null>(null);
  const [openSkillFolderId, setOpenSkillFolderId] = useState<string | null>(null);
  const skillWarningShownRef = useRef(false);
  const composerSuggestionId = useId();
  const composerSuggestionListId = `${composerSuggestionId}-${encodeURIComponent(draftId ?? activeThreadId ?? "new")}-suggestions`;
  // Active ArrowUp recall. Cleared on edit and on thread switch.
  const promptHistoryPositionRef = useRef<ComposerPromptHistoryPosition | null>(null);
  const [composerHighlightedSearchKey, setComposerHighlightedSearchKey] = useState<string | null>(
    null,
  );
  const [isDragOverComposer, setIsDragOverComposer] = useState(false);
  const [isComposerFooterCompact, setIsComposerFooterCompact] = useState(false);
  const [isComposerPrimaryActionsCompact, setIsComposerPrimaryActionsCompact] = useState(false);
  const [isComposerModelPickerOpen, setIsComposerModelPickerOpen] = useState(false);
  const [isPhoneSettingsOpen, setIsPhoneSettingsOpen] = useState(false);
  const [isWritingFullScreen, setIsWritingFullScreen] = useState(false);
  const isMobileViewport = useMediaQuery("max-sm");
  const isTouchInput = useMediaQuery("(pointer: coarse)");
  const {
    isComposerFocused,
    setIsComposerFocused,
    isComposerScrollCollapsed,
    setIsComposerScrollCollapsed,
    restoreAfterTimelineReachedEnd,
  } = useComposerFocusState();
  const [composerSubmissionError, setComposerSubmissionError] = useState<string | null>(null);
  const [providerInputSubmissionError, setProviderInputSubmissionError] = useState<string | null>(
    null,
  );
  const [composerMenuAnchor, setComposerMenuAnchor] = useState<HTMLDivElement | null>(null);
  const hasWrappedPrompt = useComposerMultilinePrompt(composerMenuAnchor);
  const hasMultilinePrompt = prompt.includes("\n") || hasWrappedPrompt;
  const [isStashMenuOpen, setIsStashMenuOpen] = useState(false);
  const [stashPulse, setStashPulse] = useState<{ key: number; active: boolean }>({
    key: 0,
    active: false,
  });
  const voiceHost = useVoiceHost();
  // A message about a take (an error, a retry) opens above the mic, so the composer stays open for it.
  const [isDictationHeld, setIsDictationHeld] = useState(false);
  // shortcut: the phone never collapses now (one box at rest and typing); the collapsed branches
  // below are unreachable and want their own cleanup change.
  const isComposerCollapsedMobile = false as boolean;
  // On expand the editor paints first and the footer controls mount one render later, to keep the tap fast.
  const isFooterDeferred = useDeferredValue(isComposerCollapsedMobile);

  // ------------------------------------------------------------------
  // Refs
  // ------------------------------------------------------------------
  const promptCandidates = usePromptPrediction(
    environmentId,
    settings.composerPromptPredictionEnabled ? gitCwd : null,
    promptHistoryMessages,
    canInterrupt,
    {
      draft: prompt,
      focused: isComposerFocused,
      mode: settings.promptPredictionMode,
      settingsIdentity: JSON.stringify([
        settings.promptPredictionLocalModel,
        settings.promptPredictionModelSelection,
        settings.promptPredictionCloudRequestLimit,
      ]),
    },
  );
  const composerEditorRef = useRef<ComposerPromptEditorHandle>(null);
  const pasteAsTextShortcutUntilRef = useRef(0);
  const pastedTextFileNamesRef = useRef<{ targetKey: string; names: Set<string> }>({
    targetKey: "",
    names: new Set(),
  });
  const attachmentInputRef = useRef<HTMLInputElement>(null);
  const composerFormRef = useRef<HTMLFormElement>(null);
  const composerSurfaceRef = useRef<HTMLDivElement>(null);
  const providerInputRejectedRef = useRef(false);
  const composerSelectLockRef = useRef(false);
  const composerMenuOpenRef = useRef(false);
  const composerMenuItemsRef = useRef<ComposerCommandItem[]>([]);
  const activeComposerMenuItemRef = useRef<ComposerCommandItem | null>(null);
  const composerBlurFrameRef = useRef<number | null>(null);
  const mobileComposerExpandFrameRef = useRef<number | null>(null);
  const mobileComposerExpandReleaseFrameRef = useRef<number | null>(null);
  const mobileComposerExpandInFlightRef = useRef(false);
  const composerScrollCollapseTimeoutRef = useRef<number | null>(null);
  const composerScrollCollapseEligibleRef = useRef(false);
  const windowRefocusInFlightRef = useRef(false);
  const composerScrollGestureRef = useRef(createComposerScrollGestureState());
  const stashPulseKeyRef = useRef(0);
  const stashPulseTimeoutRef = useRef<number | null>(null);
  /**
   * Snapshots currently being encoded, keyed by target+prompt+image ids.
   * Keyed rather than boolean so a genuinely different prompt (or a different
   * thread) can still be stashed while an earlier encode is running.
   */
  const stashInFlightRef = useRef<Set<string>>(new Set());
  /**
   * Count of pasted images still being compressed, per thread. Reserved
   * against the attachment limit so concurrent pastes can't overshoot it,
   * and checked before sending so an image cannot move into
   * the next draft.
   */
  const pendingImageCompressionsRef = useRef<Map<string, number>>(new Map());
  // The window that shows this composer: the main window, or the chat's own window.
  const view = useOwnerWindow();
  const isRevertingCheckpointRef = useRef(isRevertingCheckpoint);
  isRevertingCheckpointRef.current = isRevertingCheckpoint;

  useEffect(() => {
    const armPasteAsTextShortcut = () => {
      // Electron can deliver its native menu action just before the paste
      // event, while browsers normally deliver keydown first. A short deadline
      // bridges both event paths without leaving later pastes in bypass mode.
      pasteAsTextShortcutUntilRef.current = Date.now() + 1_000;
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (
        isElementOfAnyWindow(event.target) &&
        composerFormRef.current?.contains(event.target) &&
        isPasteAsTextShortcut(event, isMacPlatform(navigator.platform))
      ) {
        armPasteAsTextShortcut();
      }
    };
    const onBlur = () => {
      pasteAsTextShortcutUntilRef.current = 0;
    };
    const onDesktopPasteAsText = () => {
      const activeElement = view.document.activeElement;
      const blocksPasteToFocus =
        activeElement instanceof Element &&
        activeElement.closest(
          'input, textarea, select, button, a[href], summary, [contenteditable="true"], [contenteditable="plaintext-only"], [role="textbox"], [role="button"], [role="menuitem"], [role="option"]',
        ) !== null;
      if (
        (activeElement instanceof Node && composerFormRef.current?.contains(activeElement)) ||
        !blocksPasteToFocus
      ) {
        armPasteAsTextShortcut();
      }
    };
    view.addEventListener(DESKTOP_PASTE_AS_TEXT_EVENT, onDesktopPasteAsText);
    view.addEventListener("keydown", onKeyDown, true);
    view.addEventListener("blur", onBlur);
    return () => {
      view.removeEventListener(DESKTOP_PASTE_AS_TEXT_EVENT, onDesktopPasteAsText);
      view.removeEventListener("keydown", onKeyDown, true);
      view.removeEventListener("blur", onBlur);
    };
  }, [view]);

  // ------------------------------------------------------------------
  // Derived: composer send state
  // ------------------------------------------------------------------
  const composerSendState = useMemo(
    () =>
      deriveComposerSendState({
        prompt,
        imageCount: composerImages.length + composerFiles.length,
        terminalContexts: composerTerminalContexts,
        elementContextCount: composerPreviewAnnotations.length + composerReviewComments.length,
      }),
    [
      composerFiles.length,
      composerImages.length,
      composerPreviewAnnotations.length,
      composerReviewComments.length,
      composerTerminalContexts,
      prompt,
    ],
  );
  // ------------------------------------------------------------------
  // Derived: composer trigger / menu
  // ------------------------------------------------------------------
  const composerTriggerKind = composerTrigger?.kind ?? null;
  const pathTriggerQuery = composerTrigger?.kind === "path" ? composerTrigger.query : "";
  const pullRequestTriggerQuery =
    composerTrigger?.kind === "pull-request" ? composerTrigger.query : "";
  const pullRequestTextQuery =
    composerTriggerKind === "pull-request" &&
    pullRequestTriggerQuery.length > 0 &&
    !/^\d+$/u.test(pullRequestTriggerQuery)
      ? pullRequestTriggerQuery
      : null;
  const debouncedPullRequestTextQuery = useDebouncedValue(pullRequestTextQuery, 180);
  const settledPullRequestTextQuery =
    pullRequestTextQuery === debouncedPullRequestTextQuery ? pullRequestTextQuery : null;
  const isPathTrigger = composerTriggerKind === "path";
  // Thread shells only feed `@` thread matches, so skip shell updates otherwise.
  const environmentThreadShells = useThreadShells(isPathTrigger);
  const workspaceEntries = useComposerPathSearch({
    environmentId,
    cwd: isPathTrigger ? gitCwd : null,
    query: isPathTrigger ? pathTriggerQuery : null,
  });

  const pullRequestListTargets = useMemo(
    () =>
      composerTriggerKind !== "pull-request" ||
      pullRequestProjectId === null ||
      (pullRequestTextQuery !== null && settledPullRequestTextQuery === null)
        ? EMPTY_PULL_REQUEST_LIST_TARGETS
        : [
            {
              environmentId,
              input: {
                state: "all" as const,
                projectId: pullRequestProjectId,
                limit: COMPOSER_PULL_REQUEST_LIST_LIMIT,
                ...(settledPullRequestTextQuery === null
                  ? {}
                  : { query: settledPullRequestTextQuery }),
              },
            },
          ],
    [
      composerTriggerKind,
      environmentId,
      pullRequestProjectId,
      pullRequestTextQuery,
      settledPullRequestTextQuery,
    ],
  );
  const pullRequestLookup = usePullRequestList(pullRequestListTargets);
  const pullRequestTriggerNumber = useMemo(() => {
    if (composerTrigger?.kind !== "pull-request" || composerTrigger.query.length === 0) {
      return null;
    }
    const number = Number(composerTrigger.query);
    return Number.isSafeInteger(number) && number > 0 ? number : null;
  }, [composerTrigger]);
  const debouncedPullRequestNumber = useDebouncedValue(pullRequestTriggerNumber, 180);
  const settledPullRequestNumber =
    pullRequestTriggerNumber === debouncedPullRequestNumber ? pullRequestTriggerNumber : null;
  const recentHasExactPullRequest =
    settledPullRequestNumber !== null &&
    pullRequestLookup.data?.entries.some(
      (entry) =>
        entry.projectId === pullRequestProjectId &&
        entry.repository.trim().toLowerCase() === pullRequestRepository?.trim().toLowerCase() &&
        entry.number === settledPullRequestNumber,
    ) === true;
  const exactPullRequestLookup = useEnvironmentQuery(
    settledPullRequestNumber === null ||
      pullRequestProjectId === null ||
      pullRequestRepository === null ||
      recentHasExactPullRequest
      ? null
      : pullRequestEnvironment.detail({
          environmentId,
          input: {
            projectId: pullRequestProjectId,
            repository: pullRequestRepository,
            number: settledPullRequestNumber,
          },
        }),
  );

  const skillPrefs = useSkillMenuPrefs();
  const markSkillUsed = useStableCallback(skillPrefs.markUsed);
  const composerMenuItems = useMemo<ComposerCommandItem[]>(() => {
    const groupSkills = (skills: ReadonlyArray<ServerProviderSkill>) =>
      buildSkillMenuSections(
        skills,
        skillPrefs.view,
        { starred: skillPrefs.starred, recent: skillPrefs.recent },
        true,
      );
    if (!composerTrigger) return [];
    if (composerTrigger.kind === "path") {
      // Threads only surface for a typed query so `@` alone stays a file picker. A title match
      // is far more specific than a fuzzy path hit, so the few threads lead the list.
      return [
        ...searchSubagentOptions(composerSubagents, composerTrigger.query)
          .slice(0, 4)
          .map((option) => ({
            id: `subagent:${option.name}`,
            type: "subagent" as const,
            name: option.name,
            label: `@${option.name}`,
            description: option.description ?? "Subagent: send this request to it",
          })),
        ...matchComposerThreadItems({
          shells: environmentThreadShells,
          environmentId,
          excludeThreadId: activeThreadId,
          query: composerTrigger.query,
        }),
        ...workspaceEntries.entries.map((entry) => ({
          id: `path:${entry.kind}:${entry.path}`,
          type: "path" as const,
          path: entry.path,
          pathKind: entry.kind,
          label: basenameOfPath(entry.path),
          description: entry.path.slice(0, Math.max(0, entry.path.lastIndexOf("/"))),
        })),
      ];
    }
    if (composerTrigger.kind === "slash-command") {
      const builtInSlashCommandItems = [
        {
          id: "slash:model",
          type: "slash-command",
          command: "model",
          label: "/model",
          description: "Change the model for this chat",
        },
        {
          id: "slash:handoff",
          type: "slash-command",
          command: "handoff",
          label: "/handoff",
          description: "Write a handoff and open a new chat with it, ready to send",
        },
        {
          id: "slash:compact",
          type: "slash-command",
          command: "compact",
          label: "/compact",
          description: "Shorten the chat memory and stay in this chat",
        },
        ...(planModeUiEnabled
          ? ([
              {
                id: "slash:plan",
                type: "slash-command",
                command: "plan",
                label: "/plan",
                description: "Turn on plan mode for this chat",
              },
              {
                id: "slash:default",
                type: "slash-command",
                command: "default",
                label: "/default",
                description: "Go back to build mode for this chat",
              },
            ] as const)
          : []),
      ] satisfies ReadonlyArray<Extract<ComposerCommandItem, { type: "slash-command" }>>;
      const slashMenuSkills = getProviderSkillsForSlashMenu(selectedProviderSkills);
      const providerSlashCommandItems = getProviderSlashCommandsForSlashMenu(
        selectedProviderSlashCommands,
        slashMenuSkills,
      ).map((command) => ({
        id: `provider-slash-command:${selectedProvider}:${command.name}`,
        type: "provider-slash-command" as const,
        provider: selectedProvider,
        command,
        label: `/${command.name}`,
        description: command.description ?? command.input?.hint ?? "Run this AI service command",
      }));
      const query = composerTrigger.query.trim().toLowerCase();
      const skillItems = slashMenuSkills.map((skill) => ({
        id: `skill:${selectedProvider}:${skill.name}`,
        type: "skill" as const,
        provider: selectedProvider,
        skill,
        label: `/skill:${skill.name}`,
        description:
          skill.shortDescription ??
          skill.description ??
          (skill.scope ? `${skill.scope} skill` : ""),
      }));
      const visibleProviderSlashCommandItems = providerSlashCommandItems.filter(
        (item) => item.command.name !== "compact",
      );
      const slashCommandItems = slashCommandItemsForPromptPosition(
        [...builtInSlashCommandItems, ...visibleProviderSlashCommandItems, ...skillItems],
        composerTrigger.rangeStart === 0 || !prompt.startsWith("/"),
      );
      const searched = searchSlashCommandItems(slashCommandItems, query);
      const folderView = applySkillFolderView({
        items: searched,
        // Pack and category folders gave way to the job groups below; the user's own folders stay.
        folders: resolveSkillFolders(
          slashMenuSkills,
          settings.skillFolders,
          visibleProviderSlashCommandItems.map((item) => item.command),
        ).filter((folder) => folder.kind !== "pack" && folder.kind !== "category"),
        openFolderId: openSkillFolderId,
        query,
      });
      return query || openSkillFolderId ? folderView : groupSkillItems(folderView, groupSkills);
    }
    if (composerTrigger.kind === "skill") {
      const skillMenuItems = searchProviderSkills(
        selectedProviderSkills,
        composerTrigger.query,
      ).map((skill) => ({
        id: `skill:${selectedProvider}:${skill.name}`,
        type: "skill" as const,
        provider: selectedProvider,
        skill,
        label: formatProviderSkillDisplayName(skill),
        description:
          skill.shortDescription ??
          skill.description ??
          (skill.scope ? `${skill.scope} skill` : "Run this skill"),
      }));
      return composerTrigger.query.trim()
        ? skillMenuItems
        : groupSkillItems(skillMenuItems, groupSkills);
    }
    if (
      composerTrigger.kind === "pull-request" &&
      pullRequestProjectId !== null &&
      pullRequestRepository !== null
    ) {
      const exactPullRequest =
        exactPullRequestLookup.data?.number === pullRequestTriggerNumber
          ? [exactPullRequestLookup.data]
          : [];
      const matches = /^\d*$/u.test(composerTrigger.query)
        ? filterComposerPullRequestMatches({
            entries: [...exactPullRequest, ...(pullRequestLookup.data?.entries ?? [])],
            projectId: pullRequestProjectId,
            repository: pullRequestRepository,
            query: composerTrigger.query,
            limit: COMPOSER_PULL_REQUEST_RESULT_LIMIT,
          })
        : rankPullRequestMatches(
            (pullRequestLookup.data?.entries ?? []).filter((entry) => {
              if (
                entry.projectId !== pullRequestProjectId ||
                entry.repository.trim().toLowerCase() !== pullRequestRepository.trim().toLowerCase()
              ) {
                return false;
              }
              const provider = pullRequestLookup.data?.providers.find(
                (candidate) => candidate.host === entry.host,
              );
              return (
                provider?.searchesOnHost === true ||
                matchesPullRequestQuery(entry, composerTrigger.query)
              );
            }),
            composerTrigger.query,
          ).slice(0, COMPOSER_PULL_REQUEST_RESULT_LIMIT);
      return matches.map((pullRequest) => ({
        id: `pull-request:${pullRequest.projectId}:${pullRequest.repository}:${pullRequest.number}`,
        type: "pull-request",
        pullRequest: {
          number: pullRequest.number,
          title: pullRequest.title,
          url: pullRequest.url,
          headBranch: pullRequest.headBranch,
          baseBranch: pullRequest.baseBranch,
          state: pullRequest.state,
          isDraft: pullRequest.isDraft,
        },
        label: `#${pullRequest.number}`,
        description: pullRequest.title,
      }));
    }
    return [];
  }, [
    activeThreadId,
    composerTrigger,
    environmentId,
    environmentThreadShells,
    composerSubagents,
    exactPullRequestLookup.data,
    planModeUiEnabled,
    pullRequestLookup.data,
    pullRequestProjectId,
    pullRequestRepository,
    pullRequestTriggerNumber,
    prompt,
    selectedProvider,
    selectedProviderSkills,
    selectedProviderSlashCommands,
    selectedProviderStatus,
    openSkillFolderId,
    settings.skillFolders,
    skillPrefs.view,
    skillPrefs.starred,
    skillPrefs.recent,
    workspaceEntries.entries,
  ]);

  const composerMenuOpen = Boolean(composerTrigger);
  useEffect(() => {
    if (!composerMenuOpen) setOpenSkillFolderId(null);
  }, [composerMenuOpen]);
  const composerMenuSearchKey = composerTrigger
    ? `${composerSuggestionListId}:${composerTrigger.kind}:${composerTrigger.query.trim().toLowerCase()}`
    : null;
  const activeComposerMenuItem = useMemo(() => {
    const activeItemId = resolveComposerMenuActiveItemId({
      items: composerMenuItems,
      highlightedItemId: composerHighlightedItemId,
      currentSearchKey: composerMenuSearchKey,
      highlightedSearchKey: composerHighlightedSearchKey,
    });
    return composerMenuItems.find((item) => item.id === activeItemId) ?? null;
  }, [
    composerHighlightedItemId,
    composerHighlightedSearchKey,
    composerMenuItems,
    composerMenuSearchKey,
  ]);

  composerMenuOpenRef.current = composerMenuOpen;
  composerMenuItemsRef.current = composerMenuItems;
  activeComposerMenuItemRef.current = activeComposerMenuItem;

  const nonPersistedComposerImageIdSet = useMemo(
    () => new Set(nonPersistedComposerImageIds),
    [nonPersistedComposerImageIds],
  );

  // A send declines the approvals shown here to redirect the agent, so it steers the waiting
  // turn instead of queueing behind it. Approvals the typing guard holds stay unseen and pending.
  const followUpBehavior = pendingApprovals.some(
    (approval) => !heldRequestIds.has(approval.requestId),
  )
    ? "steer"
    : settings.followUpBehavior;
  const composerSuggestionsVisible = composerMenuOpen;
  const composerSuggestionListVisible = composerSuggestionsVisible && composerMenuItems.length > 0;
  const activePendingUserInput = pendingUserInputs[0] ?? null;
  const [collapsedPendingUserInputRequestId, setCollapsedPendingUserInputRequestId] =
    useState<RuntimeRequestId | null>(null);
  const isPendingUserInputCollapsed =
    activePendingApproval === null &&
    activePendingUserInput !== null &&
    collapsedPendingUserInputRequestId === activePendingUserInput.requestId;
  const isPendingUserInputMerged =
    activePendingApproval === null &&
    activePendingUserInput !== null &&
    !isPendingUserInputCollapsed;
  const isChoiceOnlyPendingQuestion = false;
  // The fork renders approvals in this drawer; upstream moved them to a timeline row we have not ported.
  const showComposerTopDrawer =
    activePendingApproval !== null ||
    isPendingUserInputCollapsed ||
    (!isComposerCollapsedMobile && showPlanFollowUpPrompt && activeProposedPlan !== null);
  const showCollapsedMobilePromptRow = isComposerCollapsedMobile;
  const showComposerAttachAction = fileStagingLimit !== null;
  const composerFooterHasWideActions = showPlanFollowUpPrompt;
  const isPaneActive = useSplitPane().active;
  const attachShortcutLabel = shortcutLabelForCommand(keybindings, "composer.attach");
  const runThreadAction = useEffectEvent((action: ThreadAction) => {
    if (!isPaneActive) return;
    if (action === "attach") {
      if (showComposerAttachAction) attachmentInputRef.current?.click();
      return;
    }
    if (
      action === "approve" &&
      canOperateThread &&
      activePendingApproval?.responseCapability === "live" &&
      !respondingRequestIds.includes(activePendingApproval.requestId) &&
      (activePendingApproval.options?.some((option) => option.decision === "accept") ?? true)
    ) {
      void onRespondToApproval(activePendingApproval.requestId, "accept");
    }
  });
  useEffect(() => subscribeThreadAction(runThreadAction), []);
  const composerFooterActionLayoutKey = useMemo(() => {
    if (phase === "running") {
      return "running";
    }
    if (showPlanFollowUpPrompt) {
      return prompt.trim().length > 0 ? "plan:refine" : "plan:implement";
    }
    return `idle:${composerSendState.hasSendableContent}:${isSendBusy}:${isConnecting}:${isPreparingWorktree}`;
  }, [
    composerSendState.hasSendableContent,
    isConnecting,
    isPreparingWorktree,
    isSendBusy,
    phase,
    prompt,
    showPlanFollowUpPrompt,
  ]);

  const isComposerMenuLoading =
    (composerTriggerKind === "path" && pathTriggerQuery.length > 0 && workspaceEntries.isPending) ||
    (composerTriggerKind === "pull-request" &&
      pullRequestProjectId !== null &&
      pullRequestRepository !== null &&
      (pullRequestLookup.isPending ||
        pullRequestTextQuery !== debouncedPullRequestTextQuery ||
        pullRequestTriggerNumber !== debouncedPullRequestNumber ||
        exactPullRequestLookup.isPending));
  const composerMenuEmptyState = useMemo(() => {
    if (composerTriggerKind === "skill") {
      return "No skills found. Type / to see the commands.";
    }
    if (composerTriggerKind === "pull-request") {
      if (pullRequestProjectId === null || pullRequestRepository === null) {
        return "This project has no pull requests to show. Pick a project that uses GitHub.";
      }
      if (
        pullRequestLookup.error !== null ||
        pullRequestLookup.data?.errors.some((error) => error.projectId === pullRequestProjectId)
      ) {
        return "Leonidas could not read the pull requests. Check your GitHub sign-in and try again.";
      }
      return composerTrigger?.query
        ? `No pull request matches ${composerTrigger.query}.`
        : "No pull requests found in this project.";
    }
    return composerTriggerKind === "path"
      ? "No files or folders match. Change your words and try again."
      : "No command matches. Change your words and try again.";
  }, [
    composerTrigger,
    composerTriggerKind,
    pullRequestLookup.data?.errors,
    pullRequestLookup.error,
    pullRequestProjectId,
    pullRequestRepository,
  ]);

  // ------------------------------------------------------------------
  // Provider traits UI
  // ------------------------------------------------------------------
  const setPromptFromTraits = useCallback(
    (nextPrompt: string) => {
      if (nextPrompt === promptRef.current) {
        scheduleComposerFocus();
        return;
      }
      promptRef.current = nextPrompt;
      setComposerDraftPrompt(composerDraftTarget, nextPrompt);
      const nextCursor = collapseExpandedComposerCursor(nextPrompt, nextPrompt.length);
      setComposerCursor(nextCursor);
      setComposerTrigger(detectComposerTrigger(nextPrompt, nextPrompt.length));
      scheduleComposerFocus();
    },
    [
      composerDraftTarget,
      promptRef,
      scheduleComposerFocus,
      setComposerDraftPrompt,
      setComposerTrigger,
    ],
  );

  const traitPersistenceTarget = useMemo(
    () =>
      routeKind === "server"
        ? { threadRef: routeThreadRef }
        : routeKind === "draft" && draftId
          ? { draftId }
          : null,
    [routeKind, routeThreadRef, draftId],
  );
  // One element identity, so the memoized model picker skips a keystroke.
  const providerReasoningColumn = useMemo(() => {
    return traitPersistenceTarget &&
      modelTraits.hasAnyControls &&
      !modelTraits.modelIsUnavailable ? (
      <ComposerReasoningColumn
        environmentId={environmentId}
        instanceEntries={providerInstanceEntries}
        modelOptionsByInstance={modelOptionsByInstance}
        traits={modelTraits}
        instanceId={selectedInstanceId}
        {...traitPersistenceTarget}
        model={selectedModel}
        modelName={selectedModelName ?? selectedModel}
        onPromptChange={setPromptFromTraits}
        stats={selectedModelStats}
        onOpenBenchmarks={() => openBenchmarkWindow(selectedModel)}
        {...(aaKeySaved ? {} : { onConnectKey: openBenchmarkKeyDialog })}
      />
    ) : null;
  }, [
    traitPersistenceTarget,
    modelTraits,
    environmentId,
    providerInstanceEntries,
    modelOptionsByInstance,
    selectedInstanceId,
    selectedModel,
    selectedModelName,
    setPromptFromTraits,
    selectedModelStats,
    openBenchmarkWindow,
    aaKeySaved,
    openBenchmarkKeyDialog,
  ]);
  const [inlineRestingControlsHost, setInlineRestingControlsHost] = useState<HTMLDivElement | null>(
    null,
  );
  const {
    controlsRef: restingComposerControlsRef,
    attachControls: attachRestingComposerControls,
    hiddenBlockCount: restingControlsHiddenBlockCount,
    iconOnlyBlockCount: restingControlsIconOnlyBlockCount,
    controlsVisible: restingControlsVisible,
  } = useRestingComposerControlsLayout(restingControlsHost ?? inlineRestingControlsHost);
  const expandedControlsLayout = useRestingComposerControlsLayout(null, true);
  const pendingPrimaryAction = null;
  const showResumeAction =
    canResume && !composerDraftHasUserContent(composerDraft) && !isEditingQueuedMessage;
  const explainsBlockedSend =
    environmentUnavailable === null &&
    !projectSelectionRequired &&
    (noProviderAvailable || sendDisabledReason !== null);
  const collapsedComposerPrimaryActionDisabled =
    phase === "running" ||
    isSendBusy ||
    ((isSendDisabled || noProviderAvailable) && (!explainsBlockedSend || showResumeAction)) ||
    isConnecting ||
    projectSelectionRequired ||
    environmentUnavailable !== null ||
    (!composerSendState.hasSendableContent && !showResumeAction);
  const collapsedComposerPrimaryActionLabel = showResumeAction
    ? "Resume chat"
    : props.resumeCompactionTokens !== null && !props.keepFullHistory
      ? "Open the message box to hand off and send"
      : "Send message";
  // The desktop app has the engine's own rewrite hotkey and picker.
  const showRewriteBar =
    isTouchInput && !window.desktopBridge && canOperateThread && !isComposerCollapsedMobile;
  const showMobilePendingAnswerActions =
    isMobileViewport && !isComposerCollapsedMobile && pendingPrimaryAction !== null;

  // ------------------------------------------------------------------
  // Prompt helpers
  // ------------------------------------------------------------------
  const setPrompt = useCallback(
    (nextPrompt: string) => {
      setComposerDraftPrompt(composerDraftTarget, nextPrompt);
    },
    [composerDraftTarget, setComposerDraftPrompt],
  );

  const addComposerImage = useCallback(
    (image: ComposerImageAttachment) => addComposerDraftImages(attachmentDraftTarget, [image]),
    [attachmentDraftTarget, addComposerDraftImages],
  );

  const addComposerImagesToDraft = useCallback(
    (images: ComposerImageAttachment[]) => addComposerDraftImages(attachmentDraftTarget, images),
    [attachmentDraftTarget, addComposerDraftImages],
  );

  const addComposerFilesToDraft = useCallback(
    (files: ComposerFileAttachment[]) =>
      addComposerDraftFiles(attachmentDraftTarget, files, {
        appendReference: questionAttachmentTarget === null,
      }),
    [addComposerDraftFiles, attachmentDraftTarget, questionAttachmentTarget],
  );

  const removeComposerImageFromDraft = useCallback(
    (imageId: string) => {
      if (questionAttachmentTarget && activePendingIsResponding) return;
      releaseAttachmentUpload(imageId);
      removeComposerDraftImage(attachmentDraftTarget, imageId);
    },
    [
      attachmentDraftTarget,
      questionAttachmentTarget,
      activePendingIsResponding,
      removeComposerDraftImage,
    ],
  );

  const removeComposerFileFromDraft = useCallback(
    (fileId: string) => {
      if (questionAttachmentTarget && activePendingIsResponding) return;
      // Release by the draft attachment, not the bare queue key: a hydrated
      // file's upload lives server-side under its persisted attachment id.
      const file = composerFilesRef.current.find((candidate) => candidate.id === fileId);
      if (file) {
        releaseDraftAttachment(file);
      } else {
        releaseAttachmentUpload(fileId);
      }
      removeComposerDraftFile(attachmentDraftTarget, fileId);
    },
    [
      attachmentDraftTarget,
      questionAttachmentTarget,
      activePendingIsResponding,
      composerFilesRef,
      removeComposerDraftFile,
    ],
  );

  const addComposerDraftTerminalContexts = useComposerDraftStore(
    (store) => store.addTerminalContexts,
  );
  const addComposerDraftReviewComment = useComposerDraftStore((store) => store.addReviewComment);
  const addComposerDraftPreviewAnnotation = useComposerDraftStore(
    (store) => store.addPreviewAnnotation,
  );
  const addComposerDraftThreadContexts = useComposerDraftStore((store) => store.addThreadContexts);
  const setComposerDraftThreadContexts = useComposerDraftStore((store) => store.setThreadContexts);
  const buildContextClipboardFragment = useCallback(
    (contextIds: ReadonlyArray<string>): string | null => {
      const wanted = new Set(contextIds);
      // An annotation's screenshot is referenced by the annotation record, not by the copied
      // text. Pull it in so the round-trip keeps the image the annotation points at.
      for (const annotation of composerPreviewAnnotations) {
        if (
          wanted.has(previewAnnotationContextId(annotation.id)) &&
          composerImages.some((image) => image.id === annotation.id)
        ) {
          wanted.add(toKindScopedComposerContextId("image", annotation.id));
        }
      }
      const records: ComposerContextRecord[] = [
        ...composerTerminalContexts
          .filter((c) => wanted.has(terminalContextReference(c).contextId))
          .map(terminalContextRecord),
        ...composerReviewComments
          .filter((c) => wanted.has(reviewCommentContextId(c.id)))
          .map(reviewCommentContextRecord),
        ...composerPreviewAnnotations
          .filter((a) => wanted.has(previewAnnotationContextId(a.id)))
          .map((annotation) =>
            previewAnnotationContextRecord(annotation, {
              screenshotContextId: composerImages.some((image) => image.id === annotation.id)
                ? annotation.id
                : undefined,
            }),
          ),
        ...[...composerImages, ...composerFiles]
          .filter((attachment) =>
            wanted.has(toKindScopedComposerContextId(attachment.type, attachment.id)),
          )
          .flatMap((attachment) => {
            const record = uploadedAttachmentContextRecord(
              attachment,
              uploadsByImageId[attachment.id],
            );
            return record ? [record] : [];
          }),
      ];
      if (records.length === 0) return null;
      return encodeComposerContextFragment({
        version: 1,
        source: { environmentId, ...(activeThread ? { threadId: activeThread.id } : {}) },
        records,
      });
    },
    [
      activeThread,
      composerFiles,
      composerImages,
      composerPreviewAnnotations,
      composerReviewComments,
      composerTerminalContexts,
      environmentId,
      uploadsByImageId,
    ],
  );
  const createAssetUrl = useAtomQueryRunner(assetEnvironment.createUrl, { reportFailure: false });
  /**
   * Bytes for a pasted image or file come back through the source environment's asset URL
   * (the client is the only party that can reach both) and re-enter this draft as a normal
   * attachment under a fresh id. The pasted chip is rewritten to that id and reads as
   * unresolved until the bytes land; a failed transfer says so and leaves the chip to remove.
   */
  const runAttachmentImport = useCallback(
    async (
      record: Extract<ComposerContextRecord, { kind: "image" | "file" }>,
      localId: string,
      sourceEnvironmentId: EnvironmentId,
      importTargetKey: string,
    ) => {
      const fail = (reason: string) => {
        toastManager.add({
          type: "error",
          title: `Could not add ${record.name} to this message`,
          description: `${reason} Remove the file tag, or attach the file again.`,
        });
      };
      const sourceConnection = readPreparedConnection(sourceEnvironmentId);
      if (!sourceConnection) {
        fail("The computer it came from is not connected.");
        return;
      }
      const result = await createAssetUrl({
        environmentId: sourceEnvironmentId,
        input: { resource: { _tag: "attachment", attachmentId: record.attachmentId } },
      });
      const url =
        result._tag === "Success"
          ? resolveAssetUrl(sourceConnection.httpBaseUrl, result.value.relativeUrl)
          : null;
      if (!url) {
        fail("The original file is gone.");
        return;
      }
      let blob: Blob;
      try {
        const response = await fetch(url, { signal: AbortSignal.timeout(60_000) });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        blob = await response.blob();
      } catch {
        fail("The download failed. Try again.");
        return;
      }
      const file = new File([blob], record.name, { type: record.mimeType || blob.type });
      // The draft these bytes belong to may have been sent or switched away from while they
      // downloaded. Dropping them here keeps them out of whatever draft is open now.
      if (attachmentTargetKeyRef.current !== importTargetKey) return;
      if (record.kind === "image") {
        const accepted = addComposerImage({
          type: "image",
          id: localId,
          name: record.name,
          mimeType: file.type,
          sizeBytes: file.size,
          previewUrl: URL.createObjectURL(file),
          file,
        });
        if (!accepted.includes(localId))
          fail("The draft did not accept this file. It is a copy, or you reached the file limit.");
      } else {
        const accepted = addComposerFilesToDraft([
          {
            type: "file",
            id: localId,
            name: record.name,
            mimeType: file.type,
            sizeBytes: file.size,
            file,
          },
        ]);
        if (!accepted.includes(localId))
          fail("The draft did not accept this file. It is a copy, or you reached the file limit.");
      }
    },
    [addComposerFilesToDraft, addComposerImage, attachmentTargetKey, createAssetUrl],
  );
  const importAttachmentRecord = useCallback(
    async (
      record: Extract<ComposerContextRecord, { kind: "image" | "file" }>,
      localId: string,
      sourceEnvironmentId: EnvironmentId,
    ) => {
      // The chip lands in the draft immediately while these bytes are still downloading. Count
      // the transfer against its own draft so a send cannot snapshot a message whose chip has no
      // attachment behind it, and so bytes for an abandoned draft never enter the next one.
      const importTargetKey = attachmentTargetKey;
      pendingDraftWork.begin(importTargetKey);
      try {
        await runAttachmentImport(record, localId, sourceEnvironmentId, importTargetKey);
      } finally {
        pendingDraftWork.end(importTargetKey);
      }
    },
    [attachmentTargetKey, runAttachmentImport],
  );
  /**
   * Brings records into this draft (paste, stash restore). Binaries are transferred only
   * when `sourceEnvironmentId` is given; the stash restores its own images and files.
   */
  const importContextRecords = useCallback(
    (
      records: ReadonlyArray<ComposerContextRecord>,
      sourceEnvironmentId: EnvironmentId | null,
    ): ReadonlyMap<string, string> => {
      const rewritten = new Map<string, string>();
      const dependentAttachmentLocalIds = new Map<string, string>();
      const skippedDependentAttachmentIds = new Set<string>();
      // Resolve annotations before their dependent screenshot records even if a foreign
      // clipboard producer emitted the records in a different order.
      const orderedRecords = records.toSorted((left, right) =>
        left.kind === "preview-annotation" && right.kind !== "preview-annotation"
          ? -1
          : right.kind === "preview-annotation" && left.kind !== "preview-annotation"
            ? 1
            : 0,
      );
      for (const candidate of orderedRecords) {
        // Producer ids fold into context ids, so two different excerpts can collide. Only skip
        // when the draft already holds the same payload; a colliding but different record is
        // re-minted under a fresh id so both survive the paste.
        const record = asKnownContextRecord(candidate);
        if (!record) continue;
        const existing = composerContextImportLookupIds(record).flatMap((contextId) => {
          const found = composerContextRecords.get(contextId);
          return found ? [found] : [];
        })[0];
        const existingRecord =
          existing?.kind === "terminal"
            ? terminalContextRecord(existing.record)
            : existing?.kind === "review-comment"
              ? reviewCommentContextRecord(existing.record)
              : existing?.kind === "preview-annotation"
                ? previewAnnotationContextRecord(existing.record)
                : existing?.kind === "thread"
                  ? existing.record
                  : existing
                    ? (uploadedContextRecordFromDraft(existing) ?? undefined)
                    : undefined;
        if (existingRecord && isSameComposerContextPayload(existingRecord, record)) {
          if (record.kind === "preview-annotation" && record.screenshotContextId) {
            skippedDependentAttachmentIds.add(record.screenshotContextId);
          }
          continue;
        }
        const conflicts = existing !== undefined;
        switch (record.kind) {
          case "terminal": {
            const threadId = activeThread?.id ?? activeThreadId;
            if (!threadId) break;
            const imported = terminalContextDraftFromRecord(record, threadId);
            const draft = conflicts ? { ...imported, id: randomUUID() } : imported;
            addComposerDraftTerminalContexts(composerDraftTarget, [draft], {
              appendReference: false,
            });
            rewritten.set(record.contextId, terminalContextReference(draft).contextId);
            break;
          }
          case "review-comment": {
            const imported = reviewCommentFromRecord(record);
            const comment = conflicts ? { ...imported, id: randomUUID() } : imported;
            addComposerDraftReviewComment(composerDraftTarget, comment, {
              appendReference: false,
            });
            rewritten.set(record.contextId, reviewCommentContextId(comment.id));
            break;
          }
          case "element":
          case "preview-annotation": {
            const imported =
              record.kind === "element"
                ? elementContextToPreviewAnnotation(record, randomUUID(), new Date().toISOString())
                : previewAnnotationFromRecord(record);
            const annotation = conflicts ? { ...imported, id: randomUUID() } : imported;
            if (record.kind === "preview-annotation" && record.screenshotContextId) {
              dependentAttachmentLocalIds.set(record.screenshotContextId, annotation.id);
            }
            addComposerDraftPreviewAnnotation(composerDraftTarget, annotation, {
              appendReference: false,
            });
            rewritten.set(record.contextId, previewAnnotationContextId(annotation.id));
            break;
          }
          case "thread": {
            // The agent can only read threads on its own server; a pasted foreign one is dropped.
            if (record.environmentId !== environmentId) break;
            addComposerDraftThreadContexts(composerDraftTarget, [record], {
              appendReference: false,
            });
            rewritten.set(record.contextId, record.contextId);
            break;
          }
          case "image":
          case "file": {
            if (skippedDependentAttachmentIds.has(record.contextId)) break;
            if (sourceEnvironmentId === null && !conflicts) {
              rewritten.set(record.contextId, record.contextId);
              break;
            }
            if (sourceEnvironmentId === null) break;
            const localId = dependentAttachmentLocalIds.get(record.contextId) ?? randomUUID();
            rewritten.set(record.contextId, toKindScopedComposerContextId(record.kind, localId));
            void importAttachmentRecord(record, localId, sourceEnvironmentId);
            break;
          }
          default:
            break;
        }
      }
      return rewritten;
    },
    [
      activeThread,
      activeThreadId,
      addComposerDraftPreviewAnnotation,
      addComposerDraftReviewComment,
      addComposerDraftTerminalContexts,
      addComposerDraftThreadContexts,
      composerContextRecords,
      composerDraftTarget,
      environmentId,
      importAttachmentRecord,
    ],
  );
  const importContextFragment = useCallback(
    (fragment: ComposerContextClipboardFragment): ReadonlyMap<string, string> =>
      importContextRecords(fragment.records, fragment.source.environmentId),
    [importContextRecords],
  );

  // ------------------------------------------------------------------
  // Sync refs back to parent
  // ------------------------------------------------------------------
  useEffect(() => {
    if (isLiteralPendingAnswer) return;
    promptRef.current = prompt;
    setComposerCursor((existing) => clampCollapsedComposerCursor(prompt, existing));
  }, [isLiteralPendingAnswer, prompt, promptRef]);

  useEffect(() => {
    if (composerSubmissionError === null) return;
    const nextError = getComposerPromptLengthValidationMessage(prompt);
    if (nextError !== composerSubmissionError) {
      setComposerSubmissionError(nextError);
    }
  }, [composerSubmissionError, prompt]);

  useEffect(() => {
    setProviderInputSubmissionError(null);
  }, [
    composerPreviewAnnotations,
    composerReviewComments,
    composerTerminalContexts,
    prompt,
    selectedModel,
    selectedPromptEffort,
    selectedProvider,
  ]);

  useEffect(() => {
    composerImagesRef.current = composerImages;
  }, [composerImages, composerImagesRef]);

  useEffect(() => {
    composerFilesRef.current = composerFiles;
  }, [composerFiles, composerFilesRef]);

  useEffect(() => {
    composerTerminalContextsRef.current = composerTerminalContexts;
  }, [composerTerminalContexts, composerTerminalContextsRef]);

  // ------------------------------------------------------------------
  // Composer menu highlight sync
  // ------------------------------------------------------------------
  useEffect(() => {
    if (!composerMenuOpen) {
      setComposerHighlightedItemId(null);
      setComposerHighlightedSearchKey(null);
      return;
    }
    const nextActiveItemId = resolveComposerMenuActiveItemId({
      items: composerMenuItems,
      highlightedItemId: composerHighlightedItemId,
      currentSearchKey: composerMenuSearchKey,
      highlightedSearchKey: composerHighlightedSearchKey,
    });
    setComposerHighlightedItemId((existing) =>
      existing === nextActiveItemId ? existing : nextActiveItemId,
    );
    setComposerHighlightedSearchKey((existing) =>
      existing === composerMenuSearchKey ? existing : composerMenuSearchKey,
    );
  }, [
    composerHighlightedItemId,
    composerHighlightedSearchKey,
    composerMenuItems,
    composerMenuOpen,
    composerMenuSearchKey,
  ]);

  // ------------------------------------------------------------------
  // Reset compositor state on thread/draft change
  // ------------------------------------------------------------------
  useEffect(() => {
    setComposerHighlightedItemId(null);
    setComposerHighlightedSearchKey(null);
    setComposerSubmissionError(null);
    setProviderInputSubmissionError(null);
    const { cursor, trigger } = composerStateAtPromptEnd(promptRef.current, isLiteralPendingAnswer);
    setComposerCursor(cursor);
    resetComposerTrigger(trigger);
    setIsDragOverComposer(false);
    setIsComposerScrollCollapsed(false);
  }, [
    draftId,
    activeThreadId,
    isLiteralPendingAnswer,
    promptRef,
    resetComposerTrigger,
    setIsComposerScrollCollapsed,
  ]);

  // ------------------------------------------------------------------
  // Footer compact layout observation
  // ------------------------------------------------------------------
  useLayoutEffect(() => {
    const composerForm = composerFormRef.current;
    if (!composerForm) return;
    const measureComposerFormWidth = () => composerForm.clientWidth;
    const measureFooterCompactness = () => {
      const composerFormWidth = measureComposerFormWidth();
      const footerCompact = shouldUseCompactComposerFooter(composerFormWidth, {
        hasWideActions: composerFooterHasWideActions,
      });
      const primaryActionsCompact =
        footerCompact &&
        shouldUseCompactComposerPrimaryActions(composerFormWidth, {
          hasWideActions: composerFooterHasWideActions,
        });
      return {
        primaryActionsCompact,
        footerCompact,
      };
    };

    const initialCompactness = measureFooterCompactness();
    setIsComposerPrimaryActionsCompact(initialCompactness.primaryActionsCompact);
    setIsComposerFooterCompact(initialCompactness.footerCompact);
    return observeResize(composerForm, () => {
      const nextCompactness = measureFooterCompactness();
      setIsComposerPrimaryActionsCompact((previous) =>
        previous === nextCompactness.primaryActionsCompact
          ? previous
          : nextCompactness.primaryActionsCompact,
      );
      setIsComposerFooterCompact((previous) =>
        previous === nextCompactness.footerCompact ? previous : nextCompactness.footerCompact,
      );
    });
  }, [
    activeThreadId,
    composerFooterActionLayoutKey,
    composerFooterHasWideActions,
    isComposerCollapsedMobile,
  ]);

  // ------------------------------------------------------------------
  // Image persist effect
  // ------------------------------------------------------------------
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      if (composerImages.length === 0) {
        clearComposerDraftPersistedAttachments(attachmentDraftTarget);
        return;
      }
      const getPersistedAttachmentsForThread = () =>
        getComposerDraft(attachmentDraftTarget)?.persistedAttachments ?? [];
      try {
        const currentPersistedAttachments = getPersistedAttachmentsForThread();
        const existingPersistedById = new Map(
          currentPersistedAttachments.map((attachment) => [attachment.id, attachment]),
        );
        const stagedAttachmentById = new Map<string, PersistedComposerImageAttachment>();
        await Promise.all(
          composerImages.map(async (image) => {
            try {
              const dataUrl = await readFileAsDataUrl(image.file);
              stagedAttachmentById.set(image.id, {
                id: image.id,
                name: image.name,
                mimeType: image.mimeType,
                sizeBytes: image.sizeBytes,
                dataUrl,
                ...(image.source ? { source: image.source } : {}),
              });
            } catch {
              const existingPersisted = existingPersistedById.get(image.id);
              if (existingPersisted) {
                stagedAttachmentById.set(image.id, existingPersisted);
              }
            }
          }),
        );
        const serialized = Array.from(stagedAttachmentById.values());
        if (cancelled) return;
        syncComposerDraftPersistedAttachments(attachmentDraftTarget, serialized);
      } catch {
        const currentImageIds = new Set(composerImages.map((image) => image.id));
        const fallbackPersistedAttachments = getPersistedAttachmentsForThread();
        const fallbackPersistedIds: Array<string> = [];
        for (const attachment of fallbackPersistedAttachments) {
          if (currentImageIds.has(attachment.id)) {
            fallbackPersistedIds.push(attachment.id);
          }
        }
        const fallbackPersistedIdSet = new Set(fallbackPersistedIds);
        const fallbackAttachments = fallbackPersistedAttachments.filter((attachment) =>
          fallbackPersistedIdSet.has(attachment.id),
        );
        if (cancelled) return;
        syncComposerDraftPersistedAttachments(attachmentDraftTarget, fallbackAttachments);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [
    attachmentDraftTarget,
    clearComposerDraftPersistedAttachments,
    composerImages,
    getComposerDraft,
    syncComposerDraftPersistedAttachments,
  ]);

  // ------------------------------------------------------------------
  // Callbacks: prompt change
  // ------------------------------------------------------------------
  const expandComposerForEditorChange = useCallback(() => {
    // Editor changes win over the momentum tail of the active scroll gesture.
    suppressActiveComposerScrollGesture(
      composerScrollGestureRef.current,
      window.performance.now(),
      COMPOSER_SCROLL_GESTURE_RESET_MS,
    );
    setIsComposerScrollCollapsed(false);
  }, [setIsComposerScrollCollapsed]);

  /**
   * Payloads for chips the prompt no longer references. History undo restores the
   * reference text but knows nothing about the draft records behind it, so a delete keeps its
   * payload here and an undo puts it back rather than leaving a dangling chip.
   */
  const removedContextPayloadsRef = useRef<{
    terminals: Map<string, TerminalContextDraft>;
    reviewComments: Map<string, ReviewCommentContext>;
    threads: Map<string, ThreadContextRecord>;
  }>({ terminals: new Map(), reviewComments: new Map(), threads: new Map() });
  const removedAttachmentContextPayloadsRef = useRef<RetainedAttachmentContextPayloads>({
    files: new Map(),
    previewAnnotations: new Map(),
  });

  const onPromptChange = useCallback(
    (
      nextPrompt: string,
      nextCursor: number,
      expandedCursor: number,
      cursorAdjacentToMention: boolean,
      contextIds: string[],
    ) => {
      expandComposerForEditorChange();
      onTypingGuardDraftChange();
      promptRef.current = nextPrompt;
      setPrompt(nextPrompt);
      // Any edit ends browsing, even one later undone by hand: typing a
      // character and deleting it leaves the text equal to the recall, and
      // ArrowDown must move the caret then, not clear the composer.
      if (promptHistoryPositionRef.current?.recalled !== nextPrompt) {
        promptHistoryPositionRef.current = null;
      }
      const referenced = new Set(contextIds);
      const retained = removedContextPayloadsRef.current;

      // An undone delete brings the reference back; restore the payload it points at.
      const liveTerminalIds = new Set<string>(
        composerTerminalContexts.map((context) => terminalContextReference(context).contextId),
      );
      const restoredTerminals = [...referenced].flatMap((contextId) => {
        if (liveTerminalIds.has(contextId)) return [];
        const context = retained.terminals.get(contextId);
        return context ? [context] : [];
      });
      const nextTerminals = [
        ...composerTerminalContexts.filter((context) =>
          referenced.has(terminalContextReference(context).contextId),
        ),
        ...restoredTerminals,
      ];
      for (const context of composerTerminalContexts) {
        const contextId = terminalContextReference(context).contextId;
        if (!referenced.has(contextId)) retained.terminals.set(contextId, context);
      }
      if (
        nextTerminals.length !== composerTerminalContexts.length ||
        restoredTerminals.length > 0
      ) {
        setComposerDraftTerminalContexts(composerDraftTarget, nextTerminals);
      }

      const liveThreadIds = new Set<string>(
        composerThreadContexts.map((record) => record.contextId),
      );
      const restoredThreads = [...referenced].flatMap((contextId) => {
        if (liveThreadIds.has(contextId)) return [];
        const record = retained.threads.get(contextId);
        return record ? [record] : [];
      });
      const nextThreads = [
        ...composerThreadContexts.filter((record) => referenced.has(record.contextId)),
        ...restoredThreads,
      ];
      for (const record of composerThreadContexts) {
        if (!referenced.has(record.contextId)) retained.threads.set(record.contextId, record);
      }
      if (nextThreads.length !== composerThreadContexts.length || restoredThreads.length > 0) {
        setComposerDraftThreadContexts(composerDraftTarget, nextThreads);
      }

      for (const comment of composerReviewComments) {
        const contextId = reviewCommentContextId(comment.id);
        if (!referenced.has(contextId)) {
          retained.reviewComments.set(contextId, comment);
          removeComposerDraftReviewComment(composerDraftTarget, comment.id);
        }
      }
      const liveReviewIds = new Set<string>(
        composerReviewComments.map((comment) => reviewCommentContextId(comment.id)),
      );
      for (const contextId of referenced) {
        if (liveReviewIds.has(contextId)) continue;
        const comment = retained.reviewComments.get(contextId);
        if (comment) {
          addComposerDraftReviewComment(composerDraftTarget, comment, { appendReference: false });
        }
      }

      const attachmentChanges = reconcileAttachmentContextReferences({
        referencedContextIds: referenced,
        files: composerFiles,
        images: composerImages,
        previewAnnotations: composerPreviewAnnotations,
        retained: removedAttachmentContextPayloadsRef.current,
      });
      for (const annotationId of attachmentChanges.annotationIdsToRemove) {
        // Keep the upload queue entry alive: undo restores the image that owns it.
        removeComposerDraftPreviewAnnotation(composerDraftTarget, annotationId);
      }
      for (const restored of attachmentChanges.annotationsToRestore) {
        if (restored.image) addComposerDraftImages(attachmentDraftTarget, [restored.image]);
        addComposerDraftPreviewAnnotation(composerDraftTarget, restored.annotation, {
          appendReference: false,
        });
      }
      for (const fileId of attachmentChanges.filesToRemove) {
        // The retained File and upload are still sendable if the editor restores the chip.
        removeComposerDraftFile(attachmentDraftTarget, fileId);
      }
      if (attachmentChanges.filesToRestore.length > 0) {
        addComposerDraftFiles(attachmentDraftTarget, attachmentChanges.filesToRestore);
      }
      setComposerCursor(nextCursor);
      setComposerTrigger(
        cursorAdjacentToMention ? null : detectComposerTrigger(nextPrompt, expandedCursor),
      );
    },
    [
      expandComposerForEditorChange,
      onTypingGuardDraftChange,
      promptRef,
      setPrompt,
      setComposerTrigger,
      composerDraftTarget,
      composerTerminalContexts,
      setComposerDraftTerminalContexts,
      composerThreadContexts,
      setComposerDraftThreadContexts,
      composerReviewComments,
      composerPreviewAnnotations,
      composerImages,
      composerFiles,
      removeComposerDraftReviewComment,
      removeComposerDraftPreviewAnnotation,
      removeComposerDraftFile,
      addComposerDraftReviewComment,
      addComposerDraftPreviewAnnotation,
      addComposerDraftImages,
      addComposerDraftFiles,
      attachmentDraftTarget,
    ],
  );

  // ------------------------------------------------------------------
  // Callbacks: prompt replacement / menu
  // ------------------------------------------------------------------
  const applyPromptReplacement = useCallback(
    (
      rangeStart: number,
      rangeEnd: number,
      replacement: string,
      options?: {
        expectedText?: string;
        expandedCursorAfterReplace?: number;
        focusEditorAfterReplace?: boolean;
        citationComment?: {
          start: number;
          sourceAnchor: AssistantCitationSourceAnchor;
          insertedSpaces: ComposerCitationCommentRequest["insertedSpaces"];
        };
      },
    ): boolean => {
      const currentText = promptRef.current;
      const safeStart = Math.max(0, Math.min(currentText.length, rangeStart));
      const safeEnd = Math.max(safeStart, Math.min(currentText.length, rangeEnd));
      if (
        options?.expectedText !== undefined &&
        currentText.slice(safeStart, safeEnd) !== options.expectedText
      ) {
        return false;
      }
      const next = replaceTextRange(promptRef.current, rangeStart, rangeEnd, replacement);
      const nextCursor = collapseExpandedComposerCursor(
        next.text,
        options?.expandedCursorAfterReplace ?? next.cursor,
        isLiteralPendingAnswer,
      );
      const nextExpandedCursor = expandCollapsedComposerCursor(
        next.text,
        nextCursor,
        isLiteralPendingAnswer,
      );
      if (options?.citationComment) {
        composerEditorRef.current?.requestCitationComment({
          previousValue: currentText,
          value: next.text,
          citationStart: options.citationComment.start,
          sourceAnchor: options.citationComment.sourceAnchor,
          insertedSpaces: options.citationComment.insertedSpaces,
        });
      }
      promptRef.current = next.text;
      setPrompt(next.text);
      onTypingGuardDraftChange();
      setComposerCursor(nextCursor);
      setComposerTrigger(
        isLiteralPendingAnswer ? null : detectComposerTrigger(next.text, nextExpandedCursor),
      );
      if (options?.focusEditorAfterReplace !== false) {
        window.requestAnimationFrame(() => {
          // Type-to-focus routes only the first key through here; once the
          // controlled update focuses the editor, later keys land natively.
          // Skip the deferred caret placement when the draft has moved on,
          // or it drags the caret back behind what was typed since.
          if (promptRef.current !== next.text) return;
          composerEditorRef.current?.focusAt(nextCursor);
        });
      }
      return true;
    },
    [isLiteralPendingAnswer, onTypingGuardDraftChange, promptRef, setPrompt, setComposerTrigger],
  );

  const readComposerSnapshot = useCallback((): {
    value: string;
    cursor: number;
    expandedCursor: number;
    contextIds: string[];
  } => {
    const editorSnapshot = composerEditorRef.current?.readSnapshot();
    if (editorSnapshot) {
      return editorSnapshot;
    }
    return {
      value: promptRef.current,
      cursor: composerCursor,
      expandedCursor: expandCollapsedComposerCursor(
        promptRef.current,
        composerCursor,
        isLiteralPendingAnswer,
      ),
      contextIds: isLiteralPendingAnswer ? [] : collectInlineContextIds(promptRef.current),
    };
  }, [composerCursor, isLiteralPendingAnswer, promptRef]);

  const resolveActiveComposerTrigger = useCallback((): {
    snapshot: { value: string; cursor: number; expandedCursor: number };
    trigger: ComposerTrigger | null;
  } => {
    const snapshot = readComposerSnapshot();
    return {
      snapshot,
      trigger: isLiteralPendingAnswer
        ? null
        : resolveComposerTrigger(detectComposerTrigger(snapshot.value, snapshot.expandedCursor)),
    };
  }, [isLiteralPendingAnswer, readComposerSnapshot, resolveComposerTrigger]);

  const { onUsageLimitsCommand } = props;
  const onSelectComposerItem = useCallback(
    (item: ComposerCommandItem) => {
      if (composerSelectLockRef.current) return;
      composerSelectLockRef.current = true;
      window.requestAnimationFrame(() => {
        composerSelectLockRef.current = false;
      });
      const { snapshot, trigger } = resolveActiveComposerTrigger();
      if (!trigger) return;
      if (item.type === "skill-folder" || item.type === "skill-folder-back") {
        setOpenSkillFolderId(item.type === "skill-folder" ? item.folder.id : null);
        setComposerHighlightedItemId(null);
        return;
      }
      if (item.type === "subagent") {
        const replacement = `@${item.name} `;
        const replacementRangeEnd = extendReplacementRangeForTrailingSpace(
          snapshot.value,
          trigger.rangeEnd,
          replacement,
        );
        const applied = applyPromptReplacement(
          trigger.rangeStart,
          replacementRangeEnd,
          replacement,
          { expectedText: snapshot.value.slice(trigger.rangeStart, replacementRangeEnd) },
        );
        if (applied) {
          setComposerHighlightedItemId(null);
        }
        return;
      }
      if (item.type === "path") {
        const replacement = `${serializeComposerFileLink(item.path)} `;
        const replacementRangeEnd = extendReplacementRangeForTrailingSpace(
          snapshot.value,
          trigger.rangeEnd,
          replacement,
        );
        const applied = applyPromptReplacement(
          trigger.rangeStart,
          replacementRangeEnd,
          replacement,
          { expectedText: snapshot.value.slice(trigger.rangeStart, replacementRangeEnd) },
        );
        if (applied) {
          setComposerHighlightedItemId(null);
        }
        return;
      }
      if (item.type === "slash-command") {
        if (item.command === "model") {
          const applied = applyPromptReplacement(trigger.rangeStart, trigger.rangeEnd, "", {
            expectedText: snapshot.value.slice(trigger.rangeStart, trigger.rangeEnd),
            focusEditorAfterReplace: false,
          });
          if (applied) {
            setComposerHighlightedItemId(null);
            setIsComposerModelPickerOpen(true);
          }
          return;
        }
        if (item.command === "handoff" || item.command === "compact") {
          const applied = applyPromptReplacement(trigger.rangeStart, trigger.rangeEnd, "", {
            expectedText: snapshot.value.slice(trigger.rangeStart, trigger.rangeEnd),
            focusEditorAfterReplace: false,
          });
          if (applied) {
            setComposerHighlightedItemId(null);
            if (!isSendBusy && !isConnecting) {
              if (item.command === "handoff") onHandoff();
              else onHandoffInPlace();
            }
          }
          return;
        }
        if (!planModeUiEnabled) return;
        void handleInteractionModeChange(item.command === "plan" ? "plan" : "default");
        const applied = applyPromptReplacement(trigger.rangeStart, trigger.rangeEnd, "", {
          expectedText: snapshot.value.slice(trigger.rangeStart, trigger.rangeEnd),
        });
        if (applied) {
          setComposerHighlightedItemId(null);
        }
        return;
      }
      if (item.type === "provider-slash-command") {
        if (item.command.name === USAGE_LIMITS_COMMAND.name && onUsageLimitsCommand) {
          const applied = applyPromptReplacement(trigger.rangeStart, trigger.rangeEnd, "", {
            expectedText: snapshot.value.slice(trigger.rangeStart, trigger.rangeEnd),
            focusEditorAfterReplace: false,
          });
          if (applied) {
            setComposerHighlightedItemId(null);
            onUsageLimitsCommand();
          }
          return;
        }
        if (trigger.rangeStart > 0) {
          // A provider expands a command only at message start, so lead with it.
          const hoisted = applyPromptReplacement(
            0,
            trigger.rangeEnd,
            hoistCommandToPromptStart(
              snapshot.value,
              item.command.name,
              trigger.rangeStart,
              selectedProviderSkills.some((skill) => skill.name === item.command.name),
            ),
            { expectedText: snapshot.value.slice(0, trigger.rangeEnd) },
          );
          if (hoisted) {
            setComposerHighlightedItemId(null);
          }
          return;
        }
        const replacement = `/${item.command.name} `;
        const replacementRangeEnd = extendReplacementRangeForTrailingSpace(
          snapshot.value,
          trigger.rangeEnd,
          replacement,
        );
        const applied = applyPromptReplacement(
          trigger.rangeStart,
          replacementRangeEnd,
          replacement,
          { expectedText: snapshot.value.slice(trigger.rangeStart, replacementRangeEnd) },
        );
        if (applied) {
          setComposerHighlightedItemId(null);
        }
        return;
      }
      if (item.type === "skill") {
        markSkillUsed(item.skill.name);
        const replacement = `$${item.skill.name} `;
        const replacementRangeEnd = extendReplacementRangeForTrailingSpace(
          snapshot.value,
          trigger.rangeEnd,
          replacement,
        );
        const applied = applyPromptReplacement(
          trigger.rangeStart,
          replacementRangeEnd,
          replacement,
          { expectedText: snapshot.value.slice(trigger.rangeStart, replacementRangeEnd) },
        );
        if (applied) {
          setComposerHighlightedItemId(null);
        }
        return;
      }
      if (item.type === "pull-request") {
        if (
          trigger.kind !== "pull-request" ||
          !composerMenuItemsRef.current.some((candidate) => candidate.id === item.id)
        ) {
          return;
        }
        const comment = buildPullRequestReferenceContext(item.pullRequest);
        const replacement = `${formatInlineContextReference(
          reviewCommentContextReference(comment),
        )} `;
        const replacementRangeEnd = extendReplacementRangeForTrailingSpace(
          snapshot.value,
          trigger.rangeEnd,
          replacement,
        );
        const applied = applyPromptReplacement(
          trigger.rangeStart,
          replacementRangeEnd,
          replacement,
          { expectedText: snapshot.value.slice(trigger.rangeStart, replacementRangeEnd) },
        );
        if (applied) {
          addComposerDraftReviewComment(composerDraftTarget, comment, {
            appendReference: false,
          });
          setComposerHighlightedItemId(null);
        }
        return;
      }
      if (item.type === "thread") {
        if (trigger.kind !== "path") return;
        const shell = readThreadShell(item.thread);
        if (!shell) return;
        const record = threadContextRecord(item.thread, shell.title);
        const replacement = `${formatInlineContextReference(threadContextReference(record))} `;
        const replacementRangeEnd = extendReplacementRangeForTrailingSpace(
          snapshot.value,
          trigger.rangeEnd,
          replacement,
        );
        const applied = applyPromptReplacement(
          trigger.rangeStart,
          replacementRangeEnd,
          replacement,
          { expectedText: snapshot.value.slice(trigger.rangeStart, replacementRangeEnd) },
        );
        if (applied) {
          addComposerDraftThreadContexts(composerDraftTarget, [record], {
            appendReference: false,
          });
          setComposerHighlightedItemId(null);
        }
        return;
      }
    },
    [
      addComposerDraftReviewComment,
      addComposerDraftThreadContexts,
      applyPromptReplacement,
      composerDraftTarget,
      handleInteractionModeChange,
      isConnecting,
      isSendBusy,
      onHandoff,
      onHandoffInPlace,
      planModeUiEnabled,
      onUsageLimitsCommand,
      markSkillUsed,
      resolveActiveComposerTrigger,
      selectedProviderSkills,
    ],
  );

  const onComposerMenuItemHighlighted = useCallback(
    (itemId: string | null) => {
      setComposerHighlightedItemId(itemId);
      setComposerHighlightedSearchKey(composerMenuSearchKey);
    },
    [composerMenuSearchKey],
  );

  const nudgeComposerMenuHighlight = useCallback(
    (key: "ArrowDown" | "ArrowUp") => {
      if (composerMenuItems.length === 0) return;
      const highlightedIndex = composerMenuItems.findIndex(
        (item) => item.id === composerHighlightedItemId,
      );
      const normalizedIndex =
        highlightedIndex >= 0 ? highlightedIndex : key === "ArrowDown" ? -1 : 0;
      const offset = key === "ArrowDown" ? 1 : -1;
      const nextIndex =
        (normalizedIndex + offset + composerMenuItems.length) % composerMenuItems.length;
      const nextItem = composerMenuItems[nextIndex];
      setComposerHighlightedItemId(nextItem?.id ?? null);
    },
    [composerHighlightedItemId, composerMenuItems],
  );

  const blurMobileComposerAfterSend = useCallback(() => {
    if (!isMobileViewport) return;
    if (composerBlurFrameRef.current !== null) {
      window.cancelAnimationFrame(composerBlurFrameRef.current);
      composerBlurFrameRef.current = null;
    }
    const activeElement = view.document.activeElement;
    if (activeElement instanceof HTMLElement) {
      activeElement.blur();
    }
    setIsComposerFocused(false);
  }, [isMobileViewport, setIsComposerFocused, view]);

  const shouldBlurMobileComposerOnSubmit = useCallback(() => {
    if (!isMobileViewport) return false;
    if (
      isSendBusy ||
      isSendDisabled ||
      isConnecting ||
      noProviderAvailable ||
      environmentUnavailable !== null ||
      phase === "running"
    ) {
      return false;
    }

    return showPlanFollowUpPrompt || composerSendState.hasSendableContent;
  }, [
    composerSendState.hasSendableContent,
    environmentUnavailable,
    isConnecting,
    isMobileViewport,
    isSendBusy,
    isSendDisabled,
    noProviderAvailable,
    phase,
    showPlanFollowUpPrompt,
  ]);

  const submitComposer = useCallback(
    (
      event?: { preventDefault: () => void },
      dispatchMode?: ComposerDispatchMode,
      submissionIntent?: ComposerSubmissionIntent,
    ) => {
      const blocked = getBlockedSendNotice({
        noProviderAvailable,
        showProviderUnavailable,
        sendDisabledReason,
        providerSendBlockReason,
      });
      if (blocked) {
        event?.preventDefault();
        toastManager.add({
          id: "composer-send-blocked",
          type: "warning",
          title: blocked.title,
          description: blocked.description,
          ...(blocked.offerAccountSettings
            ? {
                actionProps: {
                  children: "Open AI account settings",
                  onClick: () => onOpenProviderSetup(providerSetupInstanceId),
                },
              }
            : {}),
        });
        return;
      }
      if (!readEnvironmentScope(environmentId, AuthOrchestrationOperateScope)) {
        event?.preventDefault();
        return;
      }
      // A send while a pasted image is still compressing would strand that
      // image: the turn snapshot wouldn't include it, and it would surface
      // in the *next* draft instead. Only oversized images hit this — small
      // files clear the pending counter within a microtask.
      if (
        activeThreadId &&
        (pendingImageCompressionsRef.current.get(attachmentTargetKey) ?? 0) > 0
      ) {
        event?.preventDefault();
        toastManager.add({
          type: "info",
          title: "The pasted image is not ready yet.",
          description: "Wait for the small preview to show. Then send the message again.",
        });
        return;
      }
      // A pasted chip's bytes arrive over the network, so the same hazard applies for longer:
      // sending now would snapshot a chip with no attachment behind it.
      if (pendingDraftWork.has(attachmentTargetKey)) {
        event?.preventDefault();
        toastManager.add({
          type: "info",
          title: "The pasted file is not ready yet.",
          description: "Wait for the file tag to finish. Then send the message again.",
        });
        return;
      }
      const submission = submitComposerDraft({
        prompt: promptRef.current,
        submissionTarget: "provider-turn",
        event,
        onSend: (sendEvent) => {
          // ChatView reports its final composed-input preflight through the
          // composer handle before its first asynchronous send step.
          providerInputRejectedRef.current = false;
          onSend(
            sendEvent,
            dispatchMode ??
              resolveComposerDispatchMode({
                running: phase === "running",
                alternateModifier: false,
                activeTurnDefault: followUpBehavior,
              }),
            submissionIntent,
          );
          return !providerInputRejectedRef.current;
        },
      });
      setComposerSubmissionError(submission.validationMessage);
      if (!submission.didDispatch) return;
      onTypingGuardSend();
      if (shouldBlurMobileComposerOnSubmit()) {
        blurMobileComposerAfterSend();
      }
    },
    [
      activeThreadId,
      attachmentTargetKey,
      onTypingGuardSend,
      blurMobileComposerAfterSend,
      environmentId,
      noProviderAvailable,
      showProviderUnavailable,
      sendDisabledReason,
      providerSendBlockReason,
      providerSetupInstanceId,
      onOpenProviderSetup,
      onSend,
      followUpBehavior,
      phase,
      promptRef,
      shouldBlurMobileComposerOnSubmit,
    ],
  );
  const sendScheduledRef = useRef(false);
  const handleSubmitMessage = useCallback(
    (event: React.MouseEvent<HTMLButtonElement>) => {
      event.preventDefault();
      if (sendScheduledRef.current) return;
      sendScheduledRef.current = true;
      const dispatchMode = resolveComposerDispatchMode({
        running: phase === "running",
        alternateModifier: event.metaKey || event.ctrlKey,
        activeTurnDefault: followUpBehavior,
      });
      // The send re-renders the whole chat, so the tap paints first and the send runs right after (INP).
      requestAnimationFrame(() =>
        setTimeout(() => {
          sendScheduledRef.current = false;
          submitComposer(event, dispatchMode);
        }),
      );
    },
    [phase, followUpBehavior, submitComposer],
  );
  const submitCitationAndSend = useCallback(() => {
    submitComposer(
      undefined,
      resolveComposerDispatchMode({
        running: phase === "running",
        alternateModifier: false,
        activeTurnDefault: followUpBehavior,
      }),
    );
  }, [phase, followUpBehavior, submitComposer]);
  const compactThreadContext = useCallback(() => {
    if (
      !readEnvironmentScope(environmentId, AuthOrchestrationOperateScope) ||
      compactDisabled ||
      noProviderAvailable ||
      activePendingApproval !== null ||
      pendingUserInputs.length > 0 ||
      phase === "running" ||
      isSendBusy ||
      isConnecting ||
      !activeThreadId
    ) {
      return;
    }
    onCompactContext();
  }, [
    activePendingApproval,
    activeThreadId,
    compactDisabled,
    composerDraftTarget,
    environmentId,
    isConnecting,
    isSendBusy,
    noProviderAvailable,
    onCompactContext,
    pendingUserInputs.length,
    phase,
  ]);
  const staleTokens = useStaleCacheTokens({
    observation: cacheObservation(activeContextWindow),
    usedTokens: activeContextWindow?.usedTokens,
    enabled: compactCommandAvailable,
  });
  const staleCacheBanner = useStaleCacheBanner({
    chatKey: activeThreadId ?? "",
    tokens: staleTokens,
    disabled: compactDisabled || phase === "running" || isSendBusy,
    onCompact: compactThreadContext,
  });
  const expandMobileComposer = useCallback(() => {
    if (composerBlurFrameRef.current !== null) {
      window.cancelAnimationFrame(composerBlurFrameRef.current);
      composerBlurFrameRef.current = null;
    }
    if (mobileComposerExpandFrameRef.current !== null) {
      window.cancelAnimationFrame(mobileComposerExpandFrameRef.current);
    }
    if (mobileComposerExpandReleaseFrameRef.current !== null) {
      window.cancelAnimationFrame(mobileComposerExpandReleaseFrameRef.current);
    }
    mobileComposerExpandInFlightRef.current = true;
    setIsComposerFocused(true);
    mobileComposerExpandFrameRef.current = window.requestAnimationFrame(() => {
      mobileComposerExpandFrameRef.current = null;
      composerEditorRef.current?.focusAtEnd();
      mobileComposerExpandReleaseFrameRef.current = window.requestAnimationFrame(() => {
        mobileComposerExpandReleaseFrameRef.current = null;
        mobileComposerExpandInFlightRef.current = false;
      });
    });
  }, [setIsComposerFocused]);

  // ------------------------------------------------------------------
  // Prompt history (ArrowUp / ArrowDown)
  // ------------------------------------------------------------------
  // Entries are built on the keypress, not per render: the timeline changes
  // on every streamed delta and ArrowUp is rare.
  const promptHistoryMessagesRef = useRef(promptHistoryMessages);
  promptHistoryMessagesRef.current = promptHistoryMessages;

  // The composer persists across threads. A recall from thread A must not
  // be treated as active in thread B, where the text-match fallback could
  // otherwise turn B's own draft into a browsing position.
  const promptHistoryTargetKey = composerTargetKey(composerDraftTarget);
  useEffect(() => {
    promptHistoryPositionRef.current = null;
  }, [promptHistoryTargetKey]);

  const replacePromptFromHistory = useCallback(
    (nextPrompt: string) => {
      promptRef.current = nextPrompt;
      setComposerDraftPrompt(composerDraftTarget, nextPrompt);
      setComposerCursor(collapseExpandedComposerCursor(nextPrompt, nextPrompt.length));
      setComposerTrigger(null);
      setComposerHighlightedItemId(null);
    },
    [composerDraftTarget, promptRef, setComposerDraftPrompt, setComposerTrigger],
  );

  const navigatePromptHistory = useCallback(
    (direction: "backward" | "forward", event: KeyboardEvent): boolean => {
      if (event.shiftKey || event.altKey || event.metaKey || event.ctrlKey || event.isComposing) {
        return false;
      }
      if (pendingUserInputs.length > 0) return false;
      // A composer holding an image, file, picked element, preview
      // annotation, or review comment is not empty. Recalling text into it
      // would send the old prompt with the new context, which is never what
      // ArrowUp meant.
      if (
        composerImagesRef.current.length > 0 ||
        composerFilesRef.current.length > 0 ||
        composerTerminalContextsRef.current.length > 0 ||
        composerPreviewAnnotations.length > 0 ||
        composerReviewComments.length > 0
      ) {
        return false;
      }
      // A typed draft with no active recall can never step, so skip the
      // layout read and the entry build for that common case.
      if (promptHistoryPositionRef.current === null && promptRef.current.length > 0) {
        return false;
      }
      const editor = composerEditorRef.current;
      if (!editor?.isCaretOnVisualEdge(direction === "backward" ? "start" : "end")) {
        return false;
      }
      const step = stepComposerPromptHistory({
        direction,
        entries: buildComposerPromptHistoryEntries(promptHistoryMessagesRef.current),
        position: promptHistoryPositionRef.current,
        currentPrompt: promptRef.current,
      });
      if (!step) return false;
      promptHistoryPositionRef.current = step.position;
      replacePromptFromHistory(step.prompt);
      return true;
    },
    [
      composerTerminalContextsRef,
      composerFilesRef,
      composerImagesRef,
      composerPreviewAnnotations.length,
      composerReviewComments.length,
      pendingUserInputs.length,
      promptRef,
      replacePromptFromHistory,
    ],
  );

  // ------------------------------------------------------------------
  // Callbacks: command key
  // ------------------------------------------------------------------
  const onComposerCommandKey = (key: string, event: KeyboardEvent, isTaskItem = false) => {
    const submissionIntent = composerSubmissionIntentForKey({
      event,
      keybindings,
      isMobileViewport,
      isDraftThread: routeKind === "draft",
      isRunning: phase === "running",
      sendShortcut: settings.sendShortcut,
      prompt: promptRef.current,
    });
    if (key === "Tab" && event.shiftKey && submissionIntent === null) {
      if (!planModeUiEnabled) return false;
      toggleInteractionMode();
      return true;
    }
    const { trigger } = resolveActiveComposerTrigger();
    const menuIsActive =
      !isLiteralPendingAnswer && (composerMenuOpenRef.current || trigger !== null);
    if (key === "Escape") {
      if (!menuIsActive || event.isComposing || event.keyCode === 229) return false;
      dismissComposerTrigger(trigger);
      composerMenuOpenRef.current = false;
      return true;
    }
    if (menuIsActive && (submissionIntent === null || submissionIntent === "foreground")) {
      const currentItems = composerMenuItemsRef.current;
      const selectedItem = activeComposerMenuItemRef.current ?? currentItems[0];
      if (key === "ArrowDown" && currentItems.length > 0) {
        nudgeComposerMenuHighlight("ArrowDown");
        return true;
      }
      if (key === "ArrowUp" && currentItems.length > 0) {
        nudgeComposerMenuHighlight("ArrowUp");
        return true;
      }
      if (event.altKey && event.code === "KeyS" && selectedItem?.type === "skill") {
        skillPrefs.toggleStar(selectedItem.skill.name);
        return true;
      }
      if ((key === "Enter" || key === "Tab") && selectedItem) {
        onSelectComposerItem(selectedItem);
        return true;
      }
    }
    if ((key === "ArrowUp" || key === "ArrowDown") && submissionIntent === null) {
      return navigatePromptHistory(key === "ArrowUp" ? "backward" : "forward", event);
    }
    if (submissionIntent) {
      submitComposer(
        undefined,
        resolveComposerDispatchMode({
          running: phase === "running",
          alternateModifier: submissionIntent === "alternate",
          activeTurnDefault: followUpBehavior,
        }),
        submissionIntent,
      );
      return true;
    }
    // Native task splitting preserves marks and chips on both sides of the caret.
    if (key === "Enter" && isTaskItem) return false;
    if (
      !isLiteralPendingAnswer &&
      !event.isComposing &&
      (key === "Enter" || (key === "Tab" && !event.shiftKey))
    ) {
      const selection = composerEditorRef.current?.readSelectionRange();
      const snapshot = readComposerSnapshot();
      if (selection && selection.start === selection.end && snapshot.value === promptRef.current) {
        const edit =
          key === "Enter"
            ? listContinuationForEnter(snapshot.value, selection.start)
            : listIndentForTab(snapshot.value, selection.start, selection.end);
        if (
          edit &&
          applyPromptReplacement(
            edit.start,
            edit.end,
            edit.replacement,
            key === "Tab"
              ? { expandedCursorAfterReplace: selection.start + edit.replacement.length }
              : undefined,
          )
        ) {
          return true;
        }
      }
    }
    return false;
  };

  // ------------------------------------------------------------------
  // Prompt stash (⌘S)
  // ------------------------------------------------------------------
  // Files remain tied to the environment that owns their uploaded bytes.
  const stashQueue = usePromptStashStore((state) => state.entries);
  const stashEntryToQueue = usePromptStashStore((state) => state.stashEntry);
  const takeStashEntry = usePromptStashStore((state) => state.takeEntry);
  const finalizeStashEntryImages = usePromptStashStore((state) => state.finalizeEntryImages);

  useEffect(() => {
    return () => {
      if (stashPulseTimeoutRef.current !== null) {
        window.clearTimeout(stashPulseTimeoutRef.current);
      }
    };
  }, []);

  /** Briefly highlight the badge so the save registers without a flourish. */
  const pulseStashBadge = useCallback(() => {
    stashPulseKeyRef.current += 1;
    setStashPulse({ key: stashPulseKeyRef.current, active: true });
    if (stashPulseTimeoutRef.current !== null) {
      window.clearTimeout(stashPulseTimeoutRef.current);
    }
    stashPulseTimeoutRef.current = window.setTimeout(() => {
      stashPulseTimeoutRef.current = null;
      setStashPulse((current) => ({ ...current, active: false }));
    }, 1200);
  }, []);

  const restoreStashEntry = useCallback(
    async (menuEntry: PromptStashEntry) => {
      const filesToVerify = menuEntry.files ?? [];
      if (filesToVerify.some((file) => file.environmentId !== environmentId)) {
        toastManager.add({
          type: "error",
          title: "These files belong to another computer",
          description: "Open the saved draft on the computer that has its files.",
        });
        return;
      }
      setIsStashMenuOpen(false);

      // The server sweeps pending uploads after 24 hours, so ask before
      // reattaching. An expired upload restores as a needs-reattach row
      // instead of a reference the next send would fail to verify. Verify
      // BEFORE taking: the take removes the entry from durable storage, and a
      // tab closed during this await must still find it there after reload.
      const verifications = await Promise.all(
        filesToVerify.map((file) =>
          verifyStashedAttachmentUpload({ environmentId, attachmentId: file.attachmentId }),
        ),
      );
      const expiredAttachmentIds = new Set(
        filesToVerify
          .filter((_, index) => verifications[index]?.status === "missing")
          .map((file) => file.attachmentId),
      );

      // A thread switch during the verify await would mix the new thread's
      // prompt with this invocation's captured target. Nothing was taken yet,
      // so abort and leave the entry restorable where the user now is.
      if (
        isRevertingCheckpointRef.current ||
        composerTargetKey(composerDraftTarget) !== composerDraftTargetKeyRef.current
      ) {
        return;
      }

      // The take is also the double-activation guard (click + Enter): the
      // second caller finds the entry gone and stops here.
      const { entry, durable } = takeStashEntry(menuEntry.id);
      if (!entry) return;
      if (!durable) {
        toastManager.add({
          type: "warning",
          title: "The restored draft may show again in saved drafts",
          description:
            "The browser did not save the change. The draft may show again after you reload.",
          data: { hideCopyButton: true },
        });
      }

      const rewrittenContextIds = entry.records
        ? importContextRecords(entry.records, null)
        : new Map<string, string>();
      const restoredPrompt = replaceComposerContextReferences(entry.prompt, (reference) => {
        const contextId = rewrittenContextIds.get(reference.contextId);
        return contextId
          ? formatInlineContextReference({
              ...reference,
              contextId,
              kind: reference.kind === "element" ? "preview-annotation" : reference.kind,
            })
          : reference.source;
      });
      const currentPrompt = promptRef.current;
      // An image-only stash must not append blank lines to whatever is
      // already in the composer.
      const nextPrompt =
        restoredPrompt.length === 0
          ? currentPrompt
          : currentPrompt.trim().length
            ? `${currentPrompt.replace(/\s+$/, "")}\n\n${restoredPrompt}`
            : restoredPrompt;
      let promptChanged = nextPrompt !== currentPrompt;
      if (promptChanged) {
        promptRef.current = nextPrompt;
        setComposerDraftPrompt(composerDraftTarget, nextPrompt);
        setComposerCursor(collapseExpandedComposerCursor(nextPrompt, nextPrompt.length));
        setComposerTrigger(null);
      }

      let unrestoredFileNames: string[] = [];
      const expiredFileNames: string[] = [];
      let restoredFileCount = 0;
      const stashedFiles = entry.files ?? [];
      if (stashedFiles.length > 0) {
        const composerFilesNow = composerFilesRef.current;
        const existingFileIds = new Set(composerFilesNow.map((file) => file.id));
        const retainedUploadIds = new Set(
          composerFilesNow.flatMap((file) =>
            file.uploadedAttachmentId ? [file.uploadedAttachmentId] : [],
          ),
        );
        const existingFileKeys = new Set(composerFilesNow.map(composerFileDedupKey));
        const reattachMarkers = composerFilesNow.filter(composerFileNeedsReattach);
        const restoredMarkerIds = new Set<string>();
        const duplicateFiles: PersistedComposerFileAttachment[] = [];
        const markerReplacements: ComposerFileAttachment[] = [];
        const appendedFiles: ComposerFileAttachment[] = [];
        for (const file of stashedFiles) {
          const expired = expiredAttachmentIds.has(file.attachmentId);
          const key = composerFileDedupKey(file);
          const restored: ComposerFileAttachment = {
            type: "file",
            id: file.id,
            name: file.name,
            mimeType: file.mimeType,
            sizeBytes: file.sizeBytes,
            file: null,
            ...(file.source ? { source: file.source } : {}),
            // An expired upload carries no ids, so it hydrates as a
            // needs-reattach row and the "Attach it again" flow takes over.
            ...(expired
              ? {}
              : { uploadedAttachmentId: file.attachmentId, uploadEnvironmentId: environmentId }),
          };
          if (existingFileIds.has(file.id)) {
            if (!expired && !retainedUploadIds.has(file.attachmentId)) {
              duplicateFiles.push(file);
            }
            continue;
          }
          const reattachMarker = reattachMarkers.find(
            (marker) =>
              !restoredMarkerIds.has(marker.id) && composerFileMatchesReattachMarker(marker, file),
          );
          if (reattachMarker) {
            restoredMarkerIds.add(reattachMarker.id);
            existingFileIds.add(file.id);
            existingFileKeys.add(key);
            if (expired) {
              expiredFileNames.push(file.name);
            } else {
              retainedUploadIds.add(file.attachmentId);
              markerReplacements.push(restored);
            }
            continue;
          }
          if (existingFileKeys.has(key)) {
            if (!expired && !retainedUploadIds.has(file.attachmentId)) {
              duplicateFiles.push(file);
            }
            continue;
          }
          existingFileIds.add(file.id);
          existingFileKeys.add(key);
          if (expired) {
            expiredFileNames.push(file.name);
          } else {
            retainedUploadIds.add(file.attachmentId);
          }
          appendedFiles.push(restored);
        }
        const capacity = Math.max(
          0,
          PROVIDER_SEND_TURN_MAX_ATTACHMENTS -
            composerImagesRef.current.length -
            composerFilesNow.length,
        );
        // Marker replacements reuse their marker's slot; only appended files
        // consume capacity.
        const filesToAppend = appendedFiles.slice(0, capacity);
        const skippedFiles = appendedFiles.slice(capacity);
        unrestoredFileNames = skippedFiles.map((file) => file.name);
        // A non-durable take can resurrect the stash entry after a reload;
        // deleting these uploads would leave it pointing at nothing.
        if (durable) {
          for (const file of duplicateFiles) {
            releasePersistedAttachmentUpload({
              id: file.id,
              environmentId,
              attachmentId: file.attachmentId,
            });
          }
          for (const file of skippedFiles) {
            if (file.uploadedAttachmentId) {
              releasePersistedAttachmentUpload({
                id: file.id,
                environmentId,
                attachmentId: file.uploadedAttachmentId,
              });
            }
          }
        }
        const restoredFiles = [...markerReplacements, ...filesToAppend];
        if (restoredFiles.length > 0) {
          addComposerDraftFiles(composerDraftTarget, restoredFiles, { appendReference: true });
          const restoredFilePrompt = getComposerDraft(composerDraftTarget)?.prompt;
          if (restoredFilePrompt !== undefined && restoredFilePrompt !== promptRef.current) {
            promptRef.current = restoredFilePrompt;
            setComposerCursor(
              collapseExpandedComposerCursor(restoredFilePrompt, restoredFilePrompt.length),
            );
            setComposerTrigger(null);
            promptChanged = true;
          }
          restoredFileCount = filesToAppend.length;
        }
      }

      let unrestoredImageNames: string[] = [];
      if (entry.attachments.length > 0) {
        const existingIds = new Set(composerImagesRef.current.map((image) => image.id));
        // The draft store also dedupes by mimeType+sizeBytes+name, so filter
        // on the same key here. Counting a duplicate against capacity would
        // burn a slot the store then refuses to fill, pushing a genuinely
        // unique image into the overflow list for nothing.
        const existingDedupKeys = new Set(
          composerImagesRef.current.map(
            (image) => `${image.mimeType}\0${image.sizeBytes}\0${image.name}`,
          ),
        );
        const capacity = Math.max(
          0,
          PROVIDER_SEND_TURN_MAX_ATTACHMENTS -
            composerImagesRef.current.length -
            composerFilesRef.current.length -
            restoredFileCount,
        );
        const pending = entry.attachments.filter(
          (attachment) =>
            !existingIds.has(attachment.id) &&
            !existingDedupKeys.has(
              `${attachment.mimeType}\0${attachment.sizeBytes}\0${attachment.name}`,
            ),
        );
        // Anything past the attachment limit cannot be restored. The entry is
        // already out of the queue, so report the overflow by name instead of
        // discarding it silently.
        unrestoredImageNames = pending.slice(capacity).map((attachment) => attachment.name);
        const restoredImages = hydrateImagesFromPersisted(pending.slice(0, capacity));
        if (restoredImages.length > 0) {
          addComposerDraftImages(composerDraftTarget, restoredImages);
        }
      }

      // Deliberately no model/provider restore: the stash exists to carry a
      // prompt across threads and providers, so whatever the composer has
      // selected right now stays selected.

      // Each cause gets its own sentence so "too large" is never blamed for a
      // file that actually failed to decode, or for one the composer simply
      // had no room to take back.
      const missingImageReasons: string[] = [];
      if (entry.droppedImageNames.length > 0) {
        missingImageReasons.push(
          `${entry.droppedImageNames.join(", ")} was too big to keep when you saved the draft.`,
        );
      }
      if (entry.unreadableImageNames && entry.unreadableImageNames.length > 0) {
        missingImageReasons.push(
          `${entry.unreadableImageNames.join(", ")} could not be read when you saved the draft.`,
        );
      }
      if (unrestoredImageNames.length > 0) {
        missingImageReasons.push(
          `${unrestoredImageNames.join(", ")} could not be restored. The message already has ${PROVIDER_SEND_TURN_MAX_ATTACHMENTS} files, which is the limit.`,
        );
      }
      if (unrestoredFileNames.length > 0) {
        missingImageReasons.push(
          `${unrestoredFileNames.join(", ")} could not be restored. The message already has ${PROVIDER_SEND_TURN_MAX_ATTACHMENTS} files, which is the limit.`,
        );
      }
      if (expiredFileNames.length > 0) {
        missingImageReasons.push(
          `${expiredFileNames.join(", ")}: saved drafts keep files for 24 hours. This upload ended. Attach the file again.`,
        );
      }
      if (missingImageReasons.length > 0) {
        toastManager.add({
          type: "warning",
          title: "Some files could not be restored",
          description: missingImageReasons.join(" "),
        });
      }

      // Only yank the caret to the end when text was actually inserted;
      // restoring images alone should leave the user where they were typing.
      if (promptChanged) {
        window.requestAnimationFrame(() => {
          composerEditorRef.current?.focusAtEnd();
        });
      }
    },
    [
      addComposerDraftFiles,
      addComposerDraftImages,
      composerDraftTarget,
      composerFilesRef,
      composerImagesRef,
      environmentId,
      promptRef,
      setComposerDraftPrompt,
      setComposerTrigger,
      takeStashEntry,
      importContextRecords,
    ],
  );

  const deleteStashEntry = useCallback(
    (entry: PromptStashEntry) => {
      const { entry: removed, durable } = takeStashEntry(entry.id);
      if (!stashQueue.some((candidate) => candidate.id !== entry.id)) {
        setIsStashMenuOpen(false);
      }
      if (durable && removed) {
        for (const file of removed.files ?? []) {
          releasePersistedAttachmentUpload({
            id: file.id,
            environmentId: file.environmentId,
            attachmentId: file.attachmentId,
          });
        }
      }
      if (!durable) {
        toastManager.add({
          type: "warning",
          title: "The saved draft may come back",
          description:
            "The browser did not save the delete. The draft may show again after you reload.",
          data: { hideCopyButton: true },
        });
      }
    },
    [stashQueue, takeStashEntry],
  );

  const stashCurrentPrompt = useCallback(async () => {
    // Stashing clears the draft. A pasted attachment still downloading would then land in the
    // emptied composer instead of travelling with the entry it belongs to.
    if (pendingDraftWork.has(attachmentTargetKeyRef.current)) {
      toastManager.add({
        type: "info",
        title: "The pasted file is not ready yet.",
        description: "Wait for the file tag to finish. Then save the draft again.",
      });
      return;
    }
    const prompt = promptRef.current.trim();
    const images = [...composerImagesRef.current];
    const files = [...composerFilesRef.current];
    // Context chips keep their links in the prompt; the payloads behind them travel as
    // records so the restore can resolve every chip.
    const stashedRecords: ComposerContextRecord[] = [
      ...composerTerminalContextsRef.current.map(terminalContextRecord),
      ...composerReviewComments.map(reviewCommentContextRecord),
      ...composerPreviewAnnotations.map((annotation) =>
        previewAnnotationContextRecord(annotation, {
          screenshotContextId: images.some((image) => image.id === annotation.id)
            ? annotation.id
            : undefined,
        }),
      ),
    ];
    if (prompt.length === 0 && images.length === 0 && files.length === 0) {
      const entries = usePromptStashStore.getState().entries;
      const entry = entries.length === 1 ? entries[0] : undefined;
      if (entry && !entry.pendingImageCount) {
        await restoreStashEntry(entry);
      } else {
        setIsStashMenuOpen((open) => !open);
      }
      return;
    }
    const stashedFiles: PersistedComposerFileAttachment[] = [];
    for (const file of files) {
      if (composerFileNeedsReattach(file)) {
        toastManager.add({
          type: "error",
          title: "The draft was not saved",
          description: "Attach the dropped files again, or remove them. Then save.",
        });
        return;
      }
      const upload = readAttachmentUpload(file.id);
      if (upload?.status !== "ready" || upload.environmentId !== environmentId) {
        toastManager.add({
          type: "error",
          title: "Wait for the file uploads to finish. Then save the draft.",
        });
        return;
      }
      stashedFiles.push({
        id: file.id,
        name: file.name,
        mimeType: file.mimeType,
        sizeBytes: file.sizeBytes,
        attachmentId: upload.attachmentId,
        environmentId,
        ...(file.source ? { source: file.source } : {}),
      });
    }
    // A repeat ⌘S on the *same* still-unencoded snapshot would stash it
    // twice. Guard on the snapshot itself rather than a bare boolean: once
    // the composer has been cleared the user can type something genuinely
    // new (or switch threads) while encoding continues, and that deserves its
    // own entry.
    const attachmentKey = images
      .map((image) => `image:${image.id}`)
      .concat(files.map((file) => `file:${file.id}`))
      .join(",");
    const snapshotKey = [String(composerDraftTarget), prompt, attachmentKey].join("\n");
    if (stashInFlightRef.current.has(snapshotKey)) return;
    stashInFlightRef.current.add(snapshotKey);

    const stashTarget = composerDraftTarget;
    const entryId = randomUUID();
    try {
      // Persist the text-only entry *first*, then clear. Ordering matters in
      // both directions: writing before clearing means a crash or closed tab
      // mid-encode still leaves the prompt recoverable, while clearing before
      // the async image work means edits typed during encoding are not wiped.
      // Images are appended to the stored entry as they finish encoding.
      const { evicted, written, durable } = stashEntryToQueue({
        id: entryId,
        createdAt: new Date().toISOString(),
        prompt,
        attachments: [],
        ...(stashedFiles.length > 0 ? { files: stashedFiles } : {}),
        droppedImageNames: [],
        unreadableImageNames: [],
        pendingImageCount: images.length,
        ...(stashedRecords.length > 0 ? { records: stashedRecords } : {}),
      });

      // Clearing the composer is only safe once the write actually landed.
      // If it was rejected (quota) the store has already rolled itself back,
      // so leave the composer untouched rather than making it the second
      // casualty of a reload.
      if (!written) {
        toastManager.add({
          type: "error",
          title: "Could not save this draft",
          description: "Your message is still here. Free some browser storage. Then try again.",
          data: { hideCopyButton: true },
        });
        return;
      }
      // Written but only into the in-memory fallback (localStorage blocked):
      // the entry is visible and restorable this session, so proceed with the
      // clear, but say it won't survive a reload.
      if (!durable) {
        toastManager.add({
          type: "warning",
          title: "This saved draft is lost if you reload",
          description:
            "The browser cannot save it. Leonidas keeps the draft only until you close or reload the page.",
          data: { hideCopyButton: true },
        });
      }

      // Everything the entry carries leaves the draft with it.
      promptRef.current = "";
      clearComposerDraftPromptAndImages(stashTarget);
      clearComposerDraftTerminalContexts(stashTarget);
      for (const comment of composerReviewComments) {
        removeComposerDraftReviewComment(stashTarget, comment.id);
      }
      for (const annotation of composerPreviewAnnotations) {
        releaseAttachmentUpload(annotation.id);
        removeComposerDraftPreviewAnnotation(stashTarget, annotation.id);
      }
      setComposerDraftPrompt(stashTarget, "");
      for (const image of images) {
        releaseAttachmentUpload(image.id);
      }
      setComposerCursor(0);
      setComposerTrigger(null);
      pulseStashBadge();

      if (evicted) {
        for (const file of evicted.files ?? []) {
          releasePersistedAttachmentUpload({
            id: file.id,
            environmentId: file.environmentId,
            attachmentId: file.attachmentId,
          });
        }
        toastManager.add({
          type: "warning",
          title: "Oldest saved draft removed",
          description: `You can keep ${MAX_STASH_ENTRIES} saved drafts. Leonidas removed the oldest one to make room.`,
          data: { hideCopyButton: true },
        });
      }

      // Images are re-encoded for the stash rather than stored verbatim: the
      // composer allows up to 10MB per image, but localStorage gives the whole
      // origin ~5MB. Only the stashed copy shrinks; the live attachment (and
      // anything sent without stashing) keeps the original file.
      const candidateAttachments: PersistedComposerImageAttachment[] = [];
      const oversizedImageNames: string[] = [];
      const unreadableImageNames: string[] = [];
      for (const image of images) {
        const result = await compressImageForStash(image.file);
        if (!result.ok) {
          // "too large" and "could not be read" are distinct outcomes; the
          // menu and restore toast report them separately.
          (result.reason === "too-large" ? oversizedImageNames : unreadableImageNames).push(
            image.name,
          );
          continue;
        }
        candidateAttachments.push({
          id: image.id,
          name: image.name,
          mimeType: result.image.mimeType,
          sizeBytes: result.image.sizeBytes,
          dataUrl: result.image.dataUrl,
          ...(image.source
            ? { source: resizeSnapShotSource(image.source, result.image.imageSize) }
            : {}),
        });
      }
      const { kept, droppedNames } = partitionStashAttachments(candidateAttachments);

      const { attached, durable: imagesDurable } = finalizeStashEntryImages(entryId, {
        attachments: kept,
        droppedImageNames: [...oversizedImageNames, ...droppedNames],
        unreadableImageNames,
      });
      if (attached) {
        // The second phase can be rejected on its own: the text-only entry
        // fit, but adding image payloads pushed past the quota. Disk would
        // then still hold the phase-one entry with pendingImageCount set,
        // which reads as an orphan after reload — so say so now. Gated on the
        // entry write having been durable: on the in-memory fallback nothing
        // is ever durable, and the session-only warning already covered it.
        if (!imagesDurable && durable && images.length > 0) {
          toastManager.add({
            type: "warning",
            title: "The images in the saved draft were not saved",
            description:
              "The draft is saved, but the browser did not save its images. The images are gone if you reload.",
            data: { hideCopyButton: true },
          });
        }
      } else if (kept.length > 0) {
        // The entry was restored or deleted before its images finished
        // encoding, so they have nowhere to land. Say so rather than letting
        // them evaporate.
        toastManager.add({
          type: "warning",
          title: "The saved images did not attach",
          description: `The draft changed before ${kept.length === 1 ? "the image" : "the images"} finished saving. Attach again if needed.`,
          data: { hideCopyButton: true },
        });
      }
    } finally {
      // Must clear on every path: a throw that left this set would wedge this
      // snapshot's ⌘S until the composer remounts.
      stashInFlightRef.current.delete(snapshotKey);
    }
  }, [
    clearComposerDraftPromptAndImages,
    clearComposerDraftTerminalContexts,
    setComposerDraftPrompt,
    setComposerTrigger,
    composerDraftTarget,
    composerFilesRef,
    composerImagesRef,
    composerTerminalContextsRef,
    composerReviewComments,
    composerPreviewAnnotations,
    removeComposerDraftReviewComment,
    removeComposerDraftPreviewAnnotation,
    environmentId,
    finalizeStashEntryImages,
    promptRef,
    pulseStashBadge,
    restoreStashEntry,
    stashEntryToQueue,
  ]);

  const toggleStashMenu = useCallback(() => {
    if (isComposerCollapsedMobile) {
      expandMobileComposer();
      setIsStashMenuOpen(true);
      return;
    }
    setIsStashMenuOpen((open) => !open);
  }, [expandMobileComposer, isComposerCollapsedMobile]);
  const hasBannerItems = props.bannerItems.length > 0 || staleCacheBanner !== null;
  const hasBlockingComposerTopDrawer =
    activePendingApproval !== null || pendingUserInputs.length > 0;
  const showInlineTasksBadge =
    activeTasksProgress !== null &&
    !hasBlockingComposerTopDrawer &&
    (hasBannerItems || showComposerTopDrawer || isComposerCollapsedMobile);
  const inlineTasksBadge = showInlineTasksBadge ? (
    <ComposerTasksBadge placement="inline" progress={activeTasksProgress} />
  ) : null;
  const hasImageAttachmentAttention = standaloneComposerImages.some((image) => {
    const upload = uploadsByImageId[image.id];
    const failedInCurrentEnvironment =
      supportsAttachmentUploads &&
      upload?.status === "failed" &&
      upload.environmentId === environmentId;
    // A failed upload remains actionable in the expanded attachment tray, but
    // its collapsed thumbnail is enough to signal that the draft has images.
    return nonPersistedComposerImageIdSet.has(image.id) && !failedInCurrentEnvironment;
  });
  // Banners and the tasks badge dock above the surface rather than inside
  // it, so they do not hold the composer open; only surface-internal chrome
  // does.
  const composerHasExpandedChrome =
    showComposerTopDrawer ||
    isPendingUserInputMerged ||
    composerMenuOpen ||
    isStashMenuOpen ||
    isDragOverComposer ||
    isPreparingWorktree ||
    showProviderUnavailable ||
    projectSelectionRequired ||
    environmentUnavailable !== null ||
    composerSubmissionError !== null ||
    providerInputSubmissionError !== null ||
    hasImageAttachmentAttention;
  const isComposerResting = shouldUseRestingComposerLayout({
    isExistingThread: routeKind === "server" && activeThreadId !== null,
    isMobileViewport,
    isScrollCollapsed: isComposerScrollCollapsed,
    hasExpandedChrome: composerHasExpandedChrome,
    hasMultilinePrompt,
    timelineOverflows,
  });
  const isComposerDraftCompacted = shouldCompactLongComposerDraft({
    isExistingThread: routeKind === "server" && activeThreadId !== null,
    isMobileViewport,
    isScrollCollapsed: isComposerScrollCollapsed,
    hasExpandedChrome: composerHasExpandedChrome,
    hasMultilinePrompt,
    timelineOverflows,
  });
  if (isWritingFullScreen && prompt.length === 0) setIsWritingFullScreen(false);
  const showExpandWriting =
    isMobileViewport &&
    (isWritingFullScreen || prompt.length > 200 || prompt.split("\n").length > 5);
  const promptDraftStats = useMemo(
    () => (isComposerResting || prompt.length === 0 ? null : computePromptDraftStats(prompt)),
    [isComposerResting, prompt],
  );
  const expandedComposerImages = isComposerResting
    ? standaloneComposerImages.filter((image) => pendingSnapShotIdSet.has(image.id))
    : standaloneComposerImages;
  // Keep collapsed controls inside the input when workspace context is hidden.
  const composerControlsCollapsed = isComposerResting || isComposerCollapsedMobile;
  // The short bar keeps its controls beside Send, so none of them moves when the box rests.
  const showInlineRestingControls =
    optionsRow === null && composerControlsCollapsed && restingControlsHost === null;
  const composerControlsVisibleInStrip =
    composerControlsCollapsed && restingControlsHost !== null && restingControlsVisible;
  const composerControlsHidden =
    optionsRow === null && composerControlsCollapsed && !restingControlsVisible;
  if (composerControlsHidden && isComposerModelPickerOpen) {
    setIsComposerModelPickerOpen(false);
  }
  useLayoutEffect(() => {
    onRestingControlsVisibilityChange(composerControlsVisibleInStrip);
  }, [composerControlsVisibleInStrip, onRestingControlsVisibilityChange]);
  // A compacted draft shrinks the box too, so it must hold the timeline inset. If the inset
  // followed, a barely scrollable chat would stop overflowing, expand the box, and repeat.
  useLayoutEffect(() => {
    onRestingChange(isComposerResting || isComposerDraftCompacted);
  }, [isComposerResting, isComposerDraftCompacted, onRestingChange]);
  // The resting footer floats over the prompt row, so the row reserves its
  // measured width. Wide actions like the compact-before-send chip vary too much for a fixed inset.
  const [restingActionsElement, setRestingActionsElement] = useState<HTMLDivElement | null>(null);
  const [restingActionsWidth, setRestingActionsWidth] = useState<number | null>(null);
  useLayoutEffect(() => {
    if (!isComposerResting || !restingActionsElement) return;
    const measure = () => setRestingActionsWidth(restingActionsElement.offsetWidth);
    measure();
    return observeResize(restingActionsElement, measure);
  }, [isComposerResting, restingActionsElement]);
  const restingImagePreviewCounts = getRestingComposerImagePreviewCounts(
    standaloneComposerImages.length,
  );
  const restingComposerImages = standaloneComposerImages.slice(
    0,
    restingImagePreviewCounts.visibleCount,
  );
  const collapsedComposerImagePreviews =
    restingComposerImages.length > 0 ? (
      <div
        data-chat-composer-resting-images="true"
        className="flex shrink-0 items-center gap-1 ps-1"
      >
        {restingComposerImages.map((image) => (
          <button
            key={image.id}
            type="button"
            className="relative size-7 shrink-0 cursor-zoom-in overflow-hidden rounded-md border border-border/70 bg-muted/60"
            aria-label={`Preview ${image.name}`}
            onPointerDown={(event) => event.preventDefault()}
            onClick={() => {
              const preview = buildExpandedImagePreview(composerImages, image.id);
              if (preview) onExpandImage(preview);
            }}
          >
            {image.previewUrl ? (
              <ComposerImageThumbnail
                file={image.file}
                alt=""
                className="size-full object-cover"
                fallback={
                  <PierreEntryIcon
                    pathValue={image.name}
                    kind="file"
                    theme={resolvedTheme}
                    className="m-auto size-3.5"
                  />
                }
              />
            ) : (
              <PierreEntryIcon
                pathValue={image.name}
                kind="file"
                theme={resolvedTheme}
                className="m-auto size-3.5"
              />
            )}
          </button>
        ))}
        {restingImagePreviewCounts.overflowCount > 0 ? (
          <button
            type="button"
            className="flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-md border border-border/70 bg-muted/60 font-medium text-secondary-label text-xs tabular-nums outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background"
            aria-label={`Show ${String(restingImagePreviewCounts.overflowCount)} more image attachments`}
            onPointerDown={(event) => event.preventDefault()}
            onClick={() => {
              if (isComposerCollapsedMobile) {
                expandMobileComposer();
                return;
              }
              setIsComposerScrollCollapsed(false);
              setIsComposerFocused(true);
              scheduleComposerFocus();
            }}
          >
            +{restingImagePreviewCounts.overflowCount}
          </button>
        ) : null}
      </div>
    ) : null;
  const { active: panelAnimationsActive, durationMs: panelAnimationDurationMs } =
    usePanelAnimationSettings();
  const composerMainSurfaceRef = useComposerRestingTransition(
    composerControlsCollapsed,
    isComposerResting,
    restingComposerControlsRef,
    onComposerOverlayHeightChange,
    panelAnimationsActive,
    panelAnimationDurationMs,
  );
  const canTrackComposerScrollGesture =
    routeKind === "server" && activeThreadId !== null && !isMobileViewport;
  const canScrollCollapseComposer =
    canTrackComposerScrollGesture &&
    settings.composerCollapseOnScroll &&
    !composerHasExpandedChrome &&
    !showInlineTasksBadge;
  // Scrolling only has something to collapse while the composer is expanded,
  // focused or not, so the wheel handler keys off the resting state rather
  // than editor focus.
  composerScrollCollapseEligibleRef.current =
    canScrollCollapseComposer && !isComposerResting && !isComposerDraftCompacted;

  useEffect(() => {
    if (!canScrollCollapseComposer) {
      setIsComposerScrollCollapsed(false);
    }
  }, [canScrollCollapseComposer, setIsComposerScrollCollapsed]);

  // Returning to the window re-fires focus on the element that already held
  // it. That focus arrives after the window's own event, so a window focus
  // marks the frame in which it should be ignored by the form's capture.
  useEffect(() => {
    if (!isComposerScrollCollapsed) return;
    let frame: number | null = null;
    const onWindowFocus = () => {
      windowRefocusInFlightRef.current = true;
      if (frame !== null) window.cancelAnimationFrame(frame);
      frame = window.requestAnimationFrame(() => {
        frame = null;
        windowRefocusInFlightRef.current = false;
      });
    };
    view.addEventListener("focus", onWindowFocus);
    return () => {
      view.removeEventListener("focus", onWindowFocus);
      if (frame !== null) window.cancelAnimationFrame(frame);
      windowRefocusInFlightRef.current = false;
    };
  }, [isComposerScrollCollapsed, view]);

  useEffect(() => {
    if (!canTrackComposerScrollGesture) return;

    const finishScrollGesture = () => {
      if (composerScrollCollapseTimeoutRef.current !== null) {
        window.clearTimeout(composerScrollCollapseTimeoutRef.current);
      }
      composerScrollCollapseTimeoutRef.current = null;
      resetComposerScrollGesture(composerScrollGestureRef.current);
    };
    const handleTimelineWheel = (event: WheelEvent) => {
      if (event.ctrlKey || !isElementOfAnyWindow(event.target)) {
        return;
      }

      const scrollNode = getTimelineScrollableNode();
      if (!scrollNode) return;
      const targetsTimeline = isTimelineScrollTarget(event.target, scrollNode, event.deltaY);
      if (
        !scrollNode.contains(event.target) &&
        !composerScrollGestureRef.current.collapseSuppressed
      )
        return;

      if (composerScrollCollapseTimeoutRef.current !== null) {
        window.clearTimeout(composerScrollCollapseTimeoutRef.current);
      }
      composerScrollCollapseTimeoutRef.current = window.setTimeout(
        finishScrollGesture,
        COMPOSER_SCROLL_GESTURE_RESET_MS,
      );

      const canScrollInGestureDirection =
        targetsTimeline &&
        (event.deltaY < 0
          ? scrollNode.scrollTop > 0
          : scrollNode.scrollTop < scrollNode.scrollHeight - scrollNode.clientHeight);
      const deltaPx =
        Math.abs(event.deltaY) *
        (event.deltaMode === WheelEvent.DOM_DELTA_LINE
          ? 16
          : event.deltaMode === WheelEvent.DOM_DELTA_PAGE
            ? scrollNode.clientHeight
            : 1);
      const shouldCollapse = recordComposerScrollGestureEvent(composerScrollGestureRef.current, {
        now: window.performance.now(),
        deltaPx,
        collapseThresholdPx: COMPOSER_SCROLL_COLLAPSE_THRESHOLD_PX,
        collapseEligible: targetsTimeline && composerScrollCollapseEligibleRef.current,
        canScrollInGestureDirection,
        scrollsTowardLogicalEnd: event.deltaY > 0 && isTimelineAtLogicalEnd(),
        distanceFromEndPx:
          scrollNode.scrollHeight -
          scrollNode.clientHeight -
          scrollNode.scrollTop -
          Math.sign(event.deltaY) * deltaPx,
      });
      if (!shouldCollapse) {
        return;
      }

      setIsComposerScrollCollapsed(true);
    };

    view.document.addEventListener("wheel", handleTimelineWheel, { capture: true, passive: true });
    return () => {
      view.document.removeEventListener("wheel", handleTimelineWheel, true);
      finishScrollGesture();
    };
  }, [
    activeThreadId,
    canTrackComposerScrollGesture,
    view,
    getTimelineScrollableNode,
    isTimelineAtLogicalEnd,
    setIsComposerScrollCollapsed,
  ]);

  // On the new chat screen the settings (permission, reply style) sit under the card, not in the bar.
  const settingsHost = showProviderUnavailable ? null : settingsControlsHost;
  // On a phone each control is its own cell of the options row.
  const optionsRowCells = optionsRow && isMobileViewport ? "contents" : undefined;
  const controlSize = composerControlsCollapsed || settingsHost ? "xs" : "sm";
  // The phone settings sheet has room for every control, so none folds away there.
  const restingHiddenBlockCount =
    settingsHost || isMobileViewport
      ? 0
      : composerControlsCollapsed
        ? restingControlsHiddenBlockCount
        : expandedControlsLayout.hiddenBlockCount;
  const iconOnlyBlockCount =
    settingsHost || isMobileViewport
      ? 0
      : composerControlsCollapsed
        ? restingControlsIconOnlyBlockCount
        : expandedControlsLayout.iconOnlyBlockCount;
  const restingBlockDefs = [
    {
      id: "mode",
      content: (
        <ComposerFooterModeControls
          showInteractionModeToggle={planModeUiEnabled}
          interactionMode={interactionMode}
          runtimeMode={compatibleRuntimeMode}
          runtimeModeOptions={compatibleRuntimeModeOptions}
          size={controlSize}
          inOptionsRow={optionsRow !== null}
          hidden={composerControlsHidden || restingHiddenBlockCount > 0}
          onToggleInteractionMode={toggleInteractionMode}
          onRuntimeModeChange={handleRuntimeModeChange}
        />
      ),
    },
    {
      // Last, so it is the first to hide when the bar runs out of room.
      id: "replyStyle",
      content: (
        <ComposerReplyStyleControl
          threadRef={routeThreadRef}
          serverValue={activeThreadShell?.replyStyle}
          environmentId={routeThreadRef.environmentId}
          projectId={savedItemsProjectId}
          cwd={gitCwd}
          size="xs"
          inOptionsRow={optionsRow !== null}
        />
      ),
    },
  ];
  const hiddenRestingBlockIds = restingBlockDefs
    .slice(restingBlockDefs.length - restingHiddenBlockCount)
    .map((def) => def.id);
  const onToggleModel = useStableCallback((instanceId: ProviderInstanceId, model: string) => {
    const current = multipleModelSelections ?? [selectedModelSelection];
    const matchesModel = (selection: ModelSelection) => {
      if (selection.instanceId !== instanceId) return false;
      const entry = providerInstanceEntries.find(
        (entry) => entry.instanceId === selection.instanceId,
      );
      const resolvedModel = resolveModelPickerSelectedModel({
        driverKind: entry?.driverKind,
        model: selection.model,
        options: modelOptionsByInstance.get(selection.instanceId) ?? [],
      });
      return (resolvedModel?.slug ?? selection.model) === model;
    };
    const exists = current.some(matchesModel);
    const next = exists
      ? current.filter((selection) => !matchesModel(selection))
      : [...current, createModelSelection(instanceId, model)];
    if (next.length > 1) {
      cacheWarning.run(
        exists
          ? null
          : withSwitchCost(
              cacheActionImpact(
                activeThreadModelSelection,
                { instanceId, model, options: activeThreadModelSelection?.options },
                (activeContextWindow?.cachedInputTokens ?? 0) > 0,
              ),
              switchCostTo(instanceId, model),
            ),
        () => setMultipleModelSelections(next),
      );
    } else {
      setMultipleModelSelections(null);
      const remaining = next[0] ?? selectedModelSelection;
      onProviderModelSelect(remaining.instanceId, remaining.model, {
        focusComposer: false,
      });
    }
  });
  const onPickModel = useStableCallback((instanceId: ProviderInstanceId, model: string) => {
    setMultipleModelSelections(null);
    onProviderModelSelect(instanceId, model);
  });
  const modelPicker = (
    <ProviderModelPicker
      row={isMobileViewport}
      environmentId={environmentId}
      compact={false}
      isComposerOwned
      chevron={optionsRow !== null}
      reasoningColumn={providerReasoningColumn}
      disabled={providerCatalogPending || isSendBusy}
      {...(routeKind === "draft" && supportsMultipleModels
        ? {
            ...(multipleModelSelections !== null
              ? { selectedModels: multipleModelSelections }
              : {}),
            onToggleModel,
          }
        : {})}
      activeInstanceId={
        providerCatalogPending
          ? (activeThreadModelSelection?.instanceId ?? selectedInstanceId)
          : selectedInstanceId
      }
      model={
        providerCatalogPending
          ? (activeThreadModelSelection?.model ?? selectedModelForPickerWithCustomFallback)
          : selectedModelForPickerWithCustomFallback
      }
      speedIcon={modelTraits.speedIcon}
      effortLabel={optionsRow ? undefined : modelTraits.effortLabel}
      lockedProvider={lockedProvider}
      lockedContinuationGroupKey={lockedContinuationGroupKey}
      instanceEntries={providerInstanceEntries}
      keybindings={keybindings}
      modelOptionsByInstance={modelOptionsByInstance}
      size={composerControlsCollapsed && !optionsRow ? "xs" : "sm"}
      triggerClassName={cn(
        optionsRow && isComposerResting && "@max-[640px]/composer-surface:hidden",
        // Phone width: icon only, so the model name never cuts to one letter.
        "@max-[400px]/composer-surface:[&_[data-chat-provider-model-picker-label]]:w-0 @max-[400px]/composer-surface:[&_[data-chat-provider-model-picker-label]]:flex-none",
        optionsRow
          ? "min-w-13"
          : composerControlsCollapsed
            ? cn(
                "min-w-13 shrink text-xs!",
                !showInlineRestingControls &&
                  "@max-[640px]/composer-surface:[&_[data-chat-provider-model-picker-label]]:w-0 @max-[640px]/composer-surface:[&_[data-chat-provider-model-picker-label]]:flex-none",
              )
            : "-ms-2.5 min-w-13",
      )}
      terminalOpen={terminalOpen}
      open={isComposerModelPickerOpen}
      instanceIndicatorBackground={
        composerControlsCollapsed
          ? "color-mix(in srgb, var(--chat-composer-glass-surface) var(--glass-opacity), transparent)"
          : "var(--contrast-input)"
      }
      {...(ultrathinkPickerIconClassName || composerControlsCollapsed
        ? {
            activeProviderIconClassName: cn(
              ultrathinkPickerIconClassName,
              composerControlsCollapsed &&
                "fill-muted-foreground/70! text-muted-foreground/70! [&_path]:fill-muted-foreground/70! [&_rect]:fill-muted-foreground/70! [&_[data-icon-detail]]:fill-transparent!",
            ),
          }
        : {})}
      onOpenChange={setIsComposerModelPickerOpen}
      getModelDisabledReason={getModelDisabledReason}
      onInstanceModelChange={onPickModel}
      onOpenProviderSetup={onOpenProviderSetup}
    />
  );
  const effortControl =
    optionsRow && traitPersistenceTarget && multipleModelSelections === null ? (
      <TraitsMenu
        traits={modelTraits}
        instanceId={selectedInstanceId}
        {...traitPersistenceTarget}
        model={selectedModel}
        onPromptChange={setPromptFromTraits}
        isComposerOwned
        disabled={providerCatalogPending || isSendBusy}
        triggerClassName={isComposerResting ? "@max-[640px]/composer-surface:hidden" : undefined}
      />
    ) : null;
  const composerControls = showProviderUnavailable ? (
    <ComposerControl
      type="button"
      disabled={!providerSetupInstanceId}
      onClick={() => {
        if (providerSetupInstanceId) {
          onOpenProviderSetup(providerSetupInstanceId);
        }
      }}
      data-chat-provider-unavailable="true"
      className="shrink-0"
    >
      <CircleAlertIcon className="size-4" />
      {providerSetupInstanceId ? "Open AI account settings" : "No AI account is ready"}
    </ComposerControl>
  ) : isMobileViewport ? (
    <>
      <div className="shrink-0 overflow-hidden rounded-xl border border-border py-1">
        {modelPicker}
        {traitPersistenceTarget && !modelTraits.modelIsUnavailable ? (
          <PhoneEffortGrid
            traits={modelTraits}
            instanceId={selectedInstanceId}
            {...traitPersistenceTarget}
            model={selectedModel}
            onPromptChange={setPromptFromTraits}
          />
        ) : null}
        <PhoneAccountRow
          account={
            providerInstanceEntries.find((entry) => entry.instanceId === selectedInstanceId)
              ?.displayName ?? "Default"
          }
          onOpen={() => setIsComposerModelPickerOpen(true)}
        />
      </div>
      {optionsRow ? null : (
        <div className="shrink-0 overflow-hidden rounded-xl border border-border py-1">
          <PhonePermissionRows
            mode={compatibleRuntimeMode}
            options={compatibleRuntimeModeOptions}
            onModeChange={handleRuntimeModeChange}
            interactionMode={interactionMode}
            showPlanToggle={planModeUiEnabled}
            onTogglePlan={toggleInteractionMode}
          />
          <ComposerReplyStyleControl
            row
            threadRef={routeThreadRef}
            serverValue={activeThreadShell?.replyStyle}
            environmentId={routeThreadRef.environmentId}
            projectId={savedItemsProjectId}
            cwd={gitCwd}
          />
        </div>
      )}
    </>
  ) : optionsRow ? (
    <>
      {modelPicker}
      {effortControl}
    </>
  ) : (
    <>
      {composerControlsCollapsed &&
      restingControlsHost !== null &&
      restingControlsHaveLeadingContext ? (
        <ComposerControlSeparator
          size="xs"
          className="@max-[400px]/composer-surface:hidden"
          data-resting-controls-separator="true"
        />
      ) : null}
      {modelPicker}
      {settingsHost ? null : (
        <>
          {restingBlockDefs.map((def, index) => {
            const hidden = index >= restingBlockDefs.length - restingHiddenBlockCount;
            return (
              <div
                key={def.id}
                data-resting-block={def.id}
                data-composer-block-icon-only={
                  index >= restingBlockDefs.length - iconOnlyBlockCount ? "true" : "false"
                }
                aria-hidden={hidden || undefined}
                inert={hidden || undefined}
                className={cn(
                  "flex w-max min-w-max shrink-0 items-center gap-1",
                  hidden && "pointer-events-none invisible absolute",
                  index >= restingBlockDefs.length - iconOnlyBlockCount &&
                    "[&_[data-composer-control-label]]:pointer-events-none [&_[data-composer-control-label]]:invisible [&_[data-composer-control-label]]:absolute [&_[data-composer-control-label]]:w-max [&_[data-composer-control-label]]:max-w-none [&_[data-composer-control-compact-icon]]:[visibility:inherit] [&_[data-composer-control-compact-icon]]:relative",
                )}
              >
                {def.content}
              </div>
            );
          })}
          <div
            data-resting-controls-overflow
            aria-hidden={hiddenRestingBlockIds.length === 0 || undefined}
            inert={hiddenRestingBlockIds.length === 0 || undefined}
            className={cn(
              "min-w-0 shrink-0",
              hiddenRestingBlockIds.length === 0 && "pointer-events-none invisible absolute",
            )}
          >
            <CompactComposerControlsMenu
              interactionMode={interactionMode}
              runtimeMode={compatibleRuntimeMode}
              runtimeModeOptions={compatibleRuntimeModeOptions}
              size={composerControlsCollapsed ? "xs" : "sm"}
              hidden={composerControlsHidden || hiddenRestingBlockIds.length === 0}
              showInteractionModeToggle={
                planModeUiEnabled && hiddenRestingBlockIds.includes("mode")
              }
              onToggleInteractionMode={toggleInteractionMode}
              onRuntimeModeChange={handleRuntimeModeChange}
            />
          </div>
        </>
      )}
    </>
  );
  const showTasksTab =
    !hasBannerItems &&
    !showComposerTopDrawer &&
    !isComposerCollapsedMobile &&
    activeTasksProgress !== null &&
    (activeTasksProgress.totalSteps > 0 || activeTasksProgress.activity !== undefined);
  const activityStackContent = hasBannerItems ? (
    shownSyncPhase ? (
      <ComposerActivityRow phase={shownSyncPhase} />
    ) : !hasBlockingComposerTopDrawer && activeTasksProgress ? (
      <ComposerTasksBadge placement="inline" progress={activeTasksProgress} />
    ) : null
  ) : null;
  const activityStackItem: ComposerBannerStackContent | null = activityStackContent
    ? {
        id: "composer-activity",
        variant: "default",
        priority: "activity",
        content: activityStackContent,
      }
    : null;
  const composerBannerItems = staleCacheBanner
    ? [...props.bannerItems, staleCacheBanner]
    : props.bannerItems;
  const bannerStackItems = activityStackItem
    ? [activityStackItem, ...composerBannerItems]
    : composerBannerItems;
  // An approval or a question fills the tray. The other rows wait behind a count.
  const [trayRowsOpen, setTrayRowsOpen] = useState(false);
  const trayTakeover = activePendingApproval !== null || pendingUserInputs.length > 0;
  const showTrayRows = !trayTakeover || trayRowsOpen;
  const hiddenTrayRowCount =
    bannerStackItems.length +
    (props.queuedRunsControl ? 1 : 0) +
    (props.taskBar ? 1 : 0) +
    (showTasksTab ? 1 : 0) +
    (stashQueue.length > 0 ? 1 : 0);

  // Close the stash menu whenever the trigger-driven command menu opens so
  // the two popovers never stack in the same layer, and when the user
  // resumes typing (the menu is a transient picker, not a panel).
  useEffect(() => {
    if (composerMenuOpen) {
      setIsStashMenuOpen(false);
    }
  }, [composerMenuOpen]);
  useEffect(() => {
    setIsStashMenuOpen(false);
  }, [prompt]);

  useEffect(() => {
    const handler = (event: globalThis.KeyboardEvent) => {
      const command = resolveShortcutCommand(event, keybindings, {
        context: {
          terminalFocus: getTerminalFocusOwner() !== null,
          terminalOpen,
          modelPickerOpen: isComposerModelPickerOpen,
          approvalPending: activePendingApproval !== null,
        },
      });
      if (command === "composer.attach") {
        event.preventDefault();
        event.stopPropagation();
        if (!event.repeat) runThreadAction("attach");
        return;
      }
      if (command === "approval.accept") {
        event.preventDefault();
        event.stopPropagation();
        if (!event.repeat) runThreadAction("approve");
        return;
      }
      if (command !== "composer.stash") return;
      // Always claim the shortcut so the browser save dialog never opens,
      // even when the composer is in a state that can't stash.
      event.preventDefault();
      // The open file saves on the same shortcut.
      if (isInFilesPanel(event.target)) return;
      event.stopPropagation();
      if (isCommandPaletteOpen() || isRevertingCheckpoint) {
        return;
      }
      if (pendingUserInputs.length > 0) {
        setIsStashMenuOpen((open) => !open);
        return;
      }
      if (projectSelectionRequired || activePendingProgress !== null) {
        return;
      }
      void stashCurrentPrompt();
    };
    view.addEventListener("keydown", handler, true);
    return () => view.removeEventListener("keydown", handler, true);
  }, [
    activePendingProgress,
    view,
    isComposerModelPickerOpen,
    keybindings,
    pendingUserInputs.length,
    projectSelectionRequired,
    stashCurrentPrompt,
    isRevertingCheckpoint,
    terminalOpen,
  ]);

  // ------------------------------------------------------------------
  // Callbacks: attachments
  // ------------------------------------------------------------------
  const countReservedAttachments = () => {
    const questionRequest = pendingUserInputs[0];
    const otherQuestionKeys =
      questionAttachmentTarget && questionRequest && activeThreadId
        ? questionRequest.questions
            .map((question) =>
              questionAttachmentDraftId(
                environmentId,
                activeThreadId,
                questionRequest.requestId,
                question.id,
              ),
            )
            .filter((key) => key !== questionAttachmentTarget)
        : [];
    return (
      composerImagesRef.current.length +
      composerFilesRef.current.length +
      (pendingImageCompressionsRef.current.get(attachmentTargetKey) ?? 0) +
      countQuestionAttachments(otherQuestionKeys)
    );
  };
  /** Resolves true when at least one chip was inserted for the accepted attachments. */
  const addComposerAttachments = async (
    files: File[],
    options?: {
      readonly source?: ChatFileAttachment["source"];
      readonly selection?: { start: number; end: number };
      readonly skipImageInlineChip?: boolean;
    },
  ): Promise<boolean> => {
    if (!activeThreadId || files.length === 0 || isRevertingCheckpointRef.current) return false;

    // Captured before the awaits below: the user may switch threads while a
    // large image is being compressed, and the attachments and errors belong
    // to the thread the paste happened in.
    const threadId = activeThreadId;
    // Pasted images live on the shelf with no chip, even beside prose; the thumbnail's
    // "Reference in message" button adds one on demand. Read before
    // the awaits below: compression is async and the prompt may change while it
    // runs. An explicit selection replace and states where the editor refuses
    // input (connecting, approval, pending questions, project selection) still
    // get chips so the image is never invisible, unless paste-as-text explicitly
    // requests no inline image chip.
    const imageAttachmentsGetChips =
      !options?.skipImageInlineChip &&
      (options?.selection !== undefined || isConnecting || projectSelectionRequired);

    // Validation happens synchronously so concurrent pastes see each other:
    // accepted files reserve their attachment slots (via the pending counter)
    // before the first await, keeping the total under the limit.
    const pendingCount = pendingImageCompressionsRef.current.get(attachmentTargetKey) ?? 0;
    let reservedCount = countReservedAttachments();
    // A pick that matches a needs-reattach marker replaces it in the draft, so
    // it must not consume a slot; a draft full of markers would otherwise hit
    // the capacity error before the replacement path could run.
    const reattachMarkers = composerFilesRef.current.filter(composerFileNeedsReattach);
    const replacedReattachMarkerIds = new Set<string>();
    const acceptedImages: File[] = [];
    const acceptedFiles: ComposerFileAttachment[] = [];
    let error: string | null = null;
    for (const file of files) {
      const attachmentKind = classifyComposerAttachmentFile(file);
      const fileMimeType =
        attachmentKind === "file"
          ? (videoMimeType({ name: file.name, mimeType: file.type }) ??
            (file.type || "application/octet-stream"))
          : file.type;
      const matchingReattachMarker =
        attachmentKind === "file"
          ? reattachMarkers.find(
              (marker) =>
                !replacedReattachMarkerIds.has(marker.id) &&
                composerFileMatchesReattachMarker(marker, {
                  name: file.name || "file",
                  mimeType: fileMimeType,
                  sizeBytes: file.size,
                }),
            )
          : undefined;
      if (matchingReattachMarker) {
        replacedReattachMarkerIds.add(matchingReattachMarker.id);
      }
      if (!matchingReattachMarker && reservedCount >= PROVIDER_SEND_TURN_MAX_ATTACHMENTS) {
        error = `You can attach up to ${PROVIDER_SEND_TURN_MAX_ATTACHMENTS} files to one message.`;
        // Keep scanning: a later file in this batch can still replace a
        // needs-reattach marker without needing a free slot.
        continue;
      }
      if (attachmentKind === "unsupported-image") {
        error = `'${file.name}' is not a supported image type. Use a GIF, HEIC, HEIF, JPEG, PNG or WebP image.`;
        continue;
      }
      if (attachmentKind === "image") {
        acceptedImages.push(normalizeComposerImageFileMimeType(file));
      } else {
        if (fileStagingLimit === null) {
          error = "This computer cannot take file attachments. Update Leonidas on it.";
          continue;
        }
        if (file.size <= 0) {
          error = `'${file.name}' is empty or could not be read.`;
          continue;
        }
        if (file.size > fileStagingLimit) {
          error = fileAttachmentTooLargeMessage(file.name, fileStagingLimit);
          continue;
        }
        const attachmentFile =
          file.type === fileMimeType
            ? file
            : new File([file], file.name, { type: fileMimeType, lastModified: file.lastModified });
        acceptedFiles.push({
          type: "file",
          id: randomUUID(),
          name: attachmentFile.name || "file",
          mimeType: fileMimeType,
          sizeBytes: attachmentFile.size,
          file: attachmentFile,
          ...(options?.source ? { source: options.source } : {}),
        });
      }
      if (!matchingReattachMarker) {
        reservedCount += 1;
      }
    }
    setThreadError(threadId, error);
    let insertedAny = false;
    if (acceptedFiles.length > 0) {
      // Only files the draft actually took get a chip; a duplicate is deduped by the store
      // and a chip for it would point at nothing.
      const storedIds = new Set(addComposerFilesToDraft(acceptedFiles));
      const storedFiles = acceptedFiles.filter((file) => storedIds.has(file.id));
      if (storedFiles.length > 0) {
        insertedAny = insertAttachmentReferences(
          storedFiles.map(fileContextReference),
          options?.selection,
        );
      }
      if (options?.source?._tag === "pasted-text" && storedFiles.length > 0) {
        const attached = storedFiles[0]!;
        toastManager.add({
          type: "info",
          title: "Large paste added as a file",
          description: `${formatAttachmentSize(attached.sizeBytes)} · Use ${
            isMacPlatform(navigator.platform) ? "⌘⇧V" : "Ctrl+Shift+V"
          } to paste it as text.`,
          data: { hideCopyButton: true },
        });
      }
    }
    if (acceptedImages.length === 0) return insertedAny;

    pendingImageCompressionsRef.current.set(
      attachmentTargetKey,
      pendingCount + acceptedImages.length,
    );
    if (questionAttachmentTarget)
      changeQuestionAttachmentPreparation(questionAttachmentTarget, acceptedImages.length);
    try {
      const nextImages: ComposerImageAttachment[] = [];
      let compressionError: string | null = null;
      for (const file of acceptedImages) {
        // Images over the wire cap are downscaled to fit rather than
        // refused; files already within it pass through byte-for-byte.
        const compressed = await prepareImageForAttachment(
          file,
          PROVIDER_SEND_TURN_MAX_IMAGE_BYTES,
        );
        if (!compressed.ok) {
          compressionError =
            compressed.reason === "unreadable"
              ? `'${file.name}' could not be read as an image.`
              : `'${file.name}' is too large to attach, even after compression.`;
          continue;
        }
        const attachmentFile = compressed.file;
        const previewUrl = URL.createObjectURL(attachmentFile);
        nextImages.push({
          type: "image",
          id: randomUUID(),
          name: attachmentFile.name || "image",
          mimeType: attachmentFile.type,
          sizeBytes: attachmentFile.size,
          previewUrl,
          file: attachmentFile,
        });
      }
      if (
        questionAttachmentTarget &&
        !useQuestionAttachmentPreparation.getState().counts[questionAttachmentTarget]
      ) {
        for (const image of nextImages) URL.revokeObjectURL(image.previewUrl);
        return false;
      }
      const storedImageIds = new Set(
        nextImages.length === 1 && nextImages[0]
          ? addComposerImage(nextImages[0])
          : nextImages.length > 1
            ? addComposerImagesToDraft(nextImages)
            : [],
      );
      const storedImages = nextImages.filter((image) => storedImageIds.has(image.id));
      if (storedImages.length > 0 && imageAttachmentsGetChips) {
        insertedAny =
          insertAttachmentReferences(storedImages.map(imageContextReference)) || insertedAny;
      }
      // Only failures are reported here. Success must not pass `null`: by
      // now other work (a failed send, an overlapping paste) may have set a
      // thread error this call knows nothing about, and clearing it would
      // swallow that message.
      if (compressionError !== null) {
        setThreadError(threadId, compressionError);
      }
    } finally {
      if (questionAttachmentTarget)
        changeQuestionAttachmentPreparation(questionAttachmentTarget, -acceptedImages.length);
      const remaining =
        (pendingImageCompressionsRef.current.get(attachmentTargetKey) ?? 0) - acceptedImages.length;
      if (remaining > 0) {
        pendingImageCompressionsRef.current.set(attachmentTargetKey, remaining);
      } else {
        pendingImageCompressionsRef.current.delete(attachmentTargetKey);
      }
    }
    return insertedAny;
  };

  /**
   * Chips for freshly attached files land at the caret; when the editor cannot take
   * input (approval, pending questions) they are appended so the file is never invisible.
   * Images skip this when they land with no prose and the editor takes input:
   * the shelf thumbnail is enough.
   */
  const insertAttachmentReferences = (
    references: ReadonlyArray<ComposerContextReference>,
    selection?: { start: number; end: number },
  ): boolean => {
    if (references.length === 0) return false;
    // Question answers carry attachments beside the answer, never as chips. Falling back to
    // the thread prompt here would hide the file behind a reference the question never shows.
    if (questionAttachmentTarget) return false;
    if (selection) {
      const edit = inlineContextReferenceReplacement(promptRef.current, selection, references);
      return applyPromptReplacement(edit.start, edit.end, edit.text);
    }
    const text = references.map(formatInlineContextReference).join(" ");
    const inserted = insertComposerText(`${text} `, "cursor", { ensureLeadingBoundary: true });
    if (!inserted) {
      setPrompt(ensureInlineContextReferences(promptRef.current, references));
    }
    return true;
  };

  const removeComposerImage = (imageId: string) => {
    const image = composerImagesRef.current.find((candidate) => candidate.id === imageId);
    const referenced = collectInlineContextIds(promptRef.current).includes(
      image ? imageContextReference(image).contextId : "",
    );
    if (!referenced) {
      removeComposerImageFromDraft(imageId);
      return;
    }
    const confirmation = requestConfirmDialog(
      `Remove ${image?.name ?? "this image"} from the message?\nYour text mentions this image. If you remove it, the mentions go too.`,
      { variant: "destructive" },
    );
    if (!confirmation) {
      removeComposerImageFromDraft(imageId);
      return;
    }
    void confirmation.then((confirmed) => {
      if (confirmed) removeComposerImageFromDraft(imageId);
    });
  };

  // ------------------------------------------------------------------
  // Callbacks: paste / drag
  // ------------------------------------------------------------------
  const foldPastedText = (
    plainText: string,
    bypassAutoAttachment: boolean,
    selectionOverride?: { start: number; end: number },
  ): boolean => {
    // Editor answers keep pasted text in the answer, regardless of paste size.
    if (isLiteralPendingAnswer) return false;
    const questionCanAttach =
      pendingUserInputs.length === 0 ||
      (supportsQuestionAttachments &&
        activePendingProgress?.activeQuestion?.allowCustomAnswer !== false &&
        !activePendingIsResponding);
    const hasAttachmentSlot = countReservedAttachments() < PROVIDER_SEND_TURN_MAX_ATTACHMENTS;
    const selection = selectionOverride ?? composerEditorRef.current?.readSelectionRange();
    const wouldExceedInputLimit = wouldTextPasteExceedLimit({
      valueLength: promptRef.current.length,
      selection: selection ?? { start: 0, end: 0 },
      textLength: plainText.length,
      maxLength: PROVIDER_SEND_TURN_MAX_INPUT_CHARS,
    });
    const shouldFold =
      pastedTextDisposition({
        text: plainText,
        bypassAutoAttachment,
        wouldExceedInputLimit,
        canAttach: true,
      }) === "attachment";
    if (!shouldFold) {
      return false;
    }

    const canStageAttachment =
      Boolean(activeThreadId) &&
      !isRevertingCheckpointRef.current &&
      questionCanAttach &&
      hasAttachmentSlot;
    if (!canStageAttachment || fileStagingLimit === null) {
      if (!wouldExceedInputLimit) {
        return false;
      }
      toastManager.add({
        type: "error",
        title: "The pasted text is too long for this message",
        description: "Remove some text or a file. Then paste again.",
        data: { hideCopyButton: true },
      });
      return true;
    }

    if (pastedTextFileNamesRef.current.targetKey !== attachmentTargetKey) {
      pastedTextFileNamesRef.current = { targetKey: attachmentTargetKey, names: new Set() };
    }
    const reservedNames = pastedTextFileNamesRef.current.names;
    for (const file of composerFilesRef.current) reservedNames.add(file.name);
    const foldedFileName = nextPastedTextFileName([...reservedNames]);
    reservedNames.add(foldedFileName);
    const foldedFile = new File([plainText], foldedFileName, {
      type: "text/plain;charset=utf-8",
    });
    if (foldedFile.size > fileStagingLimit) {
      reservedNames.delete(foldedFileName);
      if (!wouldExceedInputLimit) return false;
      toastManager.add({
        type: "error",
        title: "The pasted text is too long to attach",
        description: "Copy less text, or save a shorter part as a file. Then try again.",
        data: { hideCopyButton: true },
      });
      return true;
    }

    void addComposerAttachments([foldedFile], {
      source: { _tag: "pasted-text" },
      ...(selection ? { selection } : {}),
    });
    return true;
  };

  const onComposerPaste = (event: React.ClipboardEvent<HTMLElement>) => {
    const files = readClipboardFiles(event.clipboardData);
    const plainText = event.clipboardData.getData("text/plain");
    const bypassAutoAttachment = Date.now() <= pasteAsTextShortcutUntilRef.current;
    pasteAsTextShortcutUntilRef.current = 0;
    // Claimable pastes go through even when agent questions are pending or the
    // composer is at its attachment limit: `addComposerAttachments` surfaces
    // those as a toast and a thread error. An early return here would swallow
    // the paste with no feedback.
    if (
      files.length > 0 &&
      activeThreadId &&
      shouldHandleComposerAttachmentPaste({ files, plainText })
    ) {
      event.preventDefault();
      event.stopPropagation();
      void addComposerAttachments(files, { skipImageInlineChip: bypassAutoAttachment });
      return;
    }

    // Copied T3 chips need the structured importer to bring their records and files along.
    if ((readPastedComposerContext(event.clipboardData)?.records.length ?? 0) > 0) return;
    if (!foldPastedText(plainText, bypassAutoAttachment)) {
      return;
    }

    event.preventDefault();
    event.stopPropagation();
  };

  const insertComposerText = useCallback(
    (
      text: string,
      position: "cursor" | "end",
      options?: {
        ensureLeadingBoundary?: boolean;
        citationCommentAnchor?: AssistantCitationSourceAnchor;
        clipboardData?: DataTransfer;
        /** Dictation also writes into the answer of an open question. */
        allowPendingAnswer?: boolean;
      },
    ): boolean => {
      if (
        text.length === 0 ||
        isConnecting ||
        projectSelectionRequired ||
        (options?.citationCommentAnchor && !composerEditorRef.current)
      ) {
        return false;
      }
      if (options?.clipboardData) {
        text = importPastedComposerText(options.clipboardData, importContextFragment);
      }
      const prompt = promptRef.current;
      const cursor = position === "cursor" ? readComposerSnapshot().expandedCursor : prompt.length;
      const needsLeadingSpace =
        (options?.ensureLeadingBoundary ?? false) &&
        cursor > 0 &&
        !/\s/.test(prompt[cursor - 1] ?? "");
      const rangeEnd = extendReplacementRangeForTrailingSpace(prompt, cursor, text);
      return applyPromptReplacement(
        cursor,
        rangeEnd,
        needsLeadingSpace ? ` ${text}` : text,
        options?.citationCommentAnchor
          ? {
              citationComment: {
                start: cursor + (needsLeadingSpace ? 1 : 0),
                sourceAnchor: options.citationCommentAnchor,
                // An existing space after the cursor is consumed and re-emitted, so it stays.
                insertedSpaces: { before: needsLeadingSpace, after: rangeEnd === cursor },
              },
              focusEditorAfterReplace: false,
            }
          : undefined,
      );
    },
    [
      applyPromptReplacement,
      isConnecting,
      projectSelectionRequired,
      promptRef,
      readComposerSnapshot,
      importContextFragment,
    ],
  );

  const insertDictation = useStableCallback((text: string): boolean => {
    if (isPendingUserInputMerged && activePendingUserInput) {
      const trimmed = text.trim();
      if (trimmed.length === 0) return false;
      const questions = activePendingUserInput.questions;
      const clampedIndex = Math.max(0, Math.min(activePendingQuestionIndex, questions.length - 1));
      const activeQuestion = questions[clampedIndex];
      if (!activeQuestion) return false;
      const activeDraft = activePendingDraftAnswers[activeQuestion.id];
      const isLast = clampedIndex >= questions.length - 1;
      const hasOption = (activeDraft?.selectedOptionValues?.length ?? 0) > 0;
      const useNoteMode =
        activeQuestion.allowCustomAnswer === false ||
        (isLast &&
          !activeQuestion.multiSelect &&
          activeQuestion.initialAnswer === undefined &&
          activeQuestion.options.length > 0 &&
          hasOption);
      const joinText = (existing: string, addition: string) =>
        existing.trim().length === 0
          ? addition
          : `${existing}${/\s$/.test(existing) ? "" : " "}${addition}`;
      if (useNoteMode) {
        onChangeActivePendingUserInputAdditionalContext(
          joinText(activePendingAdditionalContext, trimmed),
        );
      } else {
        onChangeActivePendingUserInputCustomAnswer(
          activeQuestion.id,
          joinText(activeDraft?.customAnswer ?? "", trimmed),
        );
      }
      return true;
    }
    const inserted = insertComposerText(text, "cursor", {
      ensureLeadingBoundary: true,
      allowPendingAnswer: true,
    });
    if (inserted && isComposerCollapsedMobile) expandMobileComposer();
    return inserted;
  });

  const scribeCapture = useComposerScribeCapture({
    environmentId,
    composerDraftTarget,
    paneActive: isPaneActive,
    canOperateThread,
    composerRootRef: composerFormRef,
    prompt,
    cursor: composerCursor,
    gitCwd,
    gitBranch: activeThread?.branch ?? activeThreadShell?.branch ?? null,
    insertDictation,
  });

  const getCaptureKeyterms = useStableCallback(() => scribeCapture.captureKeyterms);

  const readRewriteSelection = (): RewriteSelection | null => {
    const range = composerEditorRef.current?.readSelectionRange();
    if (!range || range.end <= range.start) return null;
    const text = promptRef.current.slice(range.start, range.end);
    return text.trim().length === 0 ? null : { ...range, text };
  };
  const replaceRewrittenText = (start: number, expected: string, next: string): boolean =>
    applyPromptReplacement(start, start + expected.length, next, { expectedText: expected });

  const insertComposerTextAtEnd = useCallback<ChatComposerHandle["insertTextAtEnd"]>(
    (text, options) => {
      const inserted = insertComposerText(text, "end", options);
      if (inserted && isComposerCollapsedMobile) {
        // The expanded editor is hidden at phone widths, so its scheduled
        // focus cannot expand the composer by itself. Reveal it before the
        // focus frame runs to preserve type-to-focus and external inserts.
        expandMobileComposer();
      }
      return inserted;
    },
    [expandMobileComposer, insertComposerText, isComposerCollapsedMobile],
  );

  const insertComposerTextAtCursor = useCallback<ChatComposerHandle["insertTextAtCursor"]>(
    (text, options) => {
      const inserted = insertComposerText(text, "cursor", options);
      if (inserted && isComposerCollapsedMobile) expandMobileComposer();
      return inserted;
    },
    [expandMobileComposer, insertComposerText, isComposerCollapsedMobile],
  );

  // Context produced by other panels (diff comments, preview picks) asks the store to place
  // its chip; while this composer is mounted for the draft, that means the caret.
  const insertContextReferencesAtCaret = useCallback(
    (references: ReadonlyArray<ComposerContextReference>): boolean =>
      insertComposerText(`${references.map(formatInlineContextReference).join(" ")} `, "cursor", {
        ensureLeadingBoundary: true,
      }),
    [insertComposerText],
  );
  const setContextInsertionHandler = useComposerDraftStore(
    (store) => store.setContextInsertionHandler,
  );
  useEffect(() => {
    return setContextInsertionHandler(composerDraftTarget, insertContextReferencesAtCaret);
  }, [composerDraftTarget, insertContextReferencesAtCaret, setContextInsertionHandler]);

  // File-tree drags land as mentions. Handled in the capture phase so the
  // editor never sees the drop; the load-bearing rules (native stop, "move"
  // effect, no eager focus) live in makeComposerMentionDragHandlers.
  const composerMentionDragHandlers = makeComposerMentionDragHandlers({
    insertMentionAtEnd: (text) => insertComposerTextAtEnd(text, { ensureLeadingBoundary: true }),
    setDragActive: setIsDragOverComposer,
    onInsertRejected: () => {
      toastManager.add({
        type: "error",
        title: "Could not add this to the chat",
        description: "The message box is busy. Wait a moment and try again.",
      });
    },
  });

  // Sidebar thread drops arrive as a DOM event on the form (see threadContextDrag.ts).
  useEffect(() => {
    const form = composerFormRef.current;
    if (!form) return;
    const onThreadDrop = (event: Event) => {
      const refs = (event as CustomEvent<ReadonlyArray<ScopedThreadRef>>).detail;
      if (refs.some((ref) => ref.environmentId !== environmentId)) {
        toastManager.add({
          type: "error",
          title: "Use chats from this computer",
          description: "The AI can only read chats that are on its own computer.",
        });
        return;
      }
      const records = refs.flatMap((ref) => {
        const shell = readThreadShell(ref);
        return shell ? [threadContextRecord(ref, shell.title)] : [];
      });
      if (records.length > 0) addComposerDraftThreadContexts(composerDraftTarget, records);
    };
    form.addEventListener(THREAD_CONTEXT_DROP_EVENT, onThreadDrop);
    return () => form.removeEventListener(THREAD_CONTEXT_DROP_EVENT, onThreadDrop);
  }, [addComposerDraftThreadContexts, composerDraftTarget, environmentId]);

  const onComposerMentionDragLeaveCapture = (event: React.DragEvent<HTMLFormElement>) => {
    if (!dataTransferHasComposerMention(event.dataTransfer.types)) return;
    event.stopPropagation();
    const nextTarget = event.relatedTarget;
    if (nextTarget instanceof Node && event.currentTarget.contains(nextTarget)) return;
    setIsDragOverComposer(false);
  };

  // A cancelled drag (Escape) can end without a dragleave on the hovered
  // target, which would leave the drop highlight stuck. dragend always fires
  // on the in-page drag source and bubbles to window, so it is the reset of
  // last resort while the highlight is up.
  useEffect(() => {
    if (!isDragOverComposer) return;
    const onWindowDragEnd = () => {
      setIsDragOverComposer(false);
    };
    view.addEventListener("dragend", onWindowDragEnd);
    return () => view.removeEventListener("dragend", onWindowDragEnd);
  }, [isDragOverComposer, view]);
  const handleInterruptPrimaryAction = useCallback(() => {
    void onInterrupt();
  }, [onInterrupt]);
  const handleImplementPlanInNewThreadPrimaryAction = useCallback(() => {
    void onImplementPlanInNewThread();
  }, [onImplementPlanInNewThread]);
  // The phone composer collapses when the editor loses focus. Desktop only
  // rests on a timeline scroll, so losing focus there changes nothing.
  const scheduleComposerCollapseCheck = useCallback(() => {
    if (!isMobileViewport || mobileComposerExpandInFlightRef.current) {
      return;
    }
    if (composerBlurFrameRef.current !== null) {
      window.cancelAnimationFrame(composerBlurFrameRef.current);
    }
    composerBlurFrameRef.current = window.requestAnimationFrame(() => {
      composerBlurFrameRef.current = null;
      if (mobileComposerExpandInFlightRef.current) {
        return;
      }
      const composerSurface = composerSurfaceRef.current;
      const composerForm = composerFormRef.current;
      const activeElement = view.document.activeElement;
      if (isInsideRestingComposerControlScope(activeElement)) {
        return;
      }
      if (
        activeElement !== null &&
        ((composerSurface && composerSurface.contains(activeElement)) ||
          (composerForm && composerForm.contains(activeElement)))
      ) {
        return;
      }
      setIsComposerFocused(false);
    });
  }, [isMobileViewport, setIsComposerFocused, view]);

  useEffect(() => {
    return () => {
      if (composerBlurFrameRef.current !== null) {
        window.cancelAnimationFrame(composerBlurFrameRef.current);
      }
      if (mobileComposerExpandFrameRef.current !== null) {
        window.cancelAnimationFrame(mobileComposerExpandFrameRef.current);
      }
      if (mobileComposerExpandReleaseFrameRef.current !== null) {
        window.cancelAnimationFrame(mobileComposerExpandReleaseFrameRef.current);
      }
    };
  }, []);

  // ------------------------------------------------------------------
  // Imperative handle
  // ------------------------------------------------------------------
  const openModelPicker = useCallback(() => {
    if (composerControlsHidden) {
      if (composerBlurFrameRef.current !== null) {
        window.cancelAnimationFrame(composerBlurFrameRef.current);
        composerBlurFrameRef.current = null;
      }
      setIsComposerScrollCollapsed(false);
      setIsComposerFocused(true);
    }
    setIsComposerModelPickerOpen(true);
  }, [composerControlsHidden, setIsComposerFocused, setIsComposerScrollCollapsed]);

  useImperativeHandle(
    composerRef,
    () => ({
      focusAtEnd: () => {
        composerEditorRef.current?.focusAtEnd();
      },
      focusAt: (cursor: number) => {
        composerEditorRef.current?.focusAt(cursor);
      },
      restoreAfterTimelineReachedEnd,
      collapseForTimelineScrollKey: (key) => {
        const scrollNode = getTimelineScrollableNode();
        if (
          composerScrollCollapseEligibleRef.current &&
          scrollNode &&
          shouldCollapseComposerForScrollKey({
            key,
            scrollTop: scrollNode.scrollTop,
            scrollHeight: scrollNode.scrollHeight,
            clientHeight: scrollNode.clientHeight,
            isAtLogicalEnd: isTimelineAtLogicalEnd(),
          })
        ) {
          setIsComposerScrollCollapsed(true);
        }
      },
      addDroppedFiles: (files: File[]) => {
        void addComposerAttachments(files).then((inserted) => {
          if (!inserted) focusComposer();
        });
      },
      addDroppedFolders: (folders: File[]) => {
        const target = folderDropTarget({
          localEnvironmentDisabled: isLocalEnvironmentDisabled(),
          environmentId,
          primaryEnvironmentId,
        });
        if (target === "remote") {
          toastManager.add({
            type: "error",
            title: "Folders cannot be dropped here",
            description: "Type the folder path with @ instead.",
          });
          return;
        }
        for (const folder of folders) {
          const path = resolveDroppedFolderPath(folder, window.desktopBridge?.getPathForFile);
          if (path === null) {
            toastManager.add({
              type: "error",
              title: `Could not find the path of "${folder.name}"`,
              description: "Type the folder path with @ instead.",
            });
            continue;
          }
          insertComposerTextAtEnd(`${serializeComposerFileLink(path)} `, {
            ensureLeadingBoundary: true,
          });
        }
        focusComposer();
      },
      hasPendingAttachments: () =>
        (pendingImageCompressionsRef.current.get(attachmentTargetKey) ?? 0) > 0,
      insertTextAtEnd: insertComposerTextAtEnd,
      insertTextAtCursor: insertComposerTextAtCursor,
      pasteTextAtEnd: (text: string, options) => {
        const bypassAutoAttachment =
          options?.bypassAutoAttachment === true ||
          Date.now() <= pasteAsTextShortcutUntilRef.current;
        pasteAsTextShortcutUntilRef.current = 0;
        const promptLength = promptRef.current.length;
        if (
          !foldPastedText(text, bypassAutoAttachment, {
            start: promptLength,
            end: promptLength,
          })
        ) {
          return false;
        }
        focusComposer();
        return true;
      },
      citeAssistantText: (citation, sourceAnchor) =>
        insertComposerText(
          formatAssistantCitationForComposer(citation, citation.comment),
          "cursor",
          { ensureLeadingBoundary: true, citationCommentAnchor: sourceAnchor },
        ),
      openModelPicker,
      toggleModelPicker: () => {
        if (isComposerModelPickerOpen) {
          setIsComposerModelPickerOpen(false);
        } else {
          openModelPicker();
        }
      },
      openControl: (command) => {
        if (composerBlurFrameRef.current !== null) {
          window.cancelAnimationFrame(composerBlurFrameRef.current);
          composerBlurFrameRef.current = null;
        }
        flushSync(() => {
          setIsComposerScrollCollapsed(false);
          setIsComposerFocused(true);
          // These menus hang from the row under the box.
          if (command !== "composer.effort") optionsRow?.onOpenChange(true);
        });
        const shell = composerFormRef.current?.closest('[data-slot="composer-shell"]');
        const trigger = Array.from(
          shell?.querySelectorAll<HTMLButtonElement>(
            `button[data-composer-shortcut~="${command}"]:not(:disabled)`,
          ) ?? [],
        ).find(
          (element) =>
            !element.closest("[inert]") && element.checkVisibility({ visibilityProperty: true }),
        );
        if (!trigger) return;
        trigger.focus({ preventScroll: true });
        trigger.click();
      },
      compactContext: compactThreadContext,
      isModelPickerOpen: () => isComposerModelPickerOpen,
      isCaretAtStart: () => {
        const range = composerEditorRef.current?.readSelectionRange();
        return range !== undefined && range.start === 0 && range.end === 0;
      },
      readSnapshot: () => {
        return readComposerSnapshot();
      },
      resetCursorState: (options?: {
        cursor?: number;
        prompt?: string;
        detectTrigger?: boolean;
      }) => {
        const promptForState =
          options?.prompt ??
          (isLiteralPendingAnswer
            ? promptRef.current
            : (useComposerDraftStore.getState().getComposerDraft(composerDraftTarget)?.prompt ??
              ""));
        promptRef.current = promptForState;
        const cursor = clampCollapsedComposerCursor(
          promptForState,
          options?.cursor ?? 0,
          isLiteralPendingAnswer,
        );
        setComposerHighlightedItemId(null);
        setComposerCursor(cursor);
        resetComposerTrigger(
          options?.detectTrigger && !isLiteralPendingAnswer
            ? detectComposerTrigger(
                promptForState,
                expandCollapsedComposerCursor(promptForState, cursor),
              )
            : null,
        );
      },
      addTerminalContext: (selection: TerminalContextSelection) => {
        if (!activeThread || isChoiceOnlyPendingQuestion || isLiteralPendingAnswer) return;
        const snapshot = readComposerSnapshot();
        const context = {
          id: randomUUID(),
          threadId: activeThread.id,
          createdAt: new Date().toISOString(),
          ...selection,
        };
        const insertion = insertInlineContextReference(
          snapshot.value,
          snapshot.expandedCursor,
          terminalContextReference(context),
        );
        const nextCollapsedCursor = collapseExpandedComposerCursor(
          insertion.prompt,
          insertion.cursor,
        );
        const inserted = insertComposerDraftTerminalContext(
          composerDraftTarget,
          insertion.prompt,
          context,
          composerTerminalContexts.length,
        );
        if (!inserted) return;
        promptRef.current = insertion.prompt;
        setComposerCursor(nextCollapsedCursor);
        setComposerTrigger(detectComposerTrigger(insertion.prompt, insertion.cursor));
        window.requestAnimationFrame(() => {
          composerEditorRef.current?.focusAt(nextCollapsedCursor);
        });
      },
      validateProviderInput: (providerInput: string) => {
        const validationMessage = getComposerSubmissionValidationMessage({
          prompt: promptRef.current,
          providerInput,
          submissionTarget: "provider-turn",
        });
        providerInputRejectedRef.current = validationMessage !== null;
        setProviderInputSubmissionError(validationMessage);
        return validationMessage === null;
      },
    }),
    [
      activeThread,
      addComposerAttachments,
      foldPastedText,
      composerDraftTarget,
      composerCursor,
      composerTerminalContexts,
      insertComposerDraftTerminalContext,
      insertComposerText,
      insertComposerTextAtEnd,
      insertComposerTextAtCursor,
      focusComposer,
      environmentId,
      primaryEnvironmentId,
      isConnecting,
      isChoiceOnlyPendingQuestion,
      isLiteralPendingAnswer,
      pendingUserInputs.length,
      projectSelectionRequired,
      applyPromptReplacement,
      isComposerModelPickerOpen,
      openModelPicker,
      readComposerSnapshot,
      resetComposerTrigger,
      setComposerTrigger,
      compactThreadContext,
      restoreAfterTimelineReachedEnd,
      getTimelineScrollableNode,
      isTimelineAtLogicalEnd,
      setIsComposerScrollCollapsed,
      optionsRow,
    ],
  );

  const [isPromptLibraryOpen, setIsPromptLibraryOpen] = useState(false);
  // The toolbar children below are memoized: handlers they receive keep one identity, so a
  // keystroke does not re-render them.
  const onSnipFile = useStableCallback((file: File) => {
    void addComposerAttachments([file]).then((inserted) => {
      if (!inserted) focusComposer();
    });
  });
  const getPromptNow = useStableCallback(() => promptRef.current);
  const onAttachClick = useStableCallback(() => attachmentInputRef.current?.click());
  const onSelectSkill = useStableCallback((skillName: string) =>
    setPrompt(prefixPromptWithSkill(promptRef.current, skillName)),
  );
  const renderPromptLibrary = useStableCallback((close: () => void) => (
    <ComposerPromptLibrary
      environmentId={environmentId}
      projectId={savedItemsProjectId}
      draft={promptRef.current}
      onUse={(body) => {
        setPrompt(insertPromptText(promptRef.current, body));
        close();
        focusComposer();
      }}
      onManage={() => {
        close();
        setIsPromptLibraryOpen(true);
      }}
    />
  ));
  const snips = useDesktopSnips(onSnipFile);
  const autoPick = useAutoPickSkills({
    environmentId,
    cwd: gitCwd ?? null,
    prompt,
    projectText: gitCwd?.split(/[\/]/).findLast(Boolean) ?? "",
    skills: selectedProviderSkills,
    cap: 3,
    engine: "auto",
    openRouterModel: "openrouter/free",
    groqModel: "qwen/qwen3.8-27b",
    localModel: "",
    getPrompt: getPromptNow,
    setPrompt,
  });
  const savedItemsSheet = useMemo(
    () => ({ open: isPromptLibraryOpen, onOpenChange: setIsPromptLibraryOpen }),
    [isPromptLibraryOpen],
  );

  // Render
  // ------------------------------------------------------------------
  const contextActions = (
    <ComposerContextActions
      activeVelocitySummary={context.velocity}
      activeThreadTarget={routeKind === "server" ? routeThreadRef : null}
      activeContextWindow={activeContextWindow}
      activeThreadModelDisplayName={activeThreadModelDisplayName}
      compactDisabled={compactDisabled || noProviderAvailable || isSendBusy || isConnecting}
      compactDisabledReason={resolvedCompactDisabledReason}
      {...(compactCommandAvailable ? { onCompactContext: compactThreadContext } : {})}
      onLightCopy={onLightCopy}
      lightCopyDisabled={lightCopyUnavailable || isSendBusy || isConnecting}
      onHandoff={onHandoff}
      handoffDisabled={handoffUnavailable || isSendBusy || isConnecting}
    />
  );
  const attachActions = showComposerAttachAction ? (
    <>
      <input
        ref={attachmentInputRef}
        type="file"
        multiple
        className="hidden"
        onChange={(event) => {
          const files = Array.from(event.currentTarget.files ?? []);
          event.currentTarget.value = "";
          // Inserting a chip refocuses the editor after the draft renders;
          // focusing synchronously here would report the editor's stale text
          // over the prompt that was just written.
          void addComposerAttachments(files).then((inserted) => {
            if (!inserted) focusComposer();
          });
        }}
      />
      <ComposerPlusMenu
        onAttach={onAttachClick}
        attachShortcutLabel={attachShortcutLabel}
        snips={snips}
        skills={selectedProviderSkills}
        onSelectSkill={onSelectSkill}
        autoPick={autoPick}
        showTakeSnip={optionsRow !== null}
        renderLibrary={renderPromptLibrary}
      />
      <ComposerSavedItems
        environmentId={environmentId}
        projectId={savedItemsProjectId}
        target={composerDraftTarget}
        modelSelection={selectedModelSelection}
        runtimeMode={runtimeMode}
        interactionMode={interactionMode}
        canSave={canOperateThread}
        threadId={routeKind === "server" ? activeThreadId : null}
        sheet={savedItemsSheet}
      />
      {optionsRow ? null : <ComposerSnipButton onSnip={onSnipFile} />}
    </>
  ) : null;
  return (
    <form
      ref={composerFormRef}
      onSubmit={submitComposer}
      onPointerDownCapture={(event) => {
        const target = event.target;
        if (isInsideRestingComposerControlScope(target)) return;
        if (isInsideCollapsedComposerControls(target)) return;
        if (!(target instanceof Element)) return;
        const isInteractive = Boolean(
          target.closest('button, a, input, select, [role="button"], [role="menuitem"]'),
        );
        if (isInteractive) return;

        setIsComposerScrollCollapsed(false);
        if (isComposerResting && !target.closest('[data-testid="composer-editor"]')) {
          // Clicking resting-surface padding would otherwise blur the editor.
          // Treat that padding like the editor without stealing native caret
          // placement from text.
          event.preventDefault();
          setIsComposerFocused(true);
          scheduleComposerFocus();
        }
      }}
      onFocusCapture={(event) => {
        const activeElement = event.target;
        if (
          activeElement instanceof Element &&
          activeElement.closest('[data-testid="composer-editor"]')
        ) {
          onTypingGuardFocus();
        }
        if (composerControlsCollapsed && isInsideRestingComposerControlScope(activeElement)) {
          return;
        }
        if (isInsideCollapsedComposerControls(activeElement)) {
          return;
        }
        // Focus returning from another window or tab lands on the element
        // that already held it, which is not a request to expand a
        // scroll-collapsed composer.
        if (!windowRefocusInFlightRef.current) {
          setIsComposerScrollCollapsed(false);
        }
        if (composerBlurFrameRef.current !== null) {
          window.cancelAnimationFrame(composerBlurFrameRef.current);
          composerBlurFrameRef.current = null;
        }
        setIsComposerFocused(true);
      }}
      onBlurCapture={(event) => {
        if (
          event.target instanceof Element &&
          event.target.closest('[data-testid="composer-editor"]')
        ) {
          onTypingGuardBlur();
        }
        scheduleComposerCollapseCheck();
      }}
      onDragEnterCapture={(event) => {
        if (isInsideRestingComposerControlScope(event.target)) return;
        composerMentionDragHandlers.onDragEnter(event);
      }}
      onDragOverCapture={(event) => {
        if (isInsideRestingComposerControlScope(event.target)) return;
        composerMentionDragHandlers.onDragOver(event);
      }}
      onDragLeaveCapture={(event) => {
        if (isInsideRestingComposerControlScope(event.target)) return;
        onComposerMentionDragLeaveCapture(event);
      }}
      onDropCapture={(event) => {
        if (isInsideRestingComposerControlScope(event.target)) return;
        composerMentionDragHandlers.onDrop(event);
      }}
      className="mx-auto w-full min-w-0 max-w-(--chat-content-max-width)"
      data-chat-composer-form="true"
      {...threadContextDropTargetProps()}
    >
      {cacheWarning.dialog}
      <CacheConfigurationNotice
        from={activeThreadModelSelection}
        to={selectedModelSelection}
        hasReusableContext={(activeContextWindow?.cachedInputTokens ?? 0) > 0}
      />
      {traitPersistenceTarget ? (
        <DownshiftNotice
          traits={modelTraits}
          instanceId={selectedInstanceId}
          {...traitPersistenceTarget}
          models={selectedProviderModels}
          model={selectedModel}
          prompt={prompt}
          onPromptChange={setPromptFromTraits}
          chatKey={
            routeKind === "server" && routeThreadRef
              ? `${routeThreadRef.environmentId}:${routeThreadRef.threadId}`
              : (draftId ?? "")
          }
          attachmentCount={composerImages.length + composerFiles.length}
          contextTokens={activeContextWindow?.usedTokens ?? null}
          onSwitchModel={(slug) =>
            onProviderModelSelect(selectedInstanceId, slug, { focusComposer: false })
          }
        />
      ) : null}
      {composerControlsCollapsed && restingControlsHost
        ? createPortal(
            <div
              ref={attachRestingComposerControls}
              data-chat-composer-resting-controls="true"
              aria-hidden={restingControlsVisible ? undefined : true}
              inert={restingControlsVisible ? undefined : true}
              className={cn(
                "relative flex w-max min-w-0 max-w-full items-center gap-1 font-normal text-muted-foreground/70 [&_button]:text-xs!",
                !restingControlsVisible && "invisible",
              )}
            >
              {composerControls}
            </div>,
            restingControlsHost,
          )
        : null}
      {settingsHost
        ? createPortal(
            <div
              data-chat-composer-settings-controls="true"
              className={cn(
                "flex min-w-0 items-center gap-1 font-normal text-muted-foreground/70 [&_button]:text-xs!",
                optionsRowCells,
              )}
            >
              {/* Reply style, then permission, as in the approved design. The options row has access first. */}
              {(optionsRow ? restingBlockDefs : restingBlockDefs.toReversed()).map((def) => (
                <div
                  key={def.id}
                  data-settings-block={def.id}
                  className={cn("flex shrink-0 items-center", optionsRowCells)}
                >
                  {def.content}
                </div>
              ))}
            </div>,
            settingsHost,
          )
        : null}
      {/* Cards live in their own full-width column; the button bar never shares a row with them. */}
      <>
        <ComposerBanner.Tray data-chat-composer-tray="true">
          {trayTakeover ? (
            <ComposerTrayTakeover
              hiddenCount={hiddenTrayRowCount}
              open={trayRowsOpen}
              onToggle={() => setTrayRowsOpen((open) => !open)}
            />
          ) : null}
          {showTrayRows ? (
            <>
              <ComposerBannerStack
                key={activeThreadId}
                className="relative z-0"
                items={bannerStackItems}
                attachedAbove={props.queuedRunsControl}
                headerChips={
                  pendingUserInputs.length === 0 && stashQueue.length > 0 ? (
                    <ComposerStashBadge
                      count={stashQueue.length}
                      menuOpen={isStashMenuOpen}
                      pulseKey={stashPulse.key}
                      pulsing={stashPulse.active}
                      onToggleMenu={toggleStashMenu}
                    />
                  ) : null
                }
              />
              {showTasksTab ? (
                <ComposerBanner.Attachment>
                  <ComposerTasksBadge progress={activeTasksProgress} />
                </ComposerBanner.Attachment>
              ) : null}
              {!activityStackItem && (shownSyncPhase || inlineTasksBadge) ? (
                <ComposerBanner.Attachment>
                  <ComposerBanner.Root data-chat-composer-activity-strip="true">
                    {shownSyncPhase ? (
                      <ComposerActivityRow phase={shownSyncPhase} />
                    ) : (
                      inlineTasksBadge
                    )}
                  </ComposerBanner.Root>
                </ComposerBanner.Attachment>
              ) : null}
            </>
          ) : null}
          {showComposerTopDrawer ? (
            <ComposerBanner.Attachment>
              <ComposerBanner.Root
                data-chat-composer-top-drawer="true"
                variant={activePendingApproval ? "warning" : "info"}
                density={activePendingApproval ? "spacious" : "default"}
              >
                {activePendingApproval ? (
                  <ComposerBanner.Row
                    layout="approval"
                    data-chat-composer-collapsed-controls="true"
                  >
                    <ComposerBanner.Icon>
                      <ShieldIcon />
                    </ComposerBanner.Icon>
                    <ComposerBanner.Content>
                      <ComposerPendingApprovalPanel
                        approval={activePendingApproval}
                        pendingCount={pendingApprovals.length}
                      />
                    </ComposerBanner.Content>
                    <ComposerBanner.Actions>
                      <ComposerPendingApprovalActions
                        requestId={activePendingApproval.requestId}
                        disabled={!canOperateThread}
                        isResponding={respondingRequestIds.includes(
                          activePendingApproval.requestId,
                        )}
                        options={activePendingApproval.options}
                        canRespond={activePendingApproval.responseCapability === "live"}
                        onRespondToApproval={onRespondToApproval}
                        acceptShortcutLabel={shortcutLabelForCommand(
                          keybindings,
                          "approval.accept",
                          {
                            context: { approvalPending: true },
                          },
                        )}
                      />
                    </ComposerBanner.Actions>
                  </ComposerBanner.Row>
                ) : isPendingUserInputCollapsed ? (
                  <ComposerPendingUserInputPanel
                    cacheNote={pendingCacheNote}
                    pendingUserInputs={pendingUserInputs}
                    disabled={!canOperateThread}
                    collapsed
                    onCollapsedChange={(next) =>
                      setCollapsedPendingUserInputRequestId(
                        next && activePendingUserInput ? activePendingUserInput.requestId : null,
                      )
                    }
                    respondingRequestIds={
                      activePendingIsResponding && activePendingUserInput
                        ? [...respondingRequestIds, activePendingUserInput.requestId]
                        : respondingRequestIds
                    }
                    answers={activePendingDraftAnswers}
                    questionIndex={activePendingQuestionIndex}
                    additionalContext={activePendingAdditionalContext}
                    onToggleOption={onSelectActivePendingUserInputOption}
                    onChangeCustomAnswer={onChangeActivePendingUserInputCustomAnswer}
                    onChangeAdditionalContext={onChangeActivePendingUserInputAdditionalContext}
                    onSelectQuestionIndex={onSelectActivePendingUserInputQuestionIndex}
                    onSkipQuestion={onSkipActivePendingUserInputQuestion}
                    onSubmit={onSubmitActivePendingUserInput}
                    onAdvance={onAdvanceActivePendingUserInput}
                    onDismiss={onDismissActivePendingUserInput}
                  />
                ) : !isComposerCollapsedMobile && showPlanFollowUpPrompt && activeProposedPlan ? (
                  <ComposerPlanFollowUpBanner
                    key={activeProposedPlan.id}
                    planTitle={proposedPlanTitle(activeProposedPlan.planMarkdown) ?? null}
                  />
                ) : null}
              </ComposerBanner.Root>
            </ComposerBanner.Attachment>
          ) : null}
          {/* Keep last: every other tab and card stacks above the task card. */}
          {showTrayRows ? props.taskBar : null}
        </ComposerBanner.Tray>
      </>
      <div className="relative">
        <ComposerSurface.Main
          ref={composerMainSurfaceRef}
          data-inline-resting-controls={restingControlsHost === null ? "true" : undefined}
          data-model-only-strip={
            restingControlsHost?.closest("[data-composer-model-strip]") ? "true" : undefined
          }
          className={ultrathinkFrameClassName}
        >
          <div
            ref={composerSurfaceRef}
            data-chat-composer-surface="true"
            data-chat-composer-mobile-collapsed={isComposerCollapsedMobile ? "true" : "false"}
            className={cn(
              "rounded-2xl transition-[background-color] duration-200",
              "in-data-[thread-context-over]:bg-accent/45 in-data-[thread-context-over]:ring-1 in-data-[thread-context-over]:ring-inset in-data-[thread-context-over]:ring-primary/70",
              isDragOverComposer ? "bg-accent/45 ring-1 ring-inset ring-primary/70" : null,
              projectSelectionRequired ? "opacity-75" : null,
              ultrathinkSurfaceClassName,
            )}
          >
            {isPendingUserInputMerged ? (
              <ComposerPendingUserInputPanel
                merged
                collapsed={false}
                onCollapsedChange={(next) =>
                  setCollapsedPendingUserInputRequestId(
                    next && activePendingUserInput ? activePendingUserInput.requestId : null,
                  )
                }
                voiceSlot={<VoiceSlot host={voiceHost} />}
                submitError={activePendingSubmitError ?? null}
                onClearSubmitError={onClearActivePendingSubmitError}
                cacheNote={pendingCacheNote}
                pendingUserInputs={pendingUserInputs}
                disabled={!canOperateThread}
                respondingRequestIds={
                  activePendingIsResponding && activePendingUserInput
                    ? [...respondingRequestIds, activePendingUserInput.requestId]
                    : respondingRequestIds
                }
                answers={activePendingDraftAnswers}
                questionIndex={activePendingQuestionIndex}
                additionalContext={activePendingAdditionalContext}
                onToggleOption={onSelectActivePendingUserInputOption}
                onChangeCustomAnswer={onChangeActivePendingUserInputCustomAnswer}
                onChangeAdditionalContext={onChangeActivePendingUserInputAdditionalContext}
                onSelectQuestionIndex={onSelectActivePendingUserInputQuestionIndex}
                onSkipQuestion={onSkipActivePendingUserInputQuestion}
                onSubmit={onSubmitActivePendingUserInput}
                onAdvance={onAdvanceActivePendingUserInput}
                onDismiss={onDismissActivePendingUserInput}
              />
            ) : (
              <>
                {showCollapsedMobilePromptRow ? (
                  <div className="flex items-center justify-between gap-2 px-3 py-2">
                    <button
                      type="button"
                      data-chat-composer-transition-prompt="true"
                      className={cn(
                        "relative touch-hit min-w-0 flex-1 bg-transparent p-0 text-left text-sm focus:outline-none",
                        prompt.trim() ? "text-foreground" : "text-placeholder",
                      )}
                      onPointerDown={(event) => event.preventDefault()}
                      onClick={isChoiceOnlyPendingQuestion ? undefined : expandMobileComposer}
                      disabled={isChoiceOnlyPendingQuestion}
                    >
                      <span className="block truncate">
                        {prompt.trim() ||
                          (showProviderUnavailable
                            ? "Add an AI account in Settings"
                            : "Ask anything...")}
                      </span>
                    </button>
                    {collapsedComposerImagePreviews}
                    <VoiceSlot host={voiceHost} />
                    <button
                      type="button"
                      data-chat-composer-transition-actions="true"
                      className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground hover:bg-primary/90 disabled:opacity-64"
                      disabled={collapsedComposerPrimaryActionDisabled}
                      aria-disabled={explainsBlockedSend || undefined}
                      aria-label={collapsedComposerPrimaryActionLabel}
                      onPointerDown={(event) => event.preventDefault()}
                      onClick={(event) => {
                        event.stopPropagation();
                        if (showResumeAction) onResume();
                        // Compacting first only sends from the expanded composer, where the chip shows it.
                        else if (props.resumeCompactionTokens !== null && !props.keepFullHistory)
                          expandMobileComposer();
                        else submitComposer();
                      }}
                    >
                      {showResumeAction ? (
                        <PlayIcon className="size-4 fill-current" aria-hidden="true" />
                      ) : (
                        <svg
                          width="16"
                          height="16"
                          viewBox="0 0 16 16"
                          fill="none"
                          aria-hidden="true"
                        >
                          <path
                            d="M8 3L8 13M8 3L4 7M8 3L12 7"
                            stroke="currentColor"
                            strokeWidth="2"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          />
                        </svg>
                      )}
                    </button>
                  </div>
                ) : null}

                <div
                  ref={setComposerMenuAnchor}
                  data-chat-composer-body="true"
                  className={cn(
                    "relative px-3 pb-2 sm:px-4",
                    "pt-3.5 sm:pt-4",
                    isComposerCollapsedMobile && "hidden",
                    isComposerResting && "py-2 sm:py-2",
                  )}
                >
                  {isStashMenuOpen && !composerMenuOpen && (
                    <ComposerCommandMenuLayer anchor={composerMenuAnchor}>
                      <ComposerStashMenu
                        entries={stashQueue}
                        stashShortcutLabel={shortcutLabelForCommand(keybindings, "composer.stash", {
                          context: {
                            terminalFocus: false,
                            terminalOpen,
                            modelPickerOpen: false,
                          },
                        })}
                        onRestore={restoreStashEntry}
                        onDelete={deleteStashEntry}
                        onClose={() => setIsStashMenuOpen(false)}
                      />
                    </ComposerCommandMenuLayer>
                  )}

                  <div role="status" aria-atomic="true" className="sr-only">
                    {composerSuggestionsVisible && composerMenuItems.length === 0
                      ? isComposerMenuLoading
                        ? composerTriggerKind === "pull-request"
                          ? "Finding the pull request..."
                          : "Searching the project files..."
                        : composerMenuEmptyState
                      : ""}
                  </div>
                  {composerSuggestionsVisible && (
                    <ComposerCommandMenuLayer anchor={composerMenuAnchor}>
                      <ComposerCommandMenu
                        listId={composerSuggestionListId}
                        items={composerMenuItems}
                        resolvedTheme={resolvedTheme}
                        isLoading={isComposerMenuLoading}
                        triggerKind={composerTriggerKind}
                        emptyStateText={composerMenuEmptyState}
                        activeItemId={activeComposerMenuItem?.id ?? null}
                        onHighlightedItemChange={onComposerMenuItemHighlighted}
                        onSelect={onSelectComposerItem}
                        skillFooter={{
                          view: skillPrefs.view,
                          onViewChange: skillPrefs.setView,
                          searching: Boolean(composerTrigger?.query.trim()),
                          starred: skillPrefs.starred,
                          onToggleStar: skillPrefs.toggleStar,
                        }}
                      />
                    </ComposerCommandMenuLayer>
                  )}

                  {!isComposerCollapsedMobile &&
                    pendingUserInputs.length === 0 &&
                    editingQueuedAttachments !== null &&
                    editingQueuedAttachments.length > 0 && (
                      <div className="mb-3 flex flex-wrap gap-2">
                        {editingQueuedAttachments.map(({ attachment, url }) => (
                          <div
                            key={attachment.id}
                            className="relative h-16 w-16 overflow-hidden rounded-lg border border-border/80 bg-background"
                          >
                            {attachment.type === "image" && url ? (
                              <img
                                src={url}
                                alt={attachment.name}
                                className="h-full w-full object-cover"
                              />
                            ) : (
                              <div className="flex h-full w-full items-center justify-center px-1 text-center text-3xs text-secondary-label">
                                {attachment.name}
                              </div>
                            )}
                            <Button
                              variant="media-close"
                              size="icon-xs"
                              className="absolute right-1 top-1"
                              onClick={() => onRemoveEditingQueuedAttachment(attachment.id)}
                              aria-label={`Remove ${attachment.name}`}
                            >
                              <XIcon />
                            </Button>
                          </div>
                        ))}
                      </div>
                    )}

                  {!isComposerCollapsedMobile &&
                    (uncommittedSnapShotIds.length > 0 ||
                      composerVideos.length > 0 ||
                      expandedComposerImages.length > 0) && (
                      <div
                        className={cn(
                          "mb-3 flex max-w-full gap-2",
                          pendingSnapShotIds.length > 0 ||
                            expandedComposerImages.some(
                              (image) => image.source?.kind === "snap-shot",
                            )
                            ? "snap-x snap-proximity overflow-x-auto overscroll-x-contain pb-1 scrollbar-thumb-foreground/18 scrollbar-track-transparent [scrollbar-width:thin] [&::-webkit-scrollbar]:h-2.5 [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:border-3 [&::-webkit-scrollbar-thumb]:border-transparent [&::-webkit-scrollbar-thumb]:bg-foreground/18 [&::-webkit-scrollbar-thumb]:bg-clip-content [&::-webkit-scrollbar-thumb:hover]:bg-foreground/28 [&::-webkit-scrollbar-track]:mx-1 [&::-webkit-scrollbar-track]:bg-transparent"
                            : "flex-wrap",
                        )}
                      >
                        {expandedComposerImages
                          .map((image) => {
                            const upload = supportsAttachmentUploads
                              ? uploadsByImageId[image.id]
                              : undefined;
                            const snapShotAnimationPending =
                              image.source?.kind === "snap-shot" &&
                              pendingSnapShotIdSet.has(image.id);
                            const snapShotArrival =
                              image.source?.kind === "snap-shot" &&
                              shouldAnimateSnapShotArrival(image.source.capturedAt);
                            return (
                              <SnapShotAttachmentFrame
                                key={image.id}
                                data-chat-composer-expanded-image="true"
                                aria-hidden={snapShotAnimationPending || undefined}
                                inert={snapShotAnimationPending || undefined}
                                arrival={snapShotArrival}
                                animateArrival={
                                  settings.snapShotAnimations &&
                                  !snapShotAnimationPending &&
                                  snapShotArrival
                                }
                                animationId={snapShotAnimationPending ? image.id : undefined}
                                animationSource={
                                  snapShotAnimationPending ? image.source : undefined
                                }
                                className={cn(
                                  "group/attachment shrink-0 snap-start bg-background",
                                  image.source?.kind === "snap-shot"
                                    ? SNAP_SHOT_ATTACHMENT_FRAME_CLASS
                                    : "relative h-16 w-16 overflow-hidden rounded-lg border border-border/80",
                                  snapShotAnimationPending && "invisible",
                                )}
                              >
                                {image.previewUrl ? (
                                  <button
                                    type="button"
                                    className="h-full w-full cursor-zoom-in"
                                    aria-label={`Preview ${image.name}`}
                                    onClick={() => {
                                      const preview = buildExpandedImagePreview(
                                        composerImages,
                                        image.id,
                                      );
                                      if (!preview) return;
                                      onExpandImage(preview);
                                    }}
                                  >
                                    <ComposerImageThumbnail
                                      file={image.file}
                                      alt={image.name}
                                      className="h-full w-full object-cover"
                                      fallback={
                                        <span className="flex h-full items-center justify-center px-1 text-3xs text-secondary-label">
                                          {image.name}
                                        </span>
                                      }
                                    />
                                  </button>
                                ) : (
                                  <div className="flex h-full w-full items-center justify-center px-1 text-center text-3xs text-secondary-label">
                                    {image.name}
                                  </div>
                                )}
                                {image.source?.kind === "snap-shot" ? (
                                  <SnapShotAttachmentDetails
                                    source={image.source}
                                    className={cn(
                                      upload?.status === "uploading" && "bottom-4",
                                      upload?.status === "failed" && "bottom-8",
                                    )}
                                  />
                                ) : null}
                                {nonPersistedComposerImageIdSet.has(image.id) && (
                                  <Tooltip>
                                    <TooltipTrigger
                                      render={
                                        <span
                                          role="img"
                                          aria-label="Draft attachment may not persist"
                                          className="absolute left-1 top-1 inline-flex items-center justify-center rounded bg-background/85 p-0.5 text-warning-foreground"
                                        >
                                          <CircleAlertIcon className="size-3" />
                                        </span>
                                      }
                                    />
                                    <TooltipPopup side="top">
                                      The browser could not save this file in the draft. You may
                                      lose it if you leave this page.
                                    </TooltipPopup>
                                  </Tooltip>
                                )}
                                {upload?.status === "uploading" && (
                                  <span className="pointer-events-none absolute inset-x-0 bottom-0 bg-background/85 px-1 text-center text-3xs text-foreground">
                                    {formatAttachmentUploadProgress(upload.progress)}
                                  </span>
                                )}
                                {upload?.status === "failed" && (
                                  <Tooltip>
                                    <TooltipTrigger
                                      render={
                                        <Button
                                          variant="overlay"
                                          size="icon-xs"
                                          className="absolute bottom-1 left-1"
                                          onClick={() =>
                                            retryAttachmentUpload({
                                              environmentId,
                                              image,
                                              draftTarget: attachmentDraftTarget,
                                            })
                                          }
                                          disabled={!canOperateThread}
                                          aria-label={`Retry upload for ${image.name}`}
                                        />
                                      }
                                    >
                                      <RefreshIcon />
                                    </TooltipTrigger>
                                    <TooltipPopup side="top">{upload.reason}</TooltipPopup>
                                  </Tooltip>
                                )}
                                {/* Names this image in the prompt so nearby text is read as its context. */}
                                {!questionAttachmentTarget && (
                                  <span className="absolute bottom-1 right-1 opacity-0 transition-opacity pointer-coarse:opacity-100 group-hover/attachment:opacity-100 group-focus-within/attachment:opacity-100">
                                    <Tooltip>
                                      <TooltipTrigger
                                        render={
                                          <Button
                                            variant="media-close"
                                            size="icon-xs"
                                            onClick={() =>
                                              insertAttachmentReferences([
                                                imageContextReference(image),
                                              ])
                                            }
                                            aria-label={`Reference ${image.name} in message`}
                                          />
                                        }
                                      >
                                        <AtSignIcon />
                                      </TooltipTrigger>
                                      <TooltipPopup side="top">Reference in message</TooltipPopup>
                                    </Tooltip>
                                  </span>
                                )}
                                {/* Snap-shot frames reveal their remove button on hover or focus. */}
                                <span
                                  className={cn(
                                    "absolute right-1 top-1 flex",
                                    image.source?.kind === "snap-shot" &&
                                      "opacity-0 transition-opacity pointer-coarse:opacity-100 group-hover/attachment:opacity-100 group-focus-within/attachment:opacity-100",
                                  )}
                                >
                                  <Button
                                    variant="media-close"
                                    size="icon-xs"
                                    onClick={() => removeComposerImage(image.id)}
                                    aria-label={`Remove ${image.name}`}
                                  >
                                    <XIcon />
                                  </Button>
                                </span>
                              </SnapShotAttachmentFrame>
                            );
                          })
                          .concat(
                            uncommittedSnapShotIds.map((captureId) => (
                              <SnapShotAttachmentFrame
                                key={captureId}
                                aria-hidden="true"
                                animationId={captureId}
                                animationSource={
                                  pendingSnapShotAnimations.find(
                                    (capture) => capture.id === captureId,
                                  )?.source
                                }
                                className={cn(
                                  SNAP_SHOT_ATTACHMENT_FRAME_CLASS,
                                  "invisible shrink-0 snap-start bg-background",
                                )}
                              />
                            )),
                          )}
                        {composerVideos.map((file) => {
                          const fileCanUpload =
                            supportsAttachmentUploads &&
                            maxFileAttachmentBytes !== null &&
                            file.sizeBytes <= maxFileAttachmentBytes;
                          const upload = fileCanUpload ? uploadsByImageId[file.id] : undefined;
                          return (
                            <div
                              key={file.id}
                              className="relative h-16 w-16 shrink-0 snap-start overflow-hidden rounded-lg border border-border/80 bg-black"
                            >
                              <button
                                type="button"
                                className="flex h-full w-full cursor-zoom-in flex-col items-center justify-center gap-1 px-1 text-white"
                                aria-label={`Play ${file.name}`}
                                onClick={() => {
                                  if (file.file !== null) {
                                    const preview = buildExpandedImagePreview([file], file.id);
                                    if (preview) onExpandImage(preview);
                                    return;
                                  }
                                  if (!file.uploadedAttachmentId) return;
                                  onFileOpen({ ...file, id: file.uploadedAttachmentId });
                                }}
                              >
                                {file.file && (
                                  <>
                                    <ComposerVideoThumbnail file={file.file} />
                                    <span className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/70 via-black/10 to-black/10" />
                                  </>
                                )}
                                <PlayIcon className="relative z-10 size-4 fill-current drop-shadow-md" />
                              </button>
                              {upload?.status === "uploading" && (
                                <span className="pointer-events-none absolute inset-x-0 bottom-0 bg-background/85 px-1 text-center text-3xs text-foreground">
                                  {formatAttachmentUploadProgress(upload.progress)}
                                </span>
                              )}
                              {upload?.status === "failed" && (
                                <Tooltip>
                                  <TooltipTrigger
                                    render={
                                      <Button
                                        variant="overlay"
                                        size="icon-xs"
                                        className="absolute bottom-1 left-1"
                                        onClick={() =>
                                          retryAttachmentUpload({
                                            environmentId,
                                            image: file,
                                            draftTarget: attachmentDraftTarget,
                                          })
                                        }
                                        disabled={!canOperateThread}
                                        aria-label={`Retry upload for ${file.name}`}
                                      />
                                    }
                                  >
                                    <RefreshIcon />
                                  </TooltipTrigger>
                                  <TooltipPopup side="top">{upload.reason}</TooltipPopup>
                                </Tooltip>
                              )}
                              <Button
                                variant="media-close"
                                size="icon-xs"
                                className="absolute right-1 top-1"
                                onClick={() => removeComposerFileFromDraft(file.id)}
                                aria-label={`Remove ${file.name}`}
                              >
                                <XIcon />
                              </Button>
                            </div>
                          );
                        })}
                      </div>
                    )}

                  {!isComposerCollapsedMobile && composerOtherFiles.length > 0 && (
                    <div className="mb-3 flex flex-col gap-1">
                      {composerOtherFiles.map((file) => {
                        const fileCanUpload =
                          supportsAttachmentUploads &&
                          maxFileAttachmentBytes !== null &&
                          file.sizeBytes <= maxFileAttachmentBytes;
                        const upload = fileCanUpload ? uploadsByImageId[file.id] : undefined;
                        const needsReattach = composerFileNeedsReattach(file);
                        const canReattachFile =
                          fileStagingLimit !== null && file.sizeBytes <= fileStagingLimit;
                        return (
                          <div
                            key={file.id}
                            className="flex min-w-0 items-center gap-2 py-1 text-sm text-foreground"
                          >
                            <PierreEntryIcon
                              pathValue={file.name}
                              kind="file"
                              theme={resolvedTheme}
                            />
                            <button
                              type="button"
                              disabled={needsReattach}
                              className="min-w-0 flex-1 truncate text-left hover:underline focus-visible:outline-2"
                              onClick={() => setPreviewFileId(file.id)}
                            >
                              {file.name}
                            </button>
                            <span className="shrink-0 text-xs text-secondary-label">
                              {needsReattach
                                ? canReattachFile
                                  ? "Attach it again"
                                  : "Remove it to send"
                                : upload?.status === "uploading"
                                  ? formatAttachmentUploadProgress(upload.progress)
                                  : formatAttachmentSize(file.sizeBytes)}
                            </span>
                            {!needsReattach && upload?.status === "failed" ? (
                              <Tooltip>
                                <TooltipTrigger
                                  render={
                                    <Button
                                      variant="ghost"
                                      size="icon-xs"
                                      onClick={() =>
                                        retryAttachmentUpload({
                                          environmentId,
                                          image: file,
                                          draftTarget: attachmentDraftTarget,
                                        })
                                      }
                                      disabled={!canOperateThread}
                                      aria-label={`Retry upload for ${file.name}`}
                                    />
                                  }
                                >
                                  <RefreshIcon />
                                </TooltipTrigger>
                                <TooltipPopup side="top">{upload.reason}</TooltipPopup>
                              </Tooltip>
                            ) : null}
                            <Button
                              variant="ghost"
                              size="icon-xs"
                              onClick={() => removeComposerFileFromDraft(file.id)}
                              aria-label={`Remove ${file.name}`}
                            >
                              <XIcon />
                            </Button>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  <div
                    className={cn(
                      "relative",
                      isComposerResting && "flex min-w-0 items-center gap-1",
                    )}
                    style={
                      isComposerResting && restingActionsWidth !== null
                        ? { paddingRight: `calc(${restingActionsWidth}px + 1rem)` }
                        : undefined
                    }
                  >
                    {previewFile ? (
                      <Dialog
                        open
                        onOpenChange={(open) => {
                          if (!open) setPreviewFileId(null);
                        }}
                      >
                        <DialogPopup
                          {...composerFloatingLayerProps}
                          className="h-[min(85vh,52rem)] max-w-4xl overflow-hidden"
                          showCloseButton={false}
                        >
                          <DialogTitle className="sr-only">{previewFile.name}</DialogTitle>
                          <Suspense fallback={null}>
                            <AttachmentFilePreview
                              key={previewFile.id}
                              name={previewFile.name}
                              mimeType={previewFile.mimeType}
                              sizeBytes={previewFile.sizeBytes}
                              file={previewFile.file}
                              origin="Draft"
                              {...(previewFile.uploadedAttachmentId &&
                              previewFile.uploadEnvironmentId
                                ? {
                                    asset: {
                                      environmentId: previewFile.uploadEnvironmentId,
                                      attachmentId: previewFile.uploadedAttachmentId,
                                    },
                                  }
                                : {})}
                              onRemove={() => {
                                removeComposerFileFromDraft(previewFile.id);
                                setPreviewFileId(null);
                              }}
                              onClose={() => setPreviewFileId(null)}
                            />
                          </Suspense>
                        </DialogPopup>
                      </Dialog>
                    ) : null}
                    <ComposerContextActionsContext value={composerContextActions}>
                      <ComposerPromptEditor
                        ariaLabel="Message"
                        suggestionListId={composerSuggestionListId}
                        activeSuggestionId={
                          composerSuggestionListVisible && activeComposerMenuItem
                            ? composerSuggestionOptionId(
                                composerSuggestionListId,
                                activeComposerMenuItem.id,
                              )
                            : undefined
                        }
                        editorRef={composerEditorRef}
                        predictionCandidates={
                          composerSuggestionListVisible ? undefined : promptCandidates
                        }
                        dictationPreview={scribeCapture.dictationPreview}
                        dictationActive={scribeCapture.dictationActive}
                        richTextEnabled={settings.composerRichTextEnabled}
                        literalText={isLiteralPendingAnswer}
                        isPathQueryActive={() =>
                          resolveActiveComposerTrigger().trigger?.kind === "path"
                        }
                        value={prompt}
                        cursor={composerCursor}
                        contextRecords={composerContextRecords}
                        buildContextClipboardFragment={buildContextClipboardFragment}
                        importContextFragment={importContextFragment}
                        skills={selectedProviderSkills}
                        containerClassName={cn(isComposerResting && "min-w-0 flex-1")}
                        className={cn(
                          showMobilePendingAnswerActions && "max-sm:pb-12",
                          showExpandWriting && "pr-10",
                          isWritingFullScreen &&
                            "max-h-[calc(var(--app-height,100dvh)-15rem)] min-h-[calc(var(--app-height,100dvh)-15rem)]",
                          "transition-[max-height] duration-300 ease-out motion-reduce:transition-none",
                          isComposerDraftCompacted &&
                            "max-h-[7.5rem] overflow-hidden [mask-image:linear-gradient(to_bottom,black_65%,transparent)]",
                          isComposerResting &&
                            "my-0 max-h-8 min-h-8 overflow-hidden py-0 whitespace-pre! leading-8",
                        )}
                        placeholderClassName={cn(
                          isComposerResting &&
                            "flex items-center overflow-hidden whitespace-nowrap leading-8",
                        )}
                        onChange={onPromptChange}
                        onVisibleSelectionChange={expandComposerForEditorChange}
                        onCommandKeyDown={onComposerCommandKey}
                        onPageScrollKeyDown={onPageScrollKeyDown}
                        onPageScrollKeyUp={onPageScrollKeyUp}
                        onPageScrollRelease={onPageScrollRelease}
                        onCitationSubmitAndSend={submitCitationAndSend}
                        onPaste={onComposerPaste}
                        placeholder={
                          activePendingApproval !== null
                            ? "Send a message to decline and redirect the agent"
                            : showPlanFollowUpPrompt && activeProposedPlan
                              ? "Type changes to the plan, or leave this empty to build it"
                              : projectSelectionRequired
                                ? optionsRow
                                  ? "Choose a project to start a chat"
                                  : "Choose a project above to start a chat"
                                : phase === "disconnected" && optionsRow === null
                                  ? DISCONNECTED_COMPOSER_PLACEHOLDER
                                  : (props.idlePlaceholder ??
                                    "Ask anything. Type @ to add files, $ to use a skill, or / for commands.")
                        }
                        disabled={isConnecting || projectSelectionRequired}
                      />
                    </ComposerContextActionsContext>
                    {showExpandWriting ? (
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label={
                          isWritingFullScreen ? "Leave full screen" : "Write in full screen"
                        }
                        aria-pressed={isWritingFullScreen}
                        className="absolute -top-2 -right-2 size-11"
                        onPointerDown={(event) => event.preventDefault()}
                        onClick={() => setIsWritingFullScreen(!isWritingFullScreen)}
                      >
                        {isWritingFullScreen ? <Minimize2Icon /> : <Maximize2Icon />}
                      </Button>
                    ) : null}
                    {promptDraftStats && (!isMobileViewport || isWritingFullScreen) ? (
                      <Tooltip>
                        <TooltipTrigger
                          render={
                            <div
                              tabIndex={0}
                              data-testid="composer-draft-stats"
                              className="mt-1 text-right text-2xs text-muted-foreground/70 tabular-nums"
                            />
                          }
                        >
                          {formatPromptDraftStats(promptDraftStats)}
                        </TooltipTrigger>
                        <TooltipPopup>
                          {`${promptDraftStats.words.toLocaleString()} words · ${promptDraftStats.lines.toLocaleString()} ${promptDraftStats.lines === 1 ? "line" : "lines"}. The token count is a guess for this message only. The meter next to Send shows the whole chat.`}
                        </TooltipPopup>
                      </Tooltip>
                    ) : null}
                    {isComposerResting ? collapsedComposerImagePreviews : null}
                    {showMobilePendingAnswerActions ? (
                      <div
                        data-chat-composer-mobile-pending-actions="true"
                        className="absolute bottom-0 right-0 flex items-center justify-end gap-1"
                      >
                        <VoiceSlot host={voiceHost} />
                        <ComposerPrimaryActions
                          compact
                          canOperateThread={canOperateThread}
                          pendingAction={pendingPrimaryAction}
                          isRunning={false}
                          canInterrupt={false}
                          showPlanFollowUpPrompt={false}
                          promptHasText={false}
                          isSendBusy={isSendBusy}
                          sendDisabledReason={sendDisabledReason}
                          isConnecting={isConnecting}
                          isEnvironmentUnavailable={
                            environmentUnavailable !== null ||
                            noProviderAvailable ||
                            projectSelectionRequired
                          }
                          isPreparingWorktree={false}
                          hasSendableContent={false}
                          preserveComposerFocusOnPointerDown
                          onPreviousPendingQuestion={onPreviousActivePendingUserInputQuestion}
                          onInterrupt={handleInterruptPrimaryAction}
                          onImplementPlanInNewThread={handleImplementPlanInNewThreadPrimaryAction}
                        />
                      </div>
                    ) : null}
                  </div>
                </div>

                {showRewriteBar ? (
                  <ComposerRewriteBar
                    environmentId={environmentId}
                    readSelection={readRewriteSelection}
                    replace={replaceRewrittenText}
                  />
                ) : null}
                <ComposerPromptLengthValidation
                  message={providerInputSubmissionError ?? composerSubmissionError}
                />

                {/* Bottom toolbar */}
                {isComposerCollapsedMobile || isFooterDeferred ? null : (
                  <div
                    data-chat-composer-footer="true"
                    data-chat-composer-footer-compact={isComposerFooterCompact ? "true" : "false"}
                    className={cn(
                      "flex min-w-0 flex-nowrap items-center justify-between gap-2 overflow-visible px-3 pb-3 sm:px-4 sm:pb-4",
                      pendingUserInputs.length > 0 && "pt-2",
                      isComposerFooterCompact ? "gap-1.5" : "gap-2 sm:gap-0",
                      showMobilePendingAnswerActions && "hidden sm:flex",
                      isComposerResting &&
                        "absolute right-px z-10 h-12 w-auto gap-0 py-0 sm:gap-0 sm:py-0",
                      isComposerResting &&
                        (showInlineRestingControls ? "bottom-[calc(2rem+1px)]" : "bottom-px"),
                    )}
                  >
                    <div
                      ref={optionsRow ? undefined : expandedControlsLayout.attachControls}
                      data-chat-composer-controls="left"
                      data-chat-composer-footer-controls="true"
                      className={cn(
                        "relative -m-1 -ms-3.5 flex min-w-0 flex-1 items-center gap-1 overflow-x-auto p-1 ps-3.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden",
                        isComposerResting && "hidden",
                        optionsRow && "max-sm:[&_button]:h-11 max-sm:[&_button]:min-w-11",
                      )}
                    >
                      {isMobileViewport && !showProviderUnavailable ? (
                        <>
                          {attachActions}
                          {props.projectPicker}
                          <PhoneChatSettings
                            model={
                              resolveContextWindowModelDisplayName(
                                selectedModelSelection,
                                modelOptionsByInstance,
                              ) ?? "Model"
                            }
                            effort={modelTraits.effortLabel ?? null}
                            stacked={optionsRow !== null}
                            // The model command opens the picker, which lives in this sheet.
                            open={isPhoneSettingsOpen || isComposerModelPickerOpen}
                            onOpenChange={setIsPhoneSettingsOpen}
                            onHandoff={onHandoff}
                            handoffDisabled={handoffUnavailable || isSendBusy || isConnecting}
                            controls={composerControls}
                            workspace={props.phoneWorkspaceRows}
                          />
                        </>
                      ) : composerControlsCollapsed ? null : optionsRow ? (
                        <>
                          {attachActions}
                          {props.projectPicker}
                        </>
                      ) : (
                        composerControls
                      )}
                    </div>

                    {/* Right side: send / stop button */}
                    <div
                      ref={setRestingActionsElement}
                      data-chat-composer-actions="right"
                      data-chat-composer-transition-actions="true"
                      data-chat-composer-primary-actions-compact={
                        isComposerPrimaryActionsCompact ? "true" : "false"
                      }
                      className={cn(
                        "flex flex-nowrap items-center justify-end",
                        optionsRow
                          ? "min-w-0 gap-1 max-sm:gap-0 max-sm:[&_button]:h-11 max-sm:[&_button]:min-w-11"
                          : "shrink-0 gap-2",
                      )}
                    >
                      {isMobileViewport || (optionsRow && !isComposerResting)
                        ? null
                        : attachActions}
                      {optionsRow ? (
                        <>
                          {routeKind === "draft" ? null : contextActions}
                          {isMobileViewport && !showProviderUnavailable ? null : composerControls}
                          {settingsControlsHost ? (
                            <ComposerOptionsButton
                              open={optionsRow.open}
                              fullAccess={compatibleRuntimeMode === "full-access"}
                              onOpenChange={optionsRow.onOpenChange}
                            />
                          ) : null}
                        </>
                      ) : null}
                      {showMobilePendingAnswerActions ? null : <VoiceSlot host={voiceHost} />}
                      {optionsRow ? null : contextActions}
                      <ComposerFooterPrimaryActions
                        compact={isComposerResting || isComposerPrimaryActionsCompact}
                        canOperateThread={canOperateThread}
                        pendingAction={pendingPrimaryAction}
                        isRunning={phase === "running"}
                        canInterrupt={canInterrupt}
                        followUpBehavior={followUpBehavior}
                        stopShortcutLabel={shortcutLabelForCommand(keybindings, "thread.stop", {
                          context: { turnRunning: true },
                        })}
                        alternateShortcutLabel={shortcutLabelForCommand(
                          keybindings,
                          "composer.sendAlternate",
                          {
                            context: {
                              composerFocus: true,
                              draftThreadRoute: routeKind === "draft",
                              turnRunning: true,
                            },
                          },
                        )}
                        showPlanFollowUpPrompt={
                          pendingUserInputs.length === 0 && showPlanFollowUpPrompt
                        }
                        promptHasText={prompt.trim().length > 0}
                        isSendBusy={isSendBusy}
                        sendDisabledReason={sendDisabledReason}
                        isConnecting={isConnecting}
                        isEnvironmentUnavailable={
                          environmentUnavailable !== null ||
                          noProviderAvailable ||
                          projectSelectionRequired
                        }
                        explainsBlockedSend={explainsBlockedSend}
                        isPreparingWorktree={isPreparingWorktree}
                        hasSendableContent={composerSendState.hasSendableContent}
                        canResume={showResumeAction}
                        preserveComposerFocusOnPointerDown={isMobileViewport || isComposerResting}
                        isEditingQueuedMessage={isEditingQueuedMessage}
                        onSubmitMessage={handleSubmitMessage}
                        onResume={onResume}
                        onPreviousPendingQuestion={onPreviousActivePendingUserInputQuestion}
                        onInterrupt={handleInterruptPrimaryAction}
                        onImplementPlanInNewThread={handleImplementPlanInNewThreadPrimaryAction}
                        compactBeforeSendTokens={props.resumeCompactionTokens}
                        keepFullHistory={props.keepFullHistory}
                        onToggleKeepFullHistory={props.onToggleKeepFullHistory}
                      />
                    </div>
                  </div>
                )}
                {showInlineRestingControls ? (
                  <div className="h-8">
                    <div
                      ref={setInlineRestingControlsHost}
                      className="absolute bottom-2 inset-x-4 min-w-0"
                    >
                      <div
                        ref={restingComposerControlsRef}
                        data-chat-composer-resting-controls="true"
                        aria-hidden={restingControlsVisible ? undefined : true}
                        inert={restingControlsVisible ? undefined : true}
                        className={cn(
                          "relative flex w-max min-w-0 max-w-full items-center gap-1 text-muted-foreground/70 [&_button]:text-xs!",
                          !restingControlsVisible && "invisible",
                        )}
                      >
                        {composerControls}
                      </div>
                    </div>
                  </div>
                ) : null}
              </>
            )}
          </div>
        </ComposerSurface.Main>
      </div>
      {createPortal(
        <ComposerVoiceButton
          key={`${environmentId}:${activeThreadId ?? draftId}`}
          environmentId={environmentId}
          globalTrigger
          onHoldChange={setIsDictationHeld}
          disabled={!canOperateThread}
          onText={insertDictation}
          captureTargetKey={scribeCapture.targetKey}
          getCaptureKeyterms={getCaptureKeyterms}
        />,
        voiceHost,
      )}
    </form>
  );
});
