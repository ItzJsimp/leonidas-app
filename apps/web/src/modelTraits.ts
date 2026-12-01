import {
  type ModelCapabilities,
  type ModelSelection,
  type ProviderDriverKind,
  type ProviderInstanceId,
  type ProviderOptionDescriptor,
  type ProviderOptionSelection,
  type ServerProviderModel,
} from "@t3tools/contracts";
import { REASONING_EFFORT_OPTION_IDS } from "@t3tools/client-runtime/state/thread-execution";
import {
  applyClaudePromptEffortPrefix,
  buildExplicitProviderOptionSelectionsFromDescriptors,
  buildProviderOptionSelectionsFromDescriptors,
  getProviderOptionCurrentLabel,
  getProviderOptionCurrentValue,
  getProviderOptionDescriptors,
  isClaudeUltrathinkPrompt,
  normalizeModelSlug,
} from "@t3tools/shared/model";
import { getTraitsSpeedDisplay } from "./components/chat/traitsSpeed.logic";
import { getProviderModelCapabilities } from "./providerModels";

export type ModelTraitSelectDescriptor = Extract<ProviderOptionDescriptor, { type: "select" }>;
export type ModelTraitBooleanDescriptor = Extract<ProviderOptionDescriptor, { type: "boolean" }>;

export interface ModelTraitSlots {
  readonly primarySelect: ModelTraitSelectDescriptor | null;
  readonly effort: ModelTraitSelectDescriptor | null;
  readonly fastMode: ModelTraitBooleanDescriptor | null;
  readonly thinking: ModelTraitBooleanDescriptor | null;
  readonly contextWindow: ModelTraitSelectDescriptor | null;
  readonly agent: ModelTraitSelectDescriptor | null;
}

export interface ModelTraitUltrathinkState {
  readonly active: boolean;
  readonly promptControlled: boolean;
  readonly inBodyText: boolean;
}

export interface ModelTraitsInput {
  readonly provider: ProviderDriverKind;
  readonly instanceId?: ProviderInstanceId | undefined;
  readonly model: string | null | undefined;
  readonly models: ReadonlyArray<ServerProviderModel>;
  readonly modelOptions: ReadonlyArray<ProviderOptionSelection> | null | undefined;
  readonly reportedModelSelection?: ModelSelection | null | undefined;
  readonly prompt?: string | undefined;
  readonly allowPromptInjectedEffort?: boolean | undefined;
  readonly defaultReasoningEffort: string | null;
  readonly planModeEnabled: boolean;
}

export interface ModelTraits {
  readonly provider: ProviderDriverKind;
  readonly prompt: string;
  readonly promptEffort: string | null;
  readonly modelOptionsForDispatch: ReadonlyArray<ProviderOptionSelection> | undefined;
  /** Set only while fast mode or a fast service tier is active. */
  readonly speedIcon?: "fast" | "ultrafast";
  /** Display label for the active effort level, such as "High" or "Ultrathink". */
  readonly effortLabel?: string;
  /** Combined display label for compact trait triggers. */
  readonly triggerLabel: string;
  readonly ultrathink: ModelTraitUltrathinkState;
  readonly descriptors: ReadonlyArray<ProviderOptionDescriptor>;
  readonly selectDescriptors: ReadonlyArray<ModelTraitSelectDescriptor>;
  readonly booleanDescriptors: ReadonlyArray<ModelTraitBooleanDescriptor>;
  readonly slots: ModelTraitSlots;
  readonly currentSelectValues: Readonly<Record<string, string | null>>;
  readonly currentBooleanValues: Readonly<Record<string, boolean>>;
  readonly currentLabels: Readonly<Record<string, string | undefined>>;
  readonly currentEffortId: string | null;
  readonly hasAnyControls: boolean;
  readonly modelIsUnavailable: boolean;
}

export type ModelTraitChange =
  | { readonly kind: "select"; readonly descriptorId: string; readonly value: string }
  | { readonly kind: "boolean"; readonly descriptorId: string; readonly value: boolean }
  | { readonly kind: "clear"; readonly descriptorId: string };

export interface ModelTraitMutation {
  readonly prompt?: string;
  readonly modelOptions?: {
    readonly value: ReadonlyArray<ProviderOptionSelection> | undefined;
  };
}

const ULTRATHINK_PROMPT_PREFIX = "Ultrathink:\n";

const SAVED_OPTION_LABELS: Readonly<Record<string, string>> = {
  agent: "AI mode",
  effort: "Effort",
  reasoningEffort: "Reasoning effort",
  variant: "Reasoning",
};

const REASONING_SELECT_DESCRIPTOR_IDS: ReadonlySet<string> = new Set([
  ...REASONING_EFFORT_OPTION_IDS,
  "thinking",
]);

function savedOptionLabel(id: string): string {
  return (
    SAVED_OPTION_LABELS[id] ??
    id.replace(/([a-z0-9])([A-Z])/g, "$1 $2").replace(/^./, (character) => character.toUpperCase())
  );
}

function buildUnavailableModelOptionDescriptors(
  selections: ReadonlyArray<ProviderOptionSelection> | null | undefined,
): ReadonlyArray<ProviderOptionDescriptor> {
  return (selections ?? []).map((selection) =>
    typeof selection.value === "boolean"
      ? {
          id: selection.id,
          label: savedOptionLabel(selection.id),
          type: "boolean" as const,
          currentValue: selection.value,
        }
      : {
          id: selection.id,
          label: savedOptionLabel(selection.id),
          type: "select" as const,
          options: [{ id: selection.value, label: selection.value }],
          currentValue: selection.value,
        },
  );
}

/**
 * Cursor ACP can report `fastMode: true` as the provider default. Leonidas treats
 * Fast as active only when the user chooses it. Otherwise inject an explicit `false`
 * so new chats stay Normal and the send path overwrites any prior Fast session.
 */
function withImplicitFastModeDefault(
  caps: ModelCapabilities,
  modelOptions: ReadonlyArray<ProviderOptionSelection> | null | undefined,
): ReadonlyArray<ProviderOptionSelection> | undefined {
  const hasExplicitFastMode = modelOptions?.some((selection) => selection.id === "fastMode");
  if (hasExplicitFastMode) {
    return modelOptions ?? undefined;
  }
  const hasFastModeDescriptor = caps.optionDescriptors?.some(
    (descriptor) => descriptor.type === "boolean" && descriptor.id === "fastMode",
  );
  if (!hasFastModeDescriptor) {
    return modelOptions ?? undefined;
  }
  return [...(modelOptions ?? []), { id: "fastMode", value: false }];
}

/**
 * Starts a model on the user's default reasoning effort when no level is picked yet.
 * An explicit pick in `modelOptions` always wins. Models without that level keep
 * their own default.
 */
function withDefaultReasoningEffort(
  caps: ModelCapabilities,
  modelOptions: ReadonlyArray<ProviderOptionSelection> | undefined,
  defaultEffort: string | null,
): ReadonlyArray<ProviderOptionSelection> | undefined {
  if (defaultEffort === null) return modelOptions;
  const descriptor = caps.optionDescriptors?.find(
    (candidate) =>
      candidate.type === "select" && REASONING_EFFORT_OPTION_IDS.includes(candidate.id),
  );
  if (
    !descriptor ||
    descriptor.type !== "select" ||
    modelOptions?.some((selection) => selection.id === descriptor.id) ||
    !descriptor.options.some((option) => option.id === defaultEffort)
  ) {
    return modelOptions;
  }
  return [...(modelOptions ?? []), { id: descriptor.id, value: defaultEffort }];
}

function replaceDescriptorCurrentValue(
  descriptors: ReadonlyArray<ProviderOptionDescriptor>,
  descriptorId: string,
  currentValue: string | boolean,
): ReadonlyArray<ProviderOptionDescriptor> {
  return descriptors.map((descriptor) =>
    descriptor.id !== descriptorId
      ? descriptor
      : descriptor.type === "boolean"
        ? {
            ...descriptor,
            ...(typeof currentValue === "boolean" ? { currentValue } : {}),
          }
        : {
            ...descriptor,
            ...(typeof currentValue === "string" ? { currentValue } : {}),
          },
  );
}

function getDescriptorStringValue(
  descriptor: ModelTraitSelectDescriptor | null,
  selection: ModelSelection | null,
  reportedSelection: ModelSelection | null | undefined,
): string | null {
  if (!descriptor) {
    return null;
  }
  const value = getProviderOptionCurrentValue(descriptor, selection, reportedSelection);
  return typeof value === "string" ? value : null;
}

function buildTriggerLabel(input: {
  readonly provider: ProviderDriverKind;
  readonly descriptors: ReadonlyArray<ProviderOptionDescriptor>;
  readonly primarySelectDescriptorId: string | null;
  readonly ultrathinkPromptControlled: boolean;
  readonly modelSelection: ModelSelection | null;
  readonly reportedModelSelection: ModelSelection | null | undefined;
}): string {
  let fastModeFallbackLabel: string | null = null;
  let speedLabel: string | null = null;
  let reasoningLabelIndex = -1;
  const labels: Array<string> = [];

  for (const descriptor of input.descriptors) {
    const speedDisplay = getTraitsSpeedDisplay(input.provider, descriptor);
    if (speedDisplay) {
      speedLabel =
        speedDisplay.speedIcon === "ultrafast"
          ? "Ultrafast"
          : speedDisplay.speedIcon === "fast"
            ? "Fast"
            : null;
      fastModeFallbackLabel = speedDisplay.label;
      continue;
    }

    const label =
      input.ultrathinkPromptControlled && descriptor.id === input.primarySelectDescriptorId
        ? "Ultrathink"
        : descriptor.type === "boolean"
          ? `${descriptor.label} ${descriptor.currentValue === true ? "On" : "Off"}`
          : getProviderOptionCurrentLabel(
              descriptor,
              input.modelSelection,
              input.reportedModelSelection,
            );

    if (typeof label === "string" && label.length > 0) {
      if (
        reasoningLabelIndex === -1 &&
        descriptor.type === "select" &&
        REASONING_SELECT_DESCRIPTOR_IDS.has(descriptor.id)
      ) {
        reasoningLabelIndex = labels.length;
      }
      labels.push(label);
    }
  }

  if (labels.length === 0 && fastModeFallbackLabel !== null) {
    return fastModeFallbackLabel;
  }
  if (speedLabel) {
    if (reasoningLabelIndex >= 0) {
      labels[reasoningLabelIndex] = `${labels[reasoningLabelIndex]} ${speedLabel}`;
    } else {
      labels.push(speedLabel);
    }
  }
  return labels.join(" · ");
}

function buildCurrentMaps(input: {
  readonly descriptors: ReadonlyArray<ProviderOptionDescriptor>;
  readonly primarySelectId: string | null;
  readonly ultrathinkPromptControlled: boolean;
  readonly modelSelection: ModelSelection | null;
  readonly reportedModelSelection: ModelSelection | null | undefined;
}): {
  readonly currentSelectValues: Readonly<Record<string, string | null>>;
  readonly currentBooleanValues: Readonly<Record<string, boolean>>;
  readonly currentLabels: Readonly<Record<string, string | undefined>>;
} {
  const currentSelectValues: Record<string, string | null> = {};
  const currentBooleanValues: Record<string, boolean> = {};
  const currentLabels: Record<string, string | undefined> = {};

  for (const descriptor of input.descriptors) {
    currentLabels[descriptor.id] = getProviderOptionCurrentLabel(
      descriptor,
      input.modelSelection,
      input.reportedModelSelection,
    );
    if (descriptor.type === "select") {
      currentSelectValues[descriptor.id] =
        input.ultrathinkPromptControlled && descriptor.id === input.primarySelectId
          ? "ultrathink"
          : getDescriptorStringValue(
              descriptor,
              input.modelSelection,
              input.reportedModelSelection,
            );
    } else {
      currentBooleanValues[descriptor.id] = descriptor.currentValue === true;
    }
  }

  return { currentSelectValues, currentBooleanValues, currentLabels };
}

function extractSlots(
  selectDescriptors: ReadonlyArray<ModelTraitSelectDescriptor>,
  booleanDescriptors: ReadonlyArray<ModelTraitBooleanDescriptor>,
): ModelTraitSlots {
  return {
    primarySelect: selectDescriptors[0] ?? null,
    effort:
      selectDescriptors.find((descriptor) => REASONING_EFFORT_OPTION_IDS.includes(descriptor.id)) ??
      null,
    fastMode: booleanDescriptors.find((descriptor) => descriptor.id === "fastMode") ?? null,
    thinking: booleanDescriptors.find((descriptor) => descriptor.id === "thinking") ?? null,
    contextWindow:
      selectDescriptors.find((descriptor) => descriptor.id === "contextWindow") ?? null,
    agent: selectDescriptors.find((descriptor) => descriptor.id === "agent") ?? null,
  };
}

export function resolveModelTraits(input: ModelTraitsInput): ModelTraits {
  const {
    provider,
    instanceId,
    model,
    models,
    modelOptions,
    reportedModelSelection,
    prompt = "",
    allowPromptInjectedEffort = true,
    defaultReasoningEffort,
    planModeEnabled,
  } = input;

  const modelIsUnavailable =
    provider === "opencode" &&
    !models.some((candidate) => candidate.slug === normalizeModelSlug(model, provider));

  if (modelIsUnavailable) {
    const preservedOptions = modelOptions?.filter(
      (option) => planModeEnabled || option.id !== "agent" || option.value !== "plan",
    );
    const modelOptionsForDispatch =
      preservedOptions && preservedOptions.length > 0 ? preservedOptions : undefined;
    const descriptors = buildUnavailableModelOptionDescriptors(preservedOptions);
    const selectDescriptors = descriptors.filter(
      (descriptor): descriptor is ModelTraitSelectDescriptor => descriptor.type === "select",
    );
    const booleanDescriptors = descriptors.filter(
      (descriptor): descriptor is ModelTraitBooleanDescriptor => descriptor.type === "boolean",
    );
    const slots = extractSlots(selectDescriptors, booleanDescriptors);
    const modelSelection: ModelSelection | null =
      instanceId && model ? { instanceId, model, options: preservedOptions ?? [] } : null;
    const { currentSelectValues, currentBooleanValues, currentLabels } = buildCurrentMaps({
      descriptors,
      primarySelectId: slots.primarySelect?.id ?? null,
      ultrathinkPromptControlled: false,
      modelSelection,
      reportedModelSelection,
    });
    const triggerLabel = buildTriggerLabel({
      provider,
      descriptors,
      primarySelectDescriptorId: slots.primarySelect?.id ?? null,
      ultrathinkPromptControlled: false,
      modelSelection,
      reportedModelSelection,
    });

    return {
      provider,
      prompt,
      promptEffort: null,
      modelOptionsForDispatch,
      triggerLabel,
      ultrathink: {
        active: false,
        promptControlled: false,
        inBodyText: false,
      },
      descriptors,
      selectDescriptors,
      booleanDescriptors,
      slots,
      currentSelectValues,
      currentBooleanValues,
      currentLabels,
      currentEffortId: getDescriptorStringValue(
        slots.effort,
        modelSelection,
        reportedModelSelection,
      ),
      hasAnyControls: descriptors.length > 0,
      modelIsUnavailable: true,
    };
  }

  const caps = getProviderModelCapabilities(models, model, provider, planModeEnabled);
  const selections = withDefaultReasoningEffort(
    caps,
    withImplicitFastModeDefault(caps, modelOptions),
    defaultReasoningEffort,
  );
  const descriptors = getProviderOptionDescriptors({ caps, selections });
  const selectDescriptors = descriptors.filter(
    (descriptor): descriptor is ModelTraitSelectDescriptor => descriptor.type === "select",
  );
  const booleanDescriptors = descriptors.filter(
    (descriptor): descriptor is ModelTraitBooleanDescriptor => descriptor.type === "boolean",
  );
  const slots = extractSlots(selectDescriptors, booleanDescriptors);
  const modelSelection: ModelSelection | null =
    instanceId && model ? { instanceId, model, options: selections ?? [] } : null;

  const promptValue = getProviderOptionCurrentValue(slots.primarySelect);
  const promptEffort = typeof promptValue === "string" ? promptValue : null;

  const ultrathinkPromptControlled =
    allowPromptInjectedEffort &&
    (slots.primarySelect?.promptInjectedValues?.length ?? 0) > 0 &&
    isClaudeUltrathinkPrompt(prompt);
  const ultrathinkInBodyText =
    ultrathinkPromptControlled && isClaudeUltrathinkPrompt(prompt.replace(/^Ultrathink:\s*/i, ""));

  const speedIcon = descriptors
    .map((descriptor) => getTraitsSpeedDisplay(provider, descriptor)?.speedIcon)
    .find((icon) => icon != null);

  const effortLabel = ultrathinkPromptControlled
    ? "Ultrathink"
    : getProviderOptionCurrentLabel(slots.effort, modelSelection, reportedModelSelection);

  const { currentSelectValues, currentBooleanValues, currentLabels } = buildCurrentMaps({
    descriptors,
    primarySelectId: slots.primarySelect?.id ?? null,
    ultrathinkPromptControlled,
    modelSelection,
    reportedModelSelection,
  });

  const triggerLabel = buildTriggerLabel({
    provider,
    descriptors,
    primarySelectDescriptorId: slots.primarySelect?.id ?? null,
    ultrathinkPromptControlled,
    modelSelection,
    reportedModelSelection,
  });

  const hasAnyControls =
    slots.primarySelect !== null ||
    slots.thinking !== null ||
    slots.fastMode !== null ||
    slots.contextWindow !== null ||
    slots.agent !== null;

  return {
    provider,
    prompt,
    promptEffort,
    modelOptionsForDispatch: buildExplicitProviderOptionSelectionsFromDescriptors(
      descriptors,
      selections,
    ),
    ...(speedIcon ? { speedIcon } : {}),
    ...(effortLabel ? { effortLabel } : {}),
    triggerLabel,
    ultrathink: {
      active: ultrathinkPromptControlled,
      promptControlled: ultrathinkPromptControlled,
      inBodyText: ultrathinkInBodyText,
    },
    descriptors,
    selectDescriptors,
    booleanDescriptors,
    slots,
    currentSelectValues,
    currentBooleanValues,
    currentLabels,
    currentEffortId: getDescriptorStringValue(slots.effort, modelSelection, reportedModelSelection),
    hasAnyControls,
    modelIsUnavailable: false,
  };
}

export function applyModelTraitChange(
  traits: ModelTraits,
  change: ModelTraitChange,
): ModelTraitMutation | null {
  if (change.kind === "select") {
    if (!change.value) return null;
    const descriptor = traits.selectDescriptors.find(
      (candidate) => candidate.id === change.descriptorId,
    );
    if (!descriptor) return null;

    if (descriptor.promptInjectedValues?.includes(change.value)) {
      const nextPrompt =
        traits.prompt.trim().length === 0
          ? ULTRATHINK_PROMPT_PREFIX
          : applyClaudePromptEffortPrefix(traits.prompt, "ultrathink");
      return nextPrompt === traits.prompt ? null : { prompt: nextPrompt };
    }

    const isPrimary = descriptor.id === traits.slots.primarySelect?.id;
    if (isPrimary && traits.ultrathink.inBodyText) return null;

    const nextPrompt =
      isPrimary && traits.ultrathink.promptControlled
        ? traits.prompt.replace(/^Ultrathink:\s*/i, "")
        : traits.prompt;
    const nextOptions = buildProviderOptionSelectionsFromDescriptors(
      replaceDescriptorCurrentValue(traits.descriptors, descriptor.id, change.value),
    );
    return {
      ...(nextPrompt !== traits.prompt ? { prompt: nextPrompt } : {}),
      modelOptions: { value: nextOptions },
    };
  }

  if (change.kind === "boolean") {
    const descriptor = traits.booleanDescriptors.find(
      (candidate) => candidate.id === change.descriptorId,
    );
    if (!descriptor) return null;
    const nextOptions = buildProviderOptionSelectionsFromDescriptors(
      replaceDescriptorCurrentValue(traits.descriptors, descriptor.id, change.value),
    );
    return {
      modelOptions: { value: nextOptions },
    };
  }

  const hasDescriptor = traits.descriptors.some(
    (candidate) => candidate.id === change.descriptorId,
  );
  if (!hasDescriptor) return null;
  const remainingDescriptors = traits.descriptors.filter(
    (candidate) => candidate.id !== change.descriptorId,
  );
  return {
    modelOptions: {
      value: buildProviderOptionSelectionsFromDescriptors(remainingDescriptors),
    },
  };
}
