import {
  type ModelSelection,
  type ProviderDriverKind,
  type ProviderInstanceId,
  type ProviderOptionSelection,
  type ScopedThreadRef,
  type ServerProviderModel,
} from "@t3tools/contracts";
import { ChevronDownIcon, GaugeIcon } from "lucide-react";
import { memo } from "react";
import { cn } from "~/lib/utils";
import { type DraftId, useComposerDraftStore } from "../../composerDraftStore";
import {
  applyModelTraitChange,
  type ModelTraitChange,
  type ModelTraits,
  resolveModelTraits,
} from "../../modelTraits";
import { Badge } from "../ui/badge";
import {
  Menu,
  MenuGroup,
  MenuPopup,
  MenuRadioGroup,
  MenuRadioItem,
  MenuSeparator as MenuDivider,
  MenuTrigger,
} from "../ui/menu";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import { ComposerControl, ComposerControlIcon, type ComposerControlSize } from "./ComposerControl";
import { useComposerMenuProps } from "./composerEventScope";
import { useComposerMenuState } from "./useComposerMenuState";

type ProviderOptions = ReadonlyArray<ProviderOptionSelection>;

export type TraitsPersistence =
  | {
      threadRef?: ScopedThreadRef;
      draftId?: DraftId;
      onModelOptionsChange?: never;
    }
  | {
      threadRef?: undefined;
      onModelOptionsChange: (nextOptions: ProviderOptions | undefined) => void;
    };

export function hasTraitPersistenceTarget(persistence: TraitsPersistence): boolean {
  if ("onModelOptionsChange" in persistence) {
    return true;
  }
  return persistence.threadRef !== undefined || persistence.draftId !== undefined;
}

/**
 * Shared React adapter that runs `applyModelTraitChange` and writes the resulting
 * prompt and model-option mutations back to the draft store or settings callback.
 */
export function useModelTraitChangeHandler({
  traits,
  instanceId,
  model,
  onPromptChange,
  ...persistence
}: {
  traits: ModelTraits;
  instanceId?: ProviderInstanceId;
  model: string | null | undefined;
  onPromptChange: (prompt: string) => void;
} & TraitsPersistence): (change: ModelTraitChange) => void {
  const setProviderModelOptions = useComposerDraftStore((store) => store.setProviderModelOptions);

  return (change: ModelTraitChange) => {
    const mutation = applyModelTraitChange(traits, change);
    if (!mutation) return;
    if (mutation.prompt !== undefined) {
      onPromptChange(mutation.prompt);
    }
    if (mutation.modelOptions === undefined) return;
    if ("onModelOptionsChange" in persistence) {
      persistence.onModelOptionsChange(mutation.modelOptions.value);
      return;
    }
    const threadTarget = persistence.threadRef ?? persistence.draftId;
    if (!threadTarget) {
      return;
    }
    setProviderModelOptions(threadTarget, traits.provider, mutation.modelOptions.value, {
      ...(instanceId ? { instanceId } : {}),
      model,
      persistSticky: true,
    });
  };
}

function DefaultBadge() {
  return (
    <Badge variant="outline" size="sm" className="min-w-0">
      Default
    </Badge>
  );
}

interface TraitsPickerProps {
  provider: ProviderDriverKind;
  instanceId?: ProviderInstanceId;
  models: ReadonlyArray<ServerProviderModel>;
  model: string | null | undefined;
  prompt: string;
  onPromptChange: (prompt: string) => void;
  modelOptions?: ProviderOptions | null | undefined;
  reportedModelSelection?: ModelSelection | null | undefined;
  allowPromptInjectedEffort?: boolean;
  planModeEnabled: boolean;
  triggerClassName?: string;
  isComposerOwned?: boolean;
  size?: ComposerControlSize;
  hidden?: boolean;
  disabled?: boolean;
}

const TraitsMenuContent = memo(function TraitsMenuContentImpl(
  props: {
    traits: ModelTraits;
    instanceId?: ProviderInstanceId;
    model: string | null | undefined;
    onPromptChange: (prompt: string) => void;
  } & TraitsPersistence,
) {
  const { traits } = props;
  const onTraitChange = useModelTraitChangeHandler(props);

  if (!traits.hasAnyControls) {
    return null;
  }

  if (traits.modelIsUnavailable) {
    return (
      <>
        {traits.descriptors.map((descriptor, index) => {
          const value = traits.currentLabels[descriptor.id];
          if (!value) return null;
          return (
            <div key={descriptor.id}>
              {index > 0 ? <MenuDivider /> : null}
              <MenuGroup>
                <div className="px-2 pt-1.5 pb-1 font-medium text-muted-foreground text-xs">
                  {descriptor.label}
                </div>
                <div className="px-2 pb-1.5 text-muted-foreground/80 text-xs">{value}</div>
              </MenuGroup>
            </div>
          );
        })}
      </>
    );
  }

  const primaryId = traits.slots.primarySelect?.id ?? null;

  return (
    <>
      {traits.selectDescriptors.map((descriptor, index) => {
        const isPrimary = descriptor.id === primaryId;
        const selectedValue = traits.currentSelectValues[descriptor.id] ?? "";

        return (
          <div key={descriptor.id}>
            {index > 0 ? <MenuDivider /> : null}
            <MenuGroup>
              <div className="px-2 pt-1.5 pb-1 font-medium text-muted-foreground text-xs">
                {descriptor.label}
              </div>
              {traits.ultrathink.inBodyText && isPrimary ? (
                <div className="px-2 pb-1.5 text-muted-foreground/80 text-xs">
                  Your prompt contains &quot;ultrathink&quot; in the text. Remove it to change this
                  option.
                </div>
              ) : null}
              <MenuRadioGroup
                value={selectedValue}
                onValueChange={(value) =>
                  onTraitChange({ kind: "select", descriptorId: descriptor.id, value })
                }
              >
                {descriptor.options.map((option) => (
                  <MenuRadioItem
                    key={option.id}
                    value={option.id}
                    hideIndicator
                    // Base UI keeps radio menus open by default. Close on pick so
                    // the traits menu behaves like the model picker.
                    closeOnClick
                    disabled={traits.ultrathink.inBodyText && isPrimary}
                  >
                    <span className="flex w-full min-w-0 flex-col">
                      <span className="flex min-w-0 items-center gap-1">
                        <span className="min-w-0 truncate">{option.label}</span>
                        {option.isDefault ? <DefaultBadge /> : null}
                      </span>
                      {option.description ? (
                        <span className="max-w-56 text-pretty text-muted-foreground/80 text-xs">
                          {option.description}
                        </span>
                      ) : null}
                    </span>
                  </MenuRadioItem>
                ))}
              </MenuRadioGroup>
            </MenuGroup>
          </div>
        );
      })}
      {traits.booleanDescriptors.map((descriptor, index) => {
        const selectedValue = traits.currentBooleanValues[descriptor.id] ? "on" : "off";

        return (
          <div key={descriptor.id}>
            {index > 0 || traits.selectDescriptors.length > 0 ? <MenuDivider /> : null}
            <MenuGroup>
              <div className="px-2 py-1.5 font-medium text-muted-foreground text-xs">
                {descriptor.label}
              </div>
              <MenuRadioGroup
                value={selectedValue}
                onValueChange={(value) =>
                  onTraitChange({
                    kind: "boolean",
                    descriptorId: descriptor.id,
                    value: value === "on",
                  })
                }
              >
                {(["on", "off"] as const).map((value) => (
                  <MenuRadioItem key={value} value={value} hideIndicator closeOnClick>
                    <span className="flex w-full min-w-0 items-center justify-between gap-3">
                      <span>{value === "on" ? "On" : "Off"}</span>
                    </span>
                  </MenuRadioItem>
                ))}
              </MenuRadioGroup>
            </MenuGroup>
          </div>
        );
      })}
    </>
  );
});

export const TraitsPicker = memo(function TraitsPicker({
  provider,
  instanceId,
  models,
  model,
  prompt,
  onPromptChange,
  modelOptions,
  reportedModelSelection,
  allowPromptInjectedEffort = true,
  planModeEnabled,
  triggerClassName,
  isComposerOwned,
  size = "sm",
  hidden = false,
  disabled = false,
  ...persistence
}: TraitsPickerProps & TraitsPersistence) {
  // Settings pickers edit saved explicit defaults, so global defaultReasoningEffort does not apply.
  const traits = resolveModelTraits({
    provider,
    ...(instanceId ? { instanceId } : {}),
    models,
    model,
    prompt,
    modelOptions,
    reportedModelSelection,
    allowPromptInjectedEffort,
    defaultReasoningEffort: null,
    planModeEnabled,
  });

  return (
    <TraitsMenu
      traits={traits}
      {...(instanceId ? { instanceId } : {})}
      model={model}
      onPromptChange={onPromptChange}
      triggerClassName={triggerClassName}
      isComposerOwned={isComposerOwned}
      size={size}
      hidden={hidden}
      disabled={disabled}
      {...persistence}
    />
  );
});

/** The effort menu for traits that the caller already resolved, such as the message box. */
export const TraitsMenu = memo(function TraitsMenu({
  traits,
  instanceId,
  model,
  onPromptChange,
  triggerClassName,
  isComposerOwned,
  size = "sm",
  hidden = false,
  disabled = false,
  ...persistence
}: {
  traits: ModelTraits;
  instanceId?: ProviderInstanceId;
  model: string | null | undefined;
  onPromptChange: (prompt: string) => void;
  triggerClassName?: string | undefined;
  isComposerOwned?: boolean | undefined;
  size?: ComposerControlSize;
  hidden?: boolean;
  disabled?: boolean;
} & TraitsPersistence) {
  const composerFloatingLayerProps = useComposerMenuProps();
  const [isMenuOpen, setIsMenuOpen] = useComposerMenuState(hidden || disabled);

  if (!traits.hasAnyControls) {
    return null;
  }

  // The message box names the speed on its model button already.
  const triggerLabel = isComposerOwned
    ? (traits.effortLabel ?? traits.triggerLabel)
    : traits.triggerLabel;
  const isCodexStyle = traits.provider === "codex";

  return (
    <Menu
      open={isMenuOpen}
      onOpenChange={(open) => {
        setIsMenuOpen(open && !disabled);
      }}
    >
      <Tooltip>
        <TooltipTrigger
          render={
            <MenuTrigger
              render={
                <ComposerControl
                  disabled={disabled}
                  aria-label={triggerLabel}
                  data-composer-shortcut={isComposerOwned ? "composer.effort" : undefined}
                  size={size}
                  className={cn(
                    isCodexStyle
                      ? "min-w-0 max-w-40 shrink justify-start overflow-hidden whitespace-nowrap sm:max-w-48"
                      : "shrink-0 whitespace-nowrap",
                    triggerClassName,
                  )}
                />
              }
            />
          }
        >
          {isCodexStyle ? (
            <span
              className={cn(
                "flex min-w-0 w-full items-center",
                size === "xs" ? "gap-1" : "gap-1.5",
              )}
            >
              <ComposerControlIcon
                icon={GaugeIcon}
                size={size}
                className="hidden [[data-composer-block-icon-only=true]_&]:block"
              />
              <span data-composer-control-label className="min-w-0 truncate">
                {triggerLabel}
              </span>
            </span>
          ) : (
            <>
              <ComposerControlIcon
                icon={GaugeIcon}
                size={size}
                className="hidden [[data-composer-block-icon-only=true]_&]:block"
              />
              <span data-composer-control-label>{triggerLabel}</span>
            </>
          )}
          {isComposerOwned ? <ChevronDownIcon aria-hidden className="size-3.5 shrink-0" /> : null}
        </TooltipTrigger>
        <TooltipPopup side="top">{triggerLabel}</TooltipPopup>
      </Tooltip>
      <MenuPopup align="start" {...(isComposerOwned ? composerFloatingLayerProps : {})}>
        <TraitsMenuContent
          traits={traits}
          {...(instanceId ? { instanceId } : {})}
          model={model}
          onPromptChange={onPromptChange}
          {...persistence}
        />
      </MenuPopup>
    </Menu>
  );
});
