import { type ProviderDriverKind, type ProviderInstanceId } from "@t3tools/contracts";
import { memo } from "react";
import { CheckIcon, StarIcon } from "lucide-react";
import {
  getDisplayModelName,
  getProviderRowLabel,
  getTriggerDisplayModelLabel,
  type ModelEsque,
} from "./providerIconUtils";
import { ComboboxItem } from "../ui/combobox";
import { Button } from "../ui/button";
import { Badge } from "../ui/badge";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import { cn } from "~/lib/utils";
import { modelPickerModelKey } from "./modelPickerKeys";
import { ProviderInstanceIcon } from "./ProviderInstanceIcon";
import { ParetoMark } from "./ParetoMark";
import type { ParetoPicks } from "../../lib/paretoPicks";
import { ModelStatsPanel } from "./ModelStatsPanel";
import {
  formatEffortLabel,
  formatPickerCost,
  formatPickerIntelligence,
  formatPickerSpeed,
  hasPickerStats,
  type PickerModelStats,
} from "../../lib/pickerModelStats";

function ModelStatChips(props: { stats: PickerModelStats }) {
  const { stats } = props;
  const known = hasPickerStats(stats);
  // BenchLM publishes one score per model, measured at the model's top effort.
  const effort = stats.effort ?? (stats.source === "benchLm" ? "max" : null);
  const chips = [
    { label: "Intelligence", value: formatPickerIntelligence(stats) },
    { label: "Speed", value: formatPickerSpeed(stats) },
    { label: "Cost", value: formatPickerCost(stats) },
  ];
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <div className="mt-1 flex items-center gap-1 text-3xs tabular-nums text-muted-foreground">
            {effort && known ? (
              <span
                className="rounded border border-border bg-muted/60 px-1 py-px font-medium leading-none text-foreground"
                aria-label={`These numbers are for ${formatEffortLabel(effort)} effort`}
              >
                {formatEffortLabel(effort)}
              </span>
            ) : null}
            {chips.map((chip) => (
              <span
                key={chip.label}
                className="rounded border border-border/60 px-1 py-px leading-none"
                aria-label={`${chip.label}: ${chip.value ?? "no data yet"}`}
              >
                {chip.value ?? "-"}
              </span>
            ))}
          </div>
        }
      />
      <TooltipPopup side="right" align="start">
        {known ? <ModelStatsPanel stats={stats} /> : "No data yet"}
      </TooltipPopup>
    </Tooltip>
  );
}

export const ModelListRow = memo(function ModelListRow(props: {
  index: number;
  model: ModelEsque;
  /** Instance the model belongs to — the routing key used in combobox values. */
  instanceId: ProviderInstanceId;
  /** Driver kind of the instance — used for the provider icon glyph. */
  driverKind: ProviderDriverKind;
  /**
   * Display name to show in the secondary line (provider footer). Usually
   * the instance's configured `displayName` so custom instances like
   * "Codex Personal" render with their user-authored label.
   */
  providerDisplayName: string;
  providerAccentColor?: string | undefined;
  acpRegistryAgentId?: string | undefined;
  acpRegistryIconUrl?: string | undefined;
  isFavorite: boolean;
  isSelected: boolean;
  showSelection?: boolean;
  showProvider: boolean;
  preferShortName?: boolean;
  useTriggerLabel?: boolean;
  showNewBadge?: boolean;
  unavailable?: boolean;
  disabledReason?: string | null;
  /** Benchmark numbers for this model; null while the catalog loads. */
  stats?: PickerModelStats | null;
  /** Set only for a model on the Pareto line: which source says so, and its best effort if measured. */
  paretoSource?: ParetoPicks["source"];
  bestEffort?: string | null;
  onToggleFavorite: () => void;
}) {
  const providerLabel = getProviderRowLabel(props.providerDisplayName, props.model.subProvider);

  const row = (
    <ComboboxItem
      hideIndicator
      index={props.index}
      value={modelPickerModelKey(props.instanceId, props.model.slug)}
      disabled={Boolean(props.disabledReason)}
      className={cn(
        "group relative w-full !min-w-0 max-w-full cursor-pointer",
        props.disabledReason &&
          "data-disabled:pointer-events-auto data-disabled:cursor-not-allowed",
      )}
    >
      <div className="min-w-0 flex-1 text-left">
        <div className="flex min-w-0 items-center gap-2">
          <div className="min-w-0 truncate text-sm font-normal leading-snug">
            {props.useTriggerLabel
              ? getTriggerDisplayModelLabel(props.model)
              : getDisplayModelName(
                  props.model,
                  props.preferShortName ? { preferShortName: true } : undefined,
                )}
          </div>
          {props.showSelection && props.isSelected ? (
            <CheckIcon className="size-3.5 shrink-0" aria-hidden="true" />
          ) : null}
          {props.showNewBadge ? (
            <span
              className="shrink-0 rounded border border-update/35 bg-update/15 px-0.5 py-px text-3xs font-bold uppercase leading-none tracking-wide text-update-foreground"
              aria-label="New model"
            >
              New
            </span>
          ) : null}
          {props.paretoSource ? (
            <ParetoMark source={props.paretoSource} effort={props.bestEffort ?? null} />
          ) : null}
          {props.unavailable ? (
            <Badge variant="outline" size="sm">
              Unavailable
            </Badge>
          ) : null}
        </div>
        {props.showProvider && (
          <div className="mt-1 flex items-center gap-1.5">
            <ProviderInstanceIcon
              driverKind={props.driverKind}
              displayName={props.providerDisplayName}
              acpRegistryAgentId={props.acpRegistryAgentId}
              acpRegistryIconUrl={props.acpRegistryIconUrl}
              className="size-3"
              iconClassName="size-3"
            />
            <span className="truncate text-xs font-normal leading-snug text-muted-foreground/70">
              {providerLabel}
            </span>
          </div>
        )}
        {props.stats ? <ModelStatChips stats={props.stats} /> : null}
        {/* A phone has no hover, so the reason a model cannot be picked shows under its name. */}
        {props.disabledReason ? (
          <div className="mt-1 hidden text-xs leading-snug text-warning-foreground pointer-coarse:block">
            {props.disabledReason}
          </div>
        ) : null}
      </div>

      <div className="flex shrink-0 items-center gap-1.5">
        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                size="icon-xs"
                variant="ghost-muted"
                className="-mr-1 shrink-0"
                onClick={(event) => {
                  event.stopPropagation();
                  props.onToggleFavorite();
                }}
                onKeyDown={(event) => {
                  event.stopPropagation();
                }}
                disabled={Boolean(props.disabledReason)}
                aria-label={props.isFavorite ? "Remove from favorites" : "Add to favorites"}
              >
                <StarIcon
                  className={cn(
                    "size-3.5 sm:size-3",
                    props.isFavorite
                      ? "fill-current text-warning"
                      : "opacity-0 group-hover:opacity-100 group-data-highlighted:opacity-100 in-focus-visible:opacity-100 pointer-coarse:opacity-100",
                  )}
                />
              </Button>
            }
          />
          <TooltipPopup side="top" align="center">
            {props.isFavorite ? "Remove from favorites" : "Add to favorites"}
          </TooltipPopup>
        </Tooltip>
      </div>
    </ComboboxItem>
  );

  if (!props.disabledReason) {
    return row;
  }

  return (
    <Tooltip>
      <TooltipTrigger render={row} />
      <TooltipPopup side="left" align="center">
        {props.disabledReason}
      </TooltipPopup>
    </Tooltip>
  );
});
