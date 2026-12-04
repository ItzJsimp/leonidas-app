import type {
  EnvironmentId,
  ModelSelection,
  PreviewAnnotationPayload,
  ProviderDriverKind,
  ProviderInstanceId,
  ProviderInteractionMode,
  ProviderOptionSelection,
  RuntimeMode,
  RuntimeRequestId,
  ScopedThreadRef,
  ServerProvider,
  ThreadId,
  ThreadContextRecord,
} from "@t3tools/contracts";
import type { UnifiedSettings } from "@t3tools/contracts/settings";
import { createModelSelection, isClaudeUltrathinkPrompt } from "@t3tools/shared/model";
import {
  type Dispatch,
  type SetStateAction,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import {
  type ComposerFileAttachment,
  type ComposerImageAttachment,
  type ComposerThreadDraftState,
  type DraftId,
  deriveEffectiveComposerModelState,
  type EffectiveComposerModelState,
  useComposerDraftStore,
  useEffectiveComposerModelState,
} from "../../composerDraftStore";
import type { TerminalContextDraft } from "../../lib/terminalContext";
import { resolveModelTraits } from "../../modelTraits";
import { questionAttachmentDraftId } from "../../questionAttachments";
import {
  applyProviderInstanceSettings,
  deriveProviderInstanceEntries,
  NO_PROVIDER_MODEL_SELECTION,
  type ProviderInstanceEntry,
  sortProviderInstanceEntries,
} from "../../providerInstances";
import type { ReviewCommentContext } from "../../reviewCommentContext";
import type { PendingApproval, PendingUserInput } from "../../session-logic";
import {
  getAntigravitySendBlockReason,
  resolveComposerInteractionMode,
  resolveComposerProviderSelection,
} from "../ChatView.logic";
import {
  type ComposerTypingGuardController,
  createComposerTypingGuardController,
} from "./composerTypingGuard";
import { hasProviderSetup } from "./ProviderStatusBanner";

const ALL_RUNTIME_MODES: ReadonlyArray<RuntimeMode> = [
  "approval-required",
  "auto-accept-edits",
  "auto",
  "full-access",
];
const EMPTY_PROVIDER_MODELS: ReadonlyArray<ServerProvider["models"][number]> = [];
const EMPTY_HELD_REQUEST_IDS: ReadonlySet<string> = new Set();

export interface ComposerPendingProgressSnapshot {
  readonly customAnswer: string;
  readonly activeQuestion: {
    readonly id: string;
  } | null;
}

export interface ComposerSessionInput {
  readonly composerDraftTarget: ScopedThreadRef | DraftId;
  readonly environmentId: EnvironmentId;
  readonly routeKind: "server" | "draft";
  readonly activeThreadId: ThreadId | null;
  readonly activeRuntimeProviderInstanceId: ProviderInstanceId | undefined;
  readonly providerStatuses: ReadonlyArray<ServerProvider>;
  readonly providerCatalogKnown: boolean;
  readonly settings: UnifiedSettings;
  readonly lockedProvider: ProviderDriverKind | null;
  readonly activeThreadModelSelection: ModelSelection | null | undefined;
  readonly activeProjectDefaultModelSelection: ModelSelection | null | undefined;
  readonly reportedModelSelection?: ModelSelection | null | undefined;
  readonly requestedInteractionMode: ProviderInteractionMode;
  readonly runtimeMode: RuntimeMode;
  readonly multipleModelSelections: ReadonlyArray<ModelSelection> | null;
  readonly onMultipleModelSelectionsChange: Dispatch<
    SetStateAction<ReadonlyArray<ModelSelection> | null>
  >;
  readonly pendingApprovals: ReadonlyArray<PendingApproval>;
  readonly pendingUserInputs: ReadonlyArray<PendingUserInput>;
  readonly activePendingProgress: ComposerPendingProgressSnapshot | null;
}

export interface ComposerSendContext {
  readonly answeringPendingUserInput: boolean;
  readonly shownPendingApprovalIds: ReadonlyArray<RuntimeRequestId>;
  readonly prompt: string;
  readonly images: ComposerImageAttachment[];
  readonly files: ComposerFileAttachment[];
  readonly terminalContexts: TerminalContextDraft[];
  readonly previewAnnotations: PreviewAnnotationPayload[];
  readonly reviewComments: ReviewCommentContext[];
  readonly threadContexts: ThreadContextRecord[];
  readonly selectedPromptEffort: string | null;
  readonly selectedModelOptionsForDispatch: ReadonlyArray<ProviderOptionSelection> | undefined;
  readonly selectedModelSelection: ModelSelection;
  readonly multipleModelSelections: ReadonlyArray<ModelSelection> | null;
  readonly providerAvailable: boolean;
  readonly selectedProvider: ProviderDriverKind;
  readonly selectedModel: string;
  readonly selectedProviderModels: ReadonlyArray<ServerProvider["models"][number]>;
  readonly interactionMode: ProviderInteractionMode;
  readonly interactionModeEnabled: boolean;
}

export interface ComposerSession {
  readonly providerInstanceEntries: ReadonlyArray<ProviderInstanceEntry>;
  readonly selectedProviderEntry: ProviderInstanceEntry | undefined;
  readonly selectedInstanceId: ProviderInstanceId;
  readonly selectedProvider: ProviderDriverKind;
  readonly selectedModel: string;
  readonly selectedProviderModels: ReadonlyArray<ServerProvider["models"][number]>;
  readonly modelOptions: EffectiveComposerModelState["modelOptions"];
  readonly interactionMode: ProviderInteractionMode;
  readonly interactionModeEnabled: boolean;
  readonly runtimeMode: RuntimeMode;
  readonly compatibleRuntimeMode: RuntimeMode;
  readonly compatibleRuntimeModes: ReadonlyArray<RuntimeMode>;
  readonly lockedProvider: ProviderDriverKind | null;
  readonly lockedContinuationGroupKey: string | null;
  readonly unavailableProviderInstanceId: ProviderInstanceId | null | undefined;
  readonly noProviderAvailable: boolean;
  readonly providerCatalogPending: boolean;
  readonly showProviderUnavailable: boolean;
  readonly providerSetupInstanceId: ProviderInstanceId | undefined;
  readonly providerSendBlockReason: string | null;
  readonly activeThreadModelSelection: ModelSelection | null | undefined;
  readonly reportedModelSelection: ModelSelection | null | undefined;
  readonly multipleModelSelections: ReadonlyArray<ModelSelection> | null;
  readonly setMultipleModelSelections: Dispatch<
    SetStateAction<ReadonlyArray<ModelSelection> | null>
  >;
  readonly typingGuard: ComposerTypingGuardController;
  readonly readSendSnapshot: () => ComposerSendContext;
}

export function resolveSessionQuestionAttachmentTarget(input: {
  readonly environmentId: EnvironmentId;
  readonly activeThreadId: ThreadId | null;
  readonly pendingUserInput: PendingUserInput | null;
  readonly activePendingProgress: ComposerPendingProgressSnapshot | null;
}): DraftId | null {
  if (
    input.activeThreadId === null ||
    input.pendingUserInput === null ||
    input.activePendingProgress?.activeQuestion == null
  ) {
    return null;
  }
  return questionAttachmentDraftId(
    input.environmentId,
    input.activeThreadId,
    input.pendingUserInput.requestId,
    input.activePendingProgress.activeQuestion.id,
  );
}

type ComposerSessionProviderInput = Pick<
  ComposerSessionInput,
  | "providerStatuses"
  | "settings"
  | "activeRuntimeProviderInstanceId"
  | "activeThreadModelSelection"
  | "activeProjectDefaultModelSelection"
  | "lockedProvider"
  | "providerCatalogKnown"
  | "multipleModelSelections"
  | "runtimeMode"
  | "requestedInteractionMode"
>;

function resolveComposerSessionProviders(
  input: ComposerSessionProviderInput,
  draftActiveProvider: ProviderInstanceId | null,
) {
  const providerInstanceEntries = sortProviderInstanceEntries(
    applyProviderInstanceSettings(
      deriveProviderInstanceEntries(input.providerStatuses),
      input.settings,
      null,
    ),
  );
  const {
    selectedProviderEntry,
    requestedDriverKind,
    lockedContinuationGroupKey,
    unavailableProviderInstanceId,
  } = resolveComposerProviderSelection({
    entries: providerInstanceEntries,
    candidateInstanceIds: [
      draftActiveProvider,
      input.activeRuntimeProviderInstanceId,
      input.activeThreadModelSelection?.instanceId,
      input.activeProjectDefaultModelSelection?.instanceId,
    ],
    lockedProvider: input.lockedProvider,
    lockedInstanceId:
      input.activeRuntimeProviderInstanceId ?? input.activeThreadModelSelection?.instanceId,
  });
  const selectedInstanceId =
    selectedProviderEntry?.instanceId ?? NO_PROVIDER_MODEL_SELECTION.instanceId;
  const noProviderAvailable =
    selectedProviderEntry === undefined && input.multipleModelSelections === null;
  // Before the catalog arrives, every thread resolves to "no provider". Send
  // stays blocked either way; only the chrome waits, keeping the picker with
  // the thread's own selection instead of swapping in the setup button and
  // back once the catalog lands.
  const providerCatalogPending = noProviderAvailable && !input.providerCatalogKnown;
  const showProviderUnavailable = noProviderAvailable && !providerCatalogPending;
  const providerSetupInstanceId = noProviderAvailable
    ? (unavailableProviderInstanceId ??
      (input.lockedProvider === null
        ? providerInstanceEntries.find((entry) => hasProviderSetup(entry.snapshot))?.instanceId
        : undefined))
    : undefined;
  const selectedProvider: ProviderDriverKind =
    selectedProviderEntry?.driverKind ?? requestedDriverKind;
  const selectedProviderModels = selectedProviderEntry?.models ?? EMPTY_PROVIDER_MODELS;
  const supportedRuntimeModes = selectedProviderEntry?.snapshot.supportedRuntimeModes;
  const compatibleRuntimeModes =
    supportedRuntimeModes && supportedRuntimeModes.length > 0
      ? ALL_RUNTIME_MODES.filter((mode) => supportedRuntimeModes.includes(mode))
      : ALL_RUNTIME_MODES;
  // Older threads can contain a mode their current provider no longer offers.
  // Display the provider's first supported mode, which is also its safe legacy
  // fallback, without mutating persisted state until the user makes a choice.
  const compatibleRuntimeMode = compatibleRuntimeModes.includes(input.runtimeMode)
    ? input.runtimeMode
    : (compatibleRuntimeModes[0] ?? input.runtimeMode);
  const { enabled: interactionModeEnabled, interactionMode } = resolveComposerInteractionMode({
    planModeEnabled: input.settings.planModeEnabled,
    provider: selectedProviderEntry?.snapshot ?? null,
    interactionMode: input.requestedInteractionMode,
  });

  return {
    providerInstanceEntries,
    selectedProviderEntry,
    selectedInstanceId,
    selectedProvider,
    selectedProviderModels,
    lockedContinuationGroupKey,
    unavailableProviderInstanceId,
    noProviderAvailable,
    providerCatalogPending,
    showProviderUnavailable,
    providerSetupInstanceId,
    compatibleRuntimeModes,
    compatibleRuntimeMode,
    interactionMode,
    interactionModeEnabled,
  };
}

export interface ReadComposerSendSnapshotDeps {
  readonly getComposerDraft?: (
    target: ScopedThreadRef | DraftId,
  ) => ComposerThreadDraftState | null;
  readonly heldRequestIds?: ReadonlySet<string>;
}

export function readComposerSendSnapshot(
  input: ComposerSessionInput,
  deps?: ReadComposerSendSnapshotDeps,
): ComposerSendContext {
  const getComposerDraft =
    deps?.getComposerDraft ??
    ((target: ScopedThreadRef | DraftId) =>
      useComposerDraftStore.getState().getComposerDraft(target));
  const heldRequestIds = deps?.heldRequestIds ?? EMPTY_HELD_REQUEST_IDS;

  const firstPendingUserInput = input.pendingUserInputs[0] ?? null;
  const holdingUserInput =
    firstPendingUserInput !== null && heldRequestIds.has(firstPendingUserInput.requestId);
  const effectivePendingUserInput = holdingUserInput ? null : firstPendingUserInput;
  const effectivePendingProgress = holdingUserInput ? null : input.activePendingProgress;

  const threadDraft = getComposerDraft(input.composerDraftTarget);
  const questionAttachmentTarget = resolveSessionQuestionAttachmentTarget({
    environmentId: input.environmentId,
    activeThreadId: input.activeThreadId,
    pendingUserInput: effectivePendingUserInput,
    activePendingProgress: effectivePendingProgress,
  });
  const attachmentDraft = questionAttachmentTarget
    ? getComposerDraft(questionAttachmentTarget)
    : threadDraft;

  const resolved = resolveComposerSessionProviders(input, threadDraft?.activeProvider ?? null);

  const { modelOptions, selectedModel } = deriveEffectiveComposerModelState({
    draft: threadDraft,
    providers: input.providerStatuses,
    selectedProvider: resolved.selectedProvider,
    selectedInstanceId: resolved.selectedInstanceId,
    threadModelSelection: input.activeThreadModelSelection,
    projectModelSelection: input.activeProjectDefaultModelSelection,
    settings: input.settings,
  });
  const providerSendBlockReason = getAntigravitySendBlockReason(
    resolved.selectedProviderEntry?.snapshot,
    selectedModel,
  );
  const threadPrompt = threadDraft?.prompt ?? "";
  const ultrathinkPrompt = isClaudeUltrathinkPrompt(threadPrompt) ? threadPrompt : "";
  const modelTraits = resolveModelTraits({
    provider: resolved.selectedProvider,
    instanceId: resolved.selectedInstanceId,
    model: selectedModel,
    models: resolved.selectedProviderModels,
    modelOptions: modelOptions?.[resolved.selectedInstanceId],
    reportedModelSelection: input.reportedModelSelection,
    prompt: ultrathinkPrompt,
    defaultReasoningEffort: input.settings.defaultReasoningEffort,
    planModeEnabled: input.settings.planModeEnabled,
  });
  const selectedModelSelection = createModelSelection(
    resolved.selectedInstanceId,
    selectedModel,
    modelTraits.modelOptionsForDispatch,
  );

  return {
    answeringPendingUserInput: effectivePendingProgress !== null,
    shownPendingApprovalIds: input.pendingApprovals
      .map((approval) => approval.requestId)
      .filter((requestId) => !heldRequestIds.has(requestId)),
    prompt:
      effectivePendingProgress !== null ? effectivePendingProgress.customAnswer : threadPrompt,
    images: attachmentDraft?.images ?? [],
    files: attachmentDraft?.files ?? [],
    terminalContexts: threadDraft?.terminalContexts ?? [],
    previewAnnotations: threadDraft?.previewAnnotations ?? [],
    reviewComments: threadDraft?.reviewComments ?? [],
    threadContexts: threadDraft?.threadContexts ?? [],
    selectedPromptEffort: modelTraits.promptEffort,
    selectedModelOptionsForDispatch: modelTraits.modelOptionsForDispatch,
    selectedModelSelection,
    multipleModelSelections:
      input.routeKind === "draft" && input.multipleModelSelections !== null
        ? input.multipleModelSelections.map((selection) =>
            selection.instanceId === selectedModelSelection.instanceId &&
            selection.model === selectedModelSelection.model
              ? selectedModelSelection
              : selection,
          )
        : null,
    providerAvailable:
      input.multipleModelSelections !== null ||
      (!resolved.noProviderAvailable && providerSendBlockReason === null),
    selectedProvider: resolved.selectedProvider,
    selectedModel,
    selectedProviderModels: resolved.selectedProviderModels,
    interactionMode: resolved.interactionMode,
    interactionModeEnabled: resolved.interactionModeEnabled,
  };
}

function useResolvedComposerSessionProviders(
  composerDraftTarget: ScopedThreadRef | DraftId,
  providerStatuses: ReadonlyArray<ServerProvider>,
  settings: UnifiedSettings,
  activeRuntimeProviderInstanceId: ProviderInstanceId | undefined,
  activeThreadModelSelection: ModelSelection | null | undefined,
  activeProjectDefaultModelSelection: ModelSelection | null | undefined,
  lockedProvider: ProviderDriverKind | null,
  providerCatalogKnown: boolean,
  multipleModelSelections: ReadonlyArray<ModelSelection> | null,
  runtimeMode: RuntimeMode,
  requestedInteractionMode: ProviderInteractionMode,
) {
  const draftActiveProvider = useComposerDraftStore(
    (state) => state.getComposerDraft(composerDraftTarget)?.activeProvider ?? null,
  );
  return resolveComposerSessionProviders(
    {
      providerStatuses,
      settings,
      activeRuntimeProviderInstanceId,
      activeThreadModelSelection,
      activeProjectDefaultModelSelection,
      lockedProvider,
      providerCatalogKnown,
      multipleModelSelections,
      runtimeMode,
      requestedInteractionMode,
    },
    draftActiveProvider,
  );
}

export function useComposerSession(input: ComposerSessionInput): ComposerSession {
  const {
    composerDraftTarget,
    activeRuntimeProviderInstanceId,
    providerStatuses,
    providerCatalogKnown,
    settings,
    lockedProvider,
    activeThreadModelSelection,
    activeProjectDefaultModelSelection,
    reportedModelSelection,
    requestedInteractionMode,
    runtimeMode,
    multipleModelSelections,
    onMultipleModelSelectionsChange,
  } = input;

  const [typingGuard] = useState(createComposerTypingGuardController);
  useEffect(() => () => typingGuard.dispose(), [typingGuard]);

  const latestInputRef = useRef<ComposerSessionInput>(input);
  useLayoutEffect(() => {
    latestInputRef.current = input;
  }, [input]);

  const resolved = useResolvedComposerSessionProviders(
    composerDraftTarget,
    providerStatuses,
    settings,
    activeRuntimeProviderInstanceId,
    activeThreadModelSelection,
    activeProjectDefaultModelSelection,
    lockedProvider,
    providerCatalogKnown,
    multipleModelSelections,
    runtimeMode,
    requestedInteractionMode,
  );
  const { modelOptions, selectedModel } = useEffectiveComposerModelState({
    threadRef: composerDraftTarget,
    providers: providerStatuses,
    selectedProvider: resolved.selectedProvider,
    selectedInstanceId: resolved.selectedInstanceId,
    threadModelSelection: activeThreadModelSelection,
    projectModelSelection: activeProjectDefaultModelSelection,
    settings,
  });
  const providerSendBlockReason = getAntigravitySendBlockReason(
    resolved.selectedProviderEntry?.snapshot,
    selectedModel,
  );
  const readSendSnapshot = () =>
    readComposerSendSnapshot(latestInputRef.current, {
      heldRequestIds: typingGuard.getHeldRequestIds(),
    });

  return {
    providerInstanceEntries: resolved.providerInstanceEntries,
    selectedProviderEntry: resolved.selectedProviderEntry,
    selectedInstanceId: resolved.selectedInstanceId,
    selectedProvider: resolved.selectedProvider,
    selectedModel,
    selectedProviderModels: resolved.selectedProviderModels,
    modelOptions,
    interactionMode: resolved.interactionMode,
    interactionModeEnabled: resolved.interactionModeEnabled,
    runtimeMode,
    compatibleRuntimeMode: resolved.compatibleRuntimeMode,
    compatibleRuntimeModes: resolved.compatibleRuntimeModes,
    lockedProvider,
    lockedContinuationGroupKey: resolved.lockedContinuationGroupKey,
    unavailableProviderInstanceId: resolved.unavailableProviderInstanceId,
    noProviderAvailable: resolved.noProviderAvailable,
    providerCatalogPending: resolved.providerCatalogPending,
    showProviderUnavailable: resolved.showProviderUnavailable,
    providerSetupInstanceId: resolved.providerSetupInstanceId,
    providerSendBlockReason,
    activeThreadModelSelection,
    reportedModelSelection,
    multipleModelSelections,
    setMultipleModelSelections: onMultipleModelSelectionsChange,
    typingGuard,
    readSendSnapshot,
  };
}
