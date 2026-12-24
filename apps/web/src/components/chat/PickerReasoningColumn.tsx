import type { ProviderInstanceId } from "@t3tools/contracts";
import { CheckIcon, ChevronRightIcon, GemIcon } from "lucide-react";
import { memo, type ReactNode } from "react";
import { rovingGroup } from "~/lib/rovingGroup";
import { cn } from "~/lib/utils";
import {
  effortRowStats,
  type PickerEffortStats,
  type PickerModelStats,
} from "../../lib/pickerModelStats";
import type { ModelTraits } from "../../modelTraits";
import { Switch } from "../ui/switch";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import { EffortNumbers, EffortNumbersCard } from "./PickerEffortNumbers";
import { PickerEffortSlider } from "./PickerEffortSlider";
import {
  hasTraitPersistenceTarget,
  type TraitsPersistence,
  useModelTraitChangeHandler,
} from "./TraitsPicker";

/** What the picker adds on top of the traits: this model's benchmark numbers and the two ways out. */
interface PickerColumnExtras {
  /** Benchmark numbers for the selected model; null while the catalog loads. */
  stats?: PickerModelStats | null;
  /** The effort option with the most score for its cost; absent when no source measured one. */
  bestEffort?: string;
  /** Opens the benchmarks window on this model. */
  onOpenBenchmarks?: () => void;
  /** Opens the Artificial Analysis key dialog. Only set while no key is saved. */
  onConnectKey?: () => void;
}

type PickerReasoningColumnProps = {
  traits: ModelTraits;
  instanceId?: ProviderInstanceId;
  model: string | null | undefined;
  modelName: string | null | undefined;
  onPromptChange: (prompt: string) => void;
} & TraitsPersistence &
  PickerColumnExtras;

type Choice = {
  id: string;
  label: string;
  selected: boolean;
  isDefault?: boolean;
  isBestEffort?: boolean;
  /** `undefined`: show no numbers. `null`: show "Not benchmarked". */
  numbers?: PickerEffortStats | null;
  hint?: string;
  note?: string;
};

// A short plain note beside each effort level; the model's default level says "Default" instead.
const EFFORT_NOTES: Record<string, string> = {
  none: "No thinking",
  minimal: "Bare minimum",
  low: "Fastest",
  medium: "Balanced",
  high: "Deeper",
  xhigh: "Harder problems",
  max: "Most thorough",
  ultra: "Long tasks",
  ultracode: "Long tasks",
};

function ChoiceGroup(props: {
  label: string;
  hint?: ReactNode;
  choices: ReadonlyArray<Choice>;
  disabled?: boolean;
  /** A phone shows these choices as a stepped slider. */
  slider?: boolean;
  onPick: (id: string) => void;
}) {
  return (
    <>
      {props.slider ? (
        <div className="flex flex-col sm:hidden">
          <PickerEffortSlider
            label={props.label}
            steps={props.choices}
            {...(props.disabled === undefined ? {} : { disabled: props.disabled })}
            onPick={props.onPick}
          />
        </div>
      ) : null}
      <ChoiceList {...props} className={props.slider ? "max-sm:hidden" : undefined} />
    </>
  );
}

function ChoiceList(props: {
  label: string;
  hint?: ReactNode;
  choices: ReadonlyArray<Choice>;
  disabled?: boolean;
  className?: string | undefined;
  onPick: (id: string) => void;
}) {
  return (
    <div className={cn("flex flex-col", props.className)}>
      <div className="flex items-center gap-2 px-3 pt-2 pb-1 text-xs text-muted-foreground">
        <span className="font-medium text-foreground">{props.label}</span>
        {props.hint ? (
          <>
            <span className="h-3 w-px shrink-0 bg-border" aria-hidden="true" />
            <span className="min-w-0 truncate">{props.hint}</span>
          </>
        ) : null}
      </div>
      <div
        role="radiogroup"
        ref={rovingGroup}
        aria-label={props.label}
        className="flex flex-row flex-wrap gap-0.5 px-1.5 pb-1.5 sm:flex-col"
      >
        {props.choices.map((choice) => {
          const button = (
            <button
              key={choice.id}
              type="button"
              role="radio"
              aria-checked={choice.selected}
              disabled={props.disabled}
              onClick={() => props.onPick(choice.id)}
              className={cn(
                "flex min-h-8 flex-col justify-center gap-1 rounded-md px-2 py-1 text-left text-sm sm:w-full",
                "hover:bg-accent focus-visible:bg-accent focus-visible:outline-none disabled:opacity-50",
                choice.selected && "bg-accent/60",
              )}
            >
              <span className="flex w-full items-center justify-between gap-2">
                <span className="min-w-0 truncate">{choice.label}</span>
                <span className="flex shrink-0 items-center gap-1 text-xs text-muted-foreground/70">
                  {choice.isDefault ? "Default" : choice.isBestEffort ? null : choice.note}
                  {choice.isBestEffort ? (
                    <span className="flex items-center gap-1 text-foreground">
                      <GemIcon className="size-3 shrink-0" aria-hidden="true" />
                      Best effort
                    </span>
                  ) : null}
                  {choice.selected ? (
                    <CheckIcon className="size-3.5 shrink-0 text-foreground" aria-hidden="true" />
                  ) : null}
                </span>
              </span>
              {choice.numbers === null ? <EffortNumbers stats={null} /> : null}
            </button>
          );
          const card = choice.numbers ? (
            <EffortNumbersCard
              label={choice.label}
              stats={choice.numbers}
              isBestEffort={choice.isBestEffort === true}
            />
          ) : (
            choice.hint
          );
          return card ? (
            <Tooltip key={choice.id}>
              <TooltipTrigger render={button} />
              <TooltipPopup side="left">{card}</TooltipPopup>
            </Tooltip>
          ) : (
            button
          );
        })}
      </div>
    </div>
  );
}

/**
 * The model picker's right column: every trait of the selected model, with the effort levels first.
 * Consumes pre-resolved `ModelTraits` and writes updates through the shared trait change handler.
 */
export const PickerReasoningColumn = memo(function PickerReasoningColumn(
  props: PickerReasoningColumnProps,
) {
  const { traits, modelName, stats, bestEffort, onOpenBenchmarks, onConnectKey } = props;
  const onTraitChange = useModelTraitChangeHandler(props);

  if (!hasTraitPersistenceTarget(props) || !traits.hasAnyControls || traits.modelIsUnavailable) {
    return null;
  }

  // Ultrathink is typed in the prompt, so the column does not list it as a level.
  const pickable = (descriptor: (typeof traits.selectDescriptors)[number]) =>
    descriptor.options.filter((option) => !descriptor.promptInjectedValues?.includes(option.id));
  const selects = traits.selectDescriptors.filter((descriptor) => pickable(descriptor).length > 1);
  if (selects.length === 0 && traits.booleanDescriptors.length === 0) return null;

  const primaryId = traits.slots.primarySelect?.id ?? null;
  const primaryOptions = selects.find((descriptor) => descriptor.id === primaryId);
  const hasNumbers =
    primaryOptions !== undefined &&
    pickable(primaryOptions).some((option) => effortRowStats(stats, option.id) !== undefined);
  const displayName = modelName ?? props.model;

  return (
    <div
      className={cn(
        "flex max-h-72 w-full shrink-0 flex-col overflow-y-auto border-t border-border/70 bg-muted/40 sm:max-h-none sm:border-t-0 sm:border-l",
        hasNumbers ? "sm:w-76" : "sm:w-54",
      )}
      data-picker-reasoning-column="true"
    >
      {selects.map((descriptor) => {
        const isPrimary = descriptor.id === primaryId;
        const current = traits.currentSelectValues[descriptor.id] ?? null;
        return (
          <ChoiceGroup
            key={descriptor.id}
            label={isPrimary ? "Effort" : descriptor.label}
            hint={isPrimary ? displayName : undefined}
            disabled={isPrimary && traits.ultrathink.inBodyText}
            slider={isPrimary}
            choices={pickable(descriptor).map((option) => ({
              id: option.id,
              label: option.label,
              selected: option.id === current,
              ...(option.isDefault ? { isDefault: true } : {}),
              ...(isPrimary && option.id === bestEffort ? { isBestEffort: true } : {}),
              ...(option.description ? { hint: option.description } : {}),
              ...(isPrimary && EFFORT_NOTES[option.id] ? { note: EFFORT_NOTES[option.id] } : {}),
              ...(isPrimary && effortRowStats(stats, option.id) !== undefined
                ? { numbers: effortRowStats(stats, option.id) ?? null }
                : {}),
            }))}
            onPick={(id) =>
              onTraitChange({ kind: "select", descriptorId: descriptor.id, value: id })
            }
          />
        );
      })}
      {hasNumbers && onOpenBenchmarks ? (
        <button
          type="button"
          onClick={onOpenBenchmarks}
          className="mx-1.5 flex min-h-8 items-center justify-between gap-2 rounded-md px-2 text-left text-xs text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:bg-accent focus-visible:outline-none"
        >
          <span className="min-w-0 truncate">All metrics for {displayName}</span>
          <ChevronRightIcon className="size-3.5 shrink-0" aria-hidden="true" />
        </button>
      ) : null}
      {!hasNumbers && onConnectKey ? (
        <button
          type="button"
          onClick={onConnectKey}
          className="mx-1.5 mb-1.5 flex min-h-8 items-center justify-between gap-2 rounded-md px-2 text-left text-xs text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:bg-accent focus-visible:outline-none"
        >
          <span className="min-w-0">
            Connect Artificial Analysis to see numbers for each effort
          </span>
          <ChevronRightIcon className="size-3.5 shrink-0" aria-hidden="true" />
        </button>
      ) : null}
      {traits.booleanDescriptors.map((descriptor) => (
        <label
          key={descriptor.id}
          className="mx-1.5 flex min-h-9 cursor-pointer items-center justify-between gap-2 border-t border-border/70 px-2 text-sm"
        >
          {descriptor.label}
          <Switch
            size="sm"
            checked={traits.currentBooleanValues[descriptor.id] === true}
            onCheckedChange={(on) =>
              onTraitChange({ kind: "boolean", descriptorId: descriptor.id, value: on })
            }
          />
        </label>
      ))}
    </div>
  );
});
