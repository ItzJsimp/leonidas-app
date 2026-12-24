import { ThumbsUpIcon } from "lucide-react";
import { useRef, useState, type KeyboardEvent, type PointerEvent } from "react";

import { cn } from "~/lib/utils";
import { formatCostPerTask, type PickerEffortStats } from "../../lib/pickerModelStats";
import { EffortNumbers } from "./PickerEffortNumbers";

export interface EffortSliderStep {
  readonly id: string;
  readonly label: string;
  readonly selected: boolean;
  readonly isDefault?: boolean;
  readonly isBestEffort?: boolean;
  readonly note?: string;
  /** `undefined`: no numbers. `null`: show "Not benchmarked". */
  readonly numbers?: PickerEffortStats | null;
}

// The six labels share one 390 px row, so the long ones get a short form.
const SHORT_LABEL: Record<string, string> = { xhigh: "X-High", ultracode: "Ultra", minimal: "Min" };

/**
 * The phone's effort picker: one stepped slider and one line that explains the chosen level.
 * The finger drags the knob along the rail and the level commits on release, so the picker does not
 * re-render mid-drag. The top levels glow and pulse (--heat). Keys and VoiceOver use the slider role.
 */
export function PickerEffortSlider(props: {
  readonly label: string;
  readonly steps: ReadonlyArray<EffortSliderStep>;
  readonly disabled?: boolean;
  readonly onPick: (id: string) => void;
}) {
  const { steps } = props;
  const trackRef = useRef<HTMLDivElement>(null);
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const last = Math.max(1, steps.length - 1);
  const selectedIndex = Math.max(
    0,
    steps.findIndex((step) => step.selected),
  );
  const index = dragIndex ?? selectedIndex;
  const current = steps[index];
  if (!current) return null;
  const fraction = index / last;
  const position = (i: number) => `calc(14px + ${i / last} * (100% - 28px))`;
  // 0 below the top two levels, 0.5 at the second highest, 1 at the top.
  const heat = Math.max(0, (index - (last - 2)) / 2);
  const indexAt = (clientX: number) => {
    const rect = trackRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 28) return selectedIndex;
    const ratio = (clientX - rect.left - 14) / (rect.width - 28);
    return Math.min(last, Math.max(0, Math.round(ratio * last)));
  };
  const commit = (i: number) => {
    const step = steps[i];
    if (step && i !== selectedIndex) props.onPick(step.id);
  };
  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    event.currentTarget.setPointerCapture(event.pointerId);
    setDragIndex(indexAt(event.clientX));
  };
  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (dragIndex !== null) setDragIndex(indexAt(event.clientX));
  };
  const onPointerUp = (event: PointerEvent<HTMLDivElement>) => {
    if (dragIndex === null) return;
    commit(indexAt(event.clientX));
    setDragIndex(null);
  };
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const target =
      event.key === "ArrowRight" || event.key === "ArrowUp"
        ? index + 1
        : event.key === "ArrowLeft" || event.key === "ArrowDown"
          ? index - 1
          : event.key === "Home"
            ? 0
            : event.key === "End"
              ? last
              : null;
    if (target === null) return;
    event.preventDefault();
    commit(Math.min(last, Math.max(0, target)));
  };
  const stats = current.numbers;
  return (
    <div className="flex flex-col gap-1 px-4 pt-3 pb-4">
      <div className="flex items-baseline justify-between gap-3">
        <span className="text-base font-semibold">{current.label}</span>
        <span className="min-w-0 truncate text-xs text-muted-foreground">
          {[
            current.isDefault ? "Default" : current.note,
            current.isBestEffort ? "Best effort" : null,
          ]
            .filter(Boolean)
            .join(" · ")}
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
        <div
          ref={trackRef}
          role="slider"
          tabIndex={props.disabled ? -1 : 0}
          aria-label={props.label}
          aria-valuemin={0}
          aria-valuemax={last}
          aria-valuenow={index}
          aria-valuetext={current.isBestEffort ? `${current.label}, best effort` : current.label}
          aria-disabled={props.disabled || undefined}
          data-top={index === last ? "true" : undefined}
          data-dragging={dragIndex !== null ? "true" : undefined}
          className="effort-track"
          style={{ ["--heat" as string]: heat }}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={() => setDragIndex(null)}
          onKeyDown={onKeyDown}
        >
          <div className="effort-rail">
            <div className="effort-fill" style={{ width: `${fraction * 100}%` }} />
          </div>
          <div className="effort-knob" style={{ left: position(index) }} />
        </div>
        <div className="relative h-5">
          {steps.map((step, i) => (
            <span
              key={step.id}
              style={{ left: position(i) }}
              className={cn(
                "absolute top-0 -translate-x-1/2 px-1 text-3xs whitespace-nowrap text-muted-foreground",
                i === index && "font-semibold text-foreground",
              )}
            >
              {step.isBestEffort ? (
                <ThumbsUpIcon className="absolute top-0.5 right-full size-2.5" aria-hidden="true" />
              ) : null}
              {SHORT_LABEL[step.id] ?? step.label}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}
