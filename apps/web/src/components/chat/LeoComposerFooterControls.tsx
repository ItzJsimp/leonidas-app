import {
  type RuntimeMode,
  type ProviderInteractionMode,
  type EnvironmentId,
  type ThreadId,
} from "@t3tools/contracts";
import { runtimeModeConfig, runtimeModeOptions as runtimeModes } from "./runtimeModeConfig";
import { memo } from "react";
import { useComposerMenuProps } from "./composerEventScope";
import { useComposerMenuState } from "./useComposerMenuState";
import {
  ComposerControlSeparator,
  ComposerControl,
  ComposerControlIcon,
  ComposerSelectControl,
} from "./ComposerControl";
import { Tooltip, TooltipTrigger, TooltipPopup } from "../ui/tooltip";
import { PencilRulerIcon, BotIcon, ChevronDownIcon } from "lucide-react";
import { Select, SelectValue, SelectPopup, SelectItem } from "../ui/select";
import { Button } from "../ui/button";
import { type VelocitySummary } from "./AgentVelocityMeter.logic";
import { type ContextWindowSnapshot } from "../../lib/contextWindow";
import { ContextWindowMeter } from "./ContextWindowMeter";
import { ComposerPrimaryActions } from "./ComposerPrimaryActions";

type RuntimeModeOption = { mode: RuntimeMode } & (typeof runtimeModeConfig)[RuntimeMode];

export const runtimeModeOptions = runtimeModes.map((mode) => ({
  mode,
  ...runtimeModeConfig[mode],
}));

const supervisedRuntimeModeOption = {
  mode: "approval-required" as const,
  ...runtimeModeConfig["approval-required"],
};

export const ComposerFooterModeControls = memo(function ComposerFooterModeControls(props: {
  showInteractionModeToggle: boolean;
  interactionMode: ProviderInteractionMode;
  runtimeMode: RuntimeMode;
  runtimeModeOptions: ReadonlyArray<RuntimeModeOption>;
  size?: "sm" | "xs";
  hidden?: boolean;
  /** In the row under the box: no lines between the controls, and an arrow like its neighbors. */
  inOptionsRow?: boolean;
  onToggleInteractionMode: () => void;
  onRuntimeModeChange: (mode: RuntimeMode) => void;
}) {
  const size = props.size ?? "sm";
  const separator = props.inOptionsRow ? null : <ComposerControlSeparator size={size} />;
  const composerFloatingLayerProps = useComposerMenuProps();
  const [open, setOpen] = useComposerMenuState(props.hidden);
  const runtimeModeOption =
    props.runtimeModeOptions.find((option) => option.mode === props.runtimeMode) ??
    supervisedRuntimeModeOption;
  const RuntimeModeIcon = runtimeModeOption.icon;
  const interactionModeTooltip =
    props.interactionMode === "plan"
      ? "Plan mode is on. Click to go back to build mode."
      : "Build mode is on. Click to turn on plan mode.";

  const interactionModeToggle = props.showInteractionModeToggle ? (
    <>
      {separator}
      <Tooltip>
        <TooltipTrigger
          render={
            <ComposerControl
              size={size}
              className="shrink-0 whitespace-nowrap"
              aria-pressed={props.interactionMode === "plan"}
              type="button"
              onClick={props.onToggleInteractionMode}
              aria-label={interactionModeTooltip}
            />
          }
        >
          {props.interactionMode === "plan" ? (
            <ComposerControlIcon
              icon={PencilRulerIcon}
              size={size}
              className="text-current opacity-100"
            />
          ) : (
            <ComposerControlIcon
              icon={BotIcon}
              size={size}
              opticalSize={size === "xs" ? "default" : "large"}
            />
          )}
          <span data-composer-control-label className="sr-only sm:not-sr-only">
            {props.interactionMode === "plan" ? "Plan" : "Build"}
          </span>
        </TooltipTrigger>
        <TooltipPopup side="top">{interactionModeTooltip}</TooltipPopup>
      </Tooltip>
    </>
  ) : null;

  return (
    <>
      {separator}

      <Tooltip>
        <Select
          open={open}
          onOpenChange={setOpen}
          value={props.runtimeMode}
          onValueChange={(value) => props.onRuntimeModeChange(value!)}
        >
          <TooltipTrigger
            render={
              <ComposerSelectControl
                data-composer-shortcut="composer.mode"
                size={size}
                aria-label="Choose permission"
              />
            }
          >
            <ComposerControlIcon icon={RuntimeModeIcon} size={size} />
            <SelectValue data-composer-control-label className="flex-none">
              {runtimeModeOption.label}
            </SelectValue>
            {props.inOptionsRow ? <ChevronDownIcon aria-hidden className="size-3" /> : null}
          </TooltipTrigger>
          <SelectPopup alignItemWithTrigger={false} {...composerFloatingLayerProps}>
            {props.runtimeModeOptions.map((option) => {
              const OptionIcon = option.icon;
              return (
                <SelectItem
                  key={option.mode}
                  value={option.mode}
                  hideIndicator
                  className="min-w-64"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <div className="grid min-w-0 flex-1 gap-0.5">
                      <span className="inline-flex items-center gap-1.5 font-medium text-foreground">
                        <OptionIcon className="size-3.5 shrink-0 text-muted-foreground" />
                        {option.label}
                      </span>
                      <span className="text-muted-foreground text-xs leading-4">
                        {option.description}
                      </span>
                    </div>
                  </div>
                </SelectItem>
              );
            })}
          </SelectPopup>
        </Select>
        <TooltipPopup side="top">{runtimeModeOption.description}</TooltipPopup>
      </Tooltip>

      {interactionModeToggle}
    </>
  );
});

/** The context ring, and Handoff as its own button. */
export const ComposerContextActions = memo(function ComposerContextActions(props: {
  activeVelocitySummary?: VelocitySummary | null | undefined;
  activeThreadTarget?: { environmentId: EnvironmentId; threadId: ThreadId } | null | undefined;
  activeContextWindow: ContextWindowSnapshot | null;
  activeThreadModelDisplayName: string | null;
  onCompactContext?: (() => void) | undefined;
  onLightCopy?: (() => void) | undefined;
  lightCopyDisabled?: boolean | undefined;
  onHandoff?: (() => void) | undefined;
  handoffDisabled?: boolean | undefined;
  /** False leaves Handoff in the menu of the ring only. */
  showHandoffButton: boolean;
  compactDisabled: boolean;
  compactDisabledReason: string | null;
}) {
  return (
    <>
      <ContextWindowMeter
        usage={props.activeContextWindow}
        velocity={props.activeVelocitySummary}
        threadTarget={props.activeThreadTarget}
        modelDisplayName={props.activeThreadModelDisplayName}
        onCompact={props.onCompactContext}
        onLightCopy={props.onLightCopy}
        lightCopyDisabled={props.lightCopyDisabled}
        onHandoff={props.onHandoff}
        handoffDisabled={props.handoffDisabled}
        compactDisabled={props.compactDisabled}
        compactDisabledReason={props.compactDisabledReason}
      />
      {props.showHandoffButton && props.onHandoff && props.activeContextWindow ? (
        <Button
          type="button"
          size="compact"
          variant="outline"
          className="shrink-0 max-sm:h-11"
          disabled={props.handoffDisabled}
          // Keeps the phone keyboard and the composer as they are.
          onPointerDown={(event) => event.preventDefault()}
          onClick={props.onHandoff}
        >
          Handoff
        </Button>
      ) : null}
    </>
  );
});

export const ComposerFooterPrimaryActions = memo(function ComposerFooterPrimaryActions(props: {
  compact: boolean;
  canOperateThread: boolean;
  isPreparingWorktree: boolean;
  pendingAction: {
    questionIndex: number;
    isLastQuestion: boolean;
    canAdvance: boolean;
    isResponding: boolean;
    isComplete: boolean;
  } | null;
  isRunning: boolean;
  canInterrupt: boolean;
  followUpBehavior: "queue" | "steer";
  alternateShortcutLabel: string | null;
  stopShortcutLabel: string | null;
  showPlanFollowUpPrompt: boolean;
  promptHasText: boolean;
  isSendBusy: boolean;
  sendDisabledReason: string | null;
  isConnecting: boolean;
  isEnvironmentUnavailable: boolean;
  explainsBlockedSend: boolean;
  hasSendableContent: boolean;
  canResume: boolean;
  preserveComposerFocusOnPointerDown?: boolean;
  isEditingQueuedMessage: boolean;
  onSubmitMessage: React.MouseEventHandler<HTMLButtonElement>;
  onResume: () => void;
  onPreviousPendingQuestion: () => void;
  onInterrupt: () => void;
  onImplementPlanInNewThread: () => void;
  compactBeforeSendTokens: number | null;
  keepFullHistory: boolean;
  onToggleKeepFullHistory: () => void;
}) {
  return (
    <ComposerPrimaryActions
      compact={props.compact}
      canOperateThread={props.canOperateThread}
      pendingAction={props.pendingAction}
      isRunning={props.isRunning}
      canInterrupt={props.canInterrupt}
      followUpBehavior={props.followUpBehavior}
      alternateShortcutLabel={props.alternateShortcutLabel}
      stopShortcutLabel={props.stopShortcutLabel}
      showPlanFollowUpPrompt={props.showPlanFollowUpPrompt}
      promptHasText={props.promptHasText}
      isSendBusy={props.isSendBusy}
      sendDisabledReason={props.sendDisabledReason}
      isConnecting={props.isConnecting}
      isEnvironmentUnavailable={props.isEnvironmentUnavailable}
      explainsBlockedSend={props.explainsBlockedSend}
      isPreparingWorktree={props.isPreparingWorktree}
      hasSendableContent={props.hasSendableContent}
      canResume={props.canResume}
      preserveComposerFocusOnPointerDown={props.preserveComposerFocusOnPointerDown ?? false}
      isEditingQueuedMessage={props.isEditingQueuedMessage}
      onSubmitMessage={props.onSubmitMessage}
      onResume={props.onResume}
      onPreviousPendingQuestion={props.onPreviousPendingQuestion}
      onInterrupt={props.onInterrupt}
      onImplementPlanInNewThread={props.onImplementPlanInNewThread}
      compactBeforeSendTokens={props.compactBeforeSendTokens}
      keepFullHistory={props.keepFullHistory}
      onToggleKeepFullHistory={props.onToggleKeepFullHistory}
    />
  );
});
