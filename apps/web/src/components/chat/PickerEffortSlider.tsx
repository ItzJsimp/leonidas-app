import { cn } from "~/lib/utils";
import { formatCostPerTask, type PickerEffortStats } from "../../lib/pickerModelStats";
import { EffortNumbers } from "./PickerEffortNumbers";

export interface EffortSliderStep {
  readonly id: string;
  readonly label: string;
  readonly selected: boolean;
  readonly isDefault?: boolean;
  readonly note?: string;
  /** `undefined`: no numbers. `null`: show "Not benchmarked". */
  readonly numbers?: PickerEffortStats | null;
}

// The six labels share one 390 px row, so the long ones get a short form.
const SHORT_LABEL: Record<string, string> = { xhigh: "X-High", ultracode: "Ultra", minimal: "Min" };

/**
 * The phone's effort picker: one stepped slider and one line that explains the chosen level.
 * It is a native range input, so dragging, VoiceOver and the keyboard work without extra code.
 */
export function PickerEffortSlider(props: {
  readonly label: string;
  readonly steps: ReadonlyArray<EffortSliderStep>;
  readonly disabled?: boolean;
  readonly onPick: (id: string) => void;
}) {
  const { steps } = props;
  const last = Math.max(1, steps.length - 1);
  const index = Math.max(
    0,
    steps.findIndex((step) => step.selected),
  );
  const current = steps[index];
  if (!current) return null;
  const position = (i: number) => `calc(14px + ${i / last} * (100% - 28px))`;
  const stats = current.numbers;
  return (
    <div className="flex flex-col gap-1 px-4 pt-3 pb-4">
      <div className="flex items-baseline justify-between gap-3">
        <span className="text-base font-semibold">{current.label}</span>
        <span className="min-w-0 truncate text-xs text-muted-foreground">
          {current.isDefault ? "Default" : current.note}
        </span>
      </div>
      {stats ? (
        <p className="text-xs text-muted-foreground tabular-nums">
          {[
            stats.intelligence === null ? null : `Score ${stats.intelligence.toFixed(1)}`,
            stats.tokensPerSecond === null ? null : `${Math.round(stats.tokensPerSecond)} t/s`,
            stats.costPerTask === null ? null : `${formatCostPerTask(stats.costPerTask)} per task`,
          ]
            .filter(Boolean)
            .join(" · ")}
        </p>
      ) : stats === null ? (
        <EffortNumbers stats={null} />
      ) : null}
      <div className="relative mx-2 mt-1">
        <input
          type="range"
          aria-label={props.label}
          aria-valuetext={current.label}
          className="effort-slider"
          min={0}
          max={last}
          step={1}
          value={index}
          disabled={props.disabled}
          style={{ ["--fill" as string]: position(index) }}
          onChange={(event) => {
            const step = steps[Number(event.target.value)];
            if (step) props.onPick(step.id);
          }}
        />
        <div className="relative h-5">
          {steps.map((step, i) => (
            <button
              key={step.id}
              type="button"
              disabled={props.disabled}
              onClick={() => props.onPick(step.id)}
              style={{ left: position(i) }}
              className={cn(
                "absolute top-0 -translate-x-1/2 px-1 text-3xs whitespace-nowrap text-muted-foreground pointer-coarse:after:absolute pointer-coarse:after:inset-x-[-0.25rem] pointer-coarse:after:-inset-y-3",
                i === index && "font-semibold text-foreground",
              )}
            >
              {SHORT_LABEL[step.id] ?? step.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
