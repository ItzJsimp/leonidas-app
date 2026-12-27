import { isElementOfAnyWindow, useOwnerWindow } from "~/lib/ownerWindow";
import { BoxIcon, ChevronDownIcon } from "lucide-react";
import { PHONE_ROW_CLASS, PhoneRowContent } from "./phoneSettingsRow";
import {
  ANTIGRAVITY_DEFAULT_MODEL,
  getProviderReadiness,
  type ProviderInstanceId,
  type EnvironmentId,
  type ProviderDriverKind,
  type ResolvedKeybindingsConfig,
} from "@t3tools/contracts";
import { memo, useDeferredValue, useEffect, useRef, useState, type ReactNode } from "react";
import { serverEnvironment } from "../../state/server";
import { useAtomCommand } from "../../state/use-atom-command";
import { useNowMinute } from "../../hooks/useNowMinute";
import { Badge } from "../ui/badge";
import { Popover, PopoverPopup, PopoverTrigger } from "../ui/popover";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import { cn } from "~/lib/utils";
import { ModelPickerContent, resolveModelPickerSelectedModel } from "./ModelPickerContent";
import { ChatGptSharingControl } from "./ChatGptSharingControl";
import { ProviderInstanceIcon } from "./ProviderInstanceIcon";
import {
  ModelEsque,
  getTriggerDisplayModelLabel,
  getTriggerDisplayModelName,
} from "./providerIconUtils";
import { shouldShowInstanceBadge, type ProviderInstanceEntry } from "../../providerInstances";
import { ComposerControl, type ComposerControlSize } from "./ComposerControl";
import { TraitsSpeedIcon } from "./TraitsSpeed";
import { useComposerMenuProps } from "./composerEventScope";
import { shortcutLabelForCommand } from "../../keybindings";
import { claimProviderCheck } from "./providerCheckThrottle";

/** A model hidden in settings has no option, but its account still knows the name. */
function modelNameWithoutOption(entry: ProviderInstanceEntry | null | undefined, slug: string) {
  const model = entry?.models.find((candidate) => candidate.slug === slug);
  return model ? getTriggerDisplayModelName(model) : slug;
}

/** Stops the page behind the open picker from scrolling. */
function holdPageStill(view: Window): () => void {
  const { documentElement, body } = view.document;
  const previousDocumentOverscrollBehavior = documentElement.style.overscrollBehavior;
  const previousBodyOverflow = body.style.overflow;
  const previousBodyPaddingRight = body.style.paddingRight;
  const scrollbarWidth = view.innerWidth - documentElement.clientWidth;

  documentElement.style.overscrollBehavior = "contain";
  body.style.overflow = "hidden";
  if (scrollbarWidth > 0) {
    body.style.paddingRight = `${scrollbarWidth}px`;
  }

  const shouldAllowOverlayScroll = (target: EventTarget | null) => {
    return isElementOfAnyWindow(target) && target.closest("[data-model-picker-content]");
  };
  const preventBackgroundWheel = (event: WheelEvent) => {
    if (shouldAllowOverlayScroll(event.target)) {
      return;
    }
    event.preventDefault();
  };
  const preventBackgroundTouchMove = (event: TouchEvent) => {
    if (shouldAllowOverlayScroll(event.target)) {
      return;
    }
    event.preventDefault();
  };

  view.document.addEventListener("wheel", preventBackgroundWheel, {
    capture: true,
    passive: false,
  });
  view.document.addEventListener("touchmove", preventBackgroundTouchMove, {
    capture: true,
    passive: false,
  });

  return () => {
    view.document.removeEventListener("wheel", preventBackgroundWheel, { capture: true });
    view.document.removeEventListener("touchmove", preventBackgroundTouchMove, { capture: true });
    documentElement.style.overscrollBehavior = previousDocumentOverscrollBehavior;
    body.style.overflow = previousBodyOverflow;
    body.style.paddingRight = previousBodyPaddingRight;
  };
}

export const ProviderModelPicker = memo(function ProviderModelPicker(props: {
  environmentId: EnvironmentId | null;
  activeInstanceId: ProviderInstanceId;
  model: string;
  selectedModels?: ReadonlyArray<{ instanceId: ProviderInstanceId; model: string }>;
  onToggleModel?: (instanceId: ProviderInstanceId, model: string) => void;
  lockedProvider: ProviderDriverKind | null;
  lockedContinuationGroupKey?: string | null;
  instanceEntries: ReadonlyArray<ProviderInstanceEntry>;
  keybindings?: ResolvedKeybindingsConfig;
  modelOptionsByInstance: ReadonlyMap<ProviderInstanceId, ReadonlyArray<ModelEsque>>;
  activeProviderIconClassName?: string;
  instanceIndicatorBackground?: string;
  size?: ComposerControlSize;
  compact?: boolean;
  isComposerOwned?: boolean;
  disabled?: boolean;
  terminalOpen?: boolean;
  open?: boolean;
  triggerClassName?: string;
  /** The trigger is a row of the phone chat settings sheet. */
  row?: boolean;
  /** Ends the trigger with an arrow, like the other choices beside it. */
  chevron?: boolean;
  /** Composer-only: a column shown right of the model list, such as the effort levels. */
  reasoningColumn?: ReactNode;
  /** Aggregate settings can show a neutral value without claiming one provider is selected. */
  triggerLabel?: string;
  /** Shown after the model name while fast mode is on. */
  speedIcon?: "fast" | "ultrafast" | undefined;
  /** The chosen effort level, shown after a divider that follows the model name. */
  effortLabel?: string | undefined;
  triggerAriaLabel?: string;
  onOpenChange?: (open: boolean) => void;
  onOpenProviderSetup?: (instanceId: ProviderInstanceId) => void;
  getModelDisabledReason?: (instanceId: ProviderInstanceId, model: string) => string | null;
  onInstanceModelChange: (instanceId: ProviderInstanceId, model: string) => void;
}) {
  const composerFloatingLayerProps = useComposerMenuProps();
  const escapeClosedRef = useRef(false);
  const view = useOwnerWindow();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const [uncontrolledIsMenuOpen, setUncontrolledIsMenuOpen] = useState(false);
  const isMenuOpen = props.open ?? uncontrolledIsMenuOpen;
  // The tap paints the open popup first and the model list right after. On a slow phone the list
  // took about 500 ms, and the tap felt stuck for that long.
  const listOpen = useDeferredValue(isMenuOpen);
  const size = props.size ?? "sm";

  const activeEntry =
    props.instanceEntries.find((entry) => entry.instanceId === props.activeInstanceId) ?? null;

  const activeInstanceId = props.activeInstanceId;
  const nowMinute = useNowMinute();
  const readiness = getProviderReadiness(activeEntry?.snapshot, {
    nowMs: Date.parse(`${nowMinute}:00Z`),
  });
  const refresh = useAtomCommand(serverEnvironment.refreshProviders, {
    reportFailure: false,
    reportDefect: false,
  });
  useEffect(() => {
    if (!props.environmentId || props.triggerLabel !== undefined) return;
    const environmentId = props.environmentId;
    let disposed = false;
    let refreshing = false;
    async function check() {
      if (disposed || refreshing || document.visibilityState === "hidden") return;
      if (!claimProviderCheck(`${environmentId}:${activeInstanceId}`, Date.now())) return;
      refreshing = true;
      try {
        await refresh({ environmentId, input: { instanceId: activeInstanceId } });
      } finally {
        refreshing = false;
      }
    }
    void check();
    const timer = window.setInterval(() => void check(), 60_000);
    view.addEventListener("focus", check);
    return () => {
      disposed = true;
      window.clearInterval(timer);
      view.removeEventListener("focus", check);
    };
  }, [props.environmentId, props.triggerLabel, activeInstanceId, refresh, view]);
  const selectedInstanceOptions = props.modelOptionsByInstance.get(activeInstanceId) ?? [];
  const selectedModel =
    resolveModelPickerSelectedModel({
      driverKind: activeEntry?.driverKind,
      model: props.model,
      options: selectedInstanceOptions,
    }) ??
    (activeEntry?.driverKind === "opencode" || activeEntry?.driverKind === "antigravity"
      ? undefined
      : selectedInstanceOptions[0]);
  const triggerTitle = selectedModel
    ? getTriggerDisplayModelName(selectedModel)
    : props.model === ANTIGRAVITY_DEFAULT_MODEL
      ? "Choose model"
      : modelNameWithoutOption(activeEntry, props.model) || "Choose model";
  const triggerLabel = selectedModel
    ? `${getTriggerDisplayModelLabel(selectedModel)}${selectedModel.isUnavailable ? " (Unavailable)" : ""}`
    : triggerTitle;
  const showInstanceBadge =
    activeEntry !== null && shouldShowInstanceBadge(activeEntry, props.instanceEntries);

  const setIsMenuOpen = (open: boolean) => {
    props.onOpenChange?.(open);
    if (props.open === undefined) {
      setUncontrolledIsMenuOpen(open);
    }
  };

  useEffect(() => {
    if (!isMenuOpen) {
      return;
    }

    return holdPageStill(view);
  }, [isMenuOpen, view]);

  const handleInstanceModelChange = (instanceId: ProviderInstanceId, model: string) => {
    if (props.disabled) return;
    props.onInstanceModelChange(instanceId, model);
    // The composer picker stays open so you can pick a model, then its effort.
    if (!props.isComposerOwned) setIsMenuOpen(false);
  };

  const shortcutLabel = props.keybindings
    ? shortcutLabelForCommand(props.keybindings, "modelPicker.toggle")
    : null;
  const selectedEntries = props.selectedModels?.map((selection) => {
    const entry = props.instanceEntries.find(
      (candidate) => candidate.instanceId === selection.instanceId,
    );
    const model = resolveModelPickerSelectedModel({
      driverKind: entry?.driverKind,
      model: selection.model,
      options: props.modelOptionsByInstance.get(selection.instanceId) ?? [],
    });
    return {
      ...selection,
      entry,
      label: model
        ? `${getTriggerDisplayModelName(model)}${model.isUnavailable ? " (Unavailable)" : ""}`
        : modelNameWithoutOption(entry, selection.model),
    };
  });
  const multipleLabel = selectedEntries
    ? selectedEntries.length === 0
      ? "Choose models"
      : `${selectedEntries
          .slice(0, 2)
          .map((selection) => selection.label)
          .join(", ")}${selectedEntries.length > 2 ? `, ${selectedEntries.length - 2} more` : ""}`
    : undefined;
  const allModelNames = selectedEntries
    ? selectedEntries.map((selection) => selection.label).join(", ") || "Choose models"
    : undefined;
  const baseTooltipContent = props.triggerLabel ?? allModelNames ?? triggerLabel;
  const triggerTooltipContent = shortcutLabel
    ? `${baseTooltipContent} · ${shortcutLabel}`
    : baseTooltipContent;

  return (
    <Popover
      open={isMenuOpen}
      onOpenChange={(open, details) => {
        escapeClosedRef.current = !open && details.reason === "escape-key";
        if (props.disabled) {
          setIsMenuOpen(false);
          return;
        }
        setIsMenuOpen(open);
      }}
    >
      <PopoverTrigger
        ref={triggerRef}
        render={
          <ComposerControl
            aria-label={props.triggerAriaLabel ?? allModelNames}
            size={size}
            data-chat-provider-model-picker="true"
            data-usage-id="model_picker"
            className={cn(
              "min-w-0 shrink justify-between whitespace-nowrap",
              props.compact
                ? "max-w-42 shrink-0"
                : !props.isComposerOwned && "max-w-48 sm:max-w-56",
              props.triggerClassName,
              props.row && PHONE_ROW_CLASS,
            )}
            disabled={props.disabled}
          />
        }
      >
        {props.row ? (
          <PhoneRowContent
            icon={BoxIcon}
            label="Model"
            value={props.triggerLabel ?? multipleLabel ?? triggerTitle}
          />
        ) : (
          <span
            className={cn(
              "flex min-w-0 flex-1 items-center",
              size === "xs" ? "gap-1" : "gap-1.5",
              // On a phone, a label with no room wraps to a hidden second line instead of covering the next button.
              "@max-[400px]/composer-surface:h-5 @max-[400px]/composer-surface:flex-wrap @max-[400px]/composer-surface:overflow-hidden",
            )}
          >
            {selectedEntries && props.triggerLabel === undefined ? (
              <span className="flex shrink-0 items-center -space-x-1" aria-hidden="true">
                {selectedEntries
                  .slice(0, 3)
                  .map((selection) =>
                    selection.entry ? (
                      <ProviderInstanceIcon
                        key={`${selection.instanceId}:${selection.model}`}
                        driverKind={selection.entry.driverKind}
                        displayName={selection.entry.displayName}
                        accentColor={selection.entry.accentColor}
                        className="size-4 rounded-full bg-(--chat-composer-glass-surface,var(--background)) ring-2 ring-(--chat-composer-glass-surface,var(--background))"
                        iconClassName="size-4"
                      />
                    ) : null,
                  )}
                {selectedEntries.length > 3 ? (
                  <span className="relative z-30 flex size-4 items-center justify-center rounded-full bg-(--chat-composer-glass-surface,var(--background)) text-3xs ring-2 ring-(--chat-composer-glass-surface,var(--background))">
                    +{selectedEntries.length - 3}
                  </span>
                ) : null}
              </span>
            ) : activeEntry && props.triggerLabel === undefined ? (
              <ProviderInstanceIcon
                driverKind={activeEntry.driverKind}
                displayName={activeEntry.displayName}
                accentColor={activeEntry.accentColor}
                acpRegistryAgentId={activeEntry.acpRegistryAgentId}
                acpRegistryIconUrl={activeEntry.acpRegistryIconUrl}
                showBadge={showInstanceBadge}
                className="size-4"
                iconClassName={cn("size-4", props.activeProviderIconClassName)}
                indicatorBackground={props.instanceIndicatorBackground ?? "var(--contrast-input)"}
                badgeClassName={cn(
                  "right-[-0.125rem] bottom-[-0.125rem] h-3 min-w-3 px-0.5 text-5xs",
                  size === "xs" && "shadow-none",
                )}
              />
            ) : null}
            <Tooltip>
              <TooltipTrigger
                render={
                  <span
                    className="min-w-0 flex-1 overflow-hidden truncate"
                    data-chat-provider-model-picker-label="true"
                  />
                }
              >
                {props.triggerLabel ?? multipleLabel ?? triggerTitle}
              </TooltipTrigger>
              <TooltipPopup side="top">{triggerTooltipContent}</TooltipPopup>
            </Tooltip>
            {props.effortLabel && props.triggerLabel === undefined && !selectedEntries ? (
              <span
                className={cn("flex shrink-0 items-center", size === "xs" ? "gap-1" : "gap-1.5")}
              >
                <span className="h-3 w-px shrink-0 bg-border" aria-hidden="true" />
                <span
                  className="shrink-0 text-muted-foreground"
                  data-chat-provider-model-picker-effort="true"
                >
                  {props.effortLabel}
                </span>
              </span>
            ) : null}
            {props.speedIcon && activeEntry && props.triggerLabel === undefined ? (
              <TraitsSpeedIcon
                provider={activeEntry.driverKind}
                speedIcon={props.speedIcon}
                size="xs"
              />
            ) : null}
            {selectedModel?.isUnavailable &&
            !selectedEntries &&
            props.triggerLabel === undefined ? (
              <Badge variant="outline" size="sm">
                Unavailable
              </Badge>
            ) : null}
            {props.triggerLabel === undefined && !selectedEntries ? (
              <span
                className="flex min-w-0 items-center gap-1 text-2xs text-muted-foreground"
                role="status"
              >
                {/* A healthy provider shows the dot only; the words stay for a problem. */}
                <span className={cn("max-w-24 truncate", readiness.code === "ready" && "sr-only")}>
                  {readiness.reason}
                </span>
              </span>
            ) : null}
            {props.chevron ? <ChevronDownIcon aria-hidden className="size-3.5 shrink-0" /> : null}
          </span>
        )}
      </PopoverTrigger>
      <PopoverPopup
        {...(props.isComposerOwned ? composerFloatingLayerProps : {})}
        // Escape returns to the model button. A pick still goes back to the composer.
        {...(props.isComposerOwned && {
          finalFocus: () =>
            escapeClosedRef.current
              ? triggerRef.current
              : (composerFloatingLayerProps.finalFocus?.() ?? true),
        })}
        aria-label="Choose a model"
        align="start"
        className="before:hidden"
        padding="none"
        touchBackdrop
      >
        {/* The column renders with the placeholder, so the popup never resizes (and squeezes the list) when the list loads. */}
        <div className="flex min-w-0 flex-col sm:flex-row">
          {listOpen ? (
            <ModelPickerContent
              environmentId={props.environmentId}
              activeInstanceId={activeInstanceId}
              model={props.model}
              {...(props.selectedModels !== undefined
                ? { selectedModels: props.selectedModels }
                : {})}
              {...(props.onToggleModel
                ? {
                    onToggleModel: (instanceId: ProviderInstanceId, model: string) => {
                      if (!props.disabled) props.onToggleModel?.(instanceId, model);
                    },
                  }
                : {})}
              lockedProvider={props.lockedProvider}
              lockedContinuationGroupKey={props.lockedContinuationGroupKey ?? null}
              instanceEntries={props.instanceEntries}
              {...(props.keybindings ? { keybindings: props.keybindings } : {})}
              modelOptionsByInstance={props.modelOptionsByInstance}
              terminalOpen={props.terminalOpen ?? false}
              onRequestClose={(reason) => {
                escapeClosedRef.current = reason === "escape";
                setIsMenuOpen(false);
              }}
              {...(props.onOpenProviderSetup
                ? { onOpenProviderSetup: props.onOpenProviderSetup }
                : {})}
              {...(props.getModelDisabledReason
                ? { getModelDisabledReason: props.getModelDisabledReason }
                : {})}
              onInstanceModelChange={handleInstanceModelChange}
            />
          ) : (
            <div aria-busy="true" className="h-86.5 w-[calc(100vw-1rem)] max-w-90" />
          )}
          {props.reasoningColumn}
        </div>
        {listOpen && props.selectedModels === undefined ? (
          <ChatGptSharingControl provider={activeEntry?.snapshot ?? null} />
        ) : null}
      </PopoverPopup>
    </Popover>
  );
});
