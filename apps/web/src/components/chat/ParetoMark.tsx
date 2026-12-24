import { ThumbsUpIcon } from "lucide-react";

import type { ParetoPicks } from "../../lib/paretoPicks";
import { formatEffortLabel } from "../../lib/pickerModelStats";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";

/** The small icon beside a model on the Pareto line. Its card names the best effort when one was measured. */
export function ParetoMark(props: { source: ParetoPicks["source"]; effort: string | null }) {
  const effort =
    props.effort === null
      ? null
      : props.effort === "none"
        ? "no thinking"
        : `${formatEffortLabel(props.effort)} effort`;
  const label = effort ? `On the Pareto line at ${effort}` : "On the Pareto line";
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <span
            role="img"
            aria-label={label}
            className="inline-flex shrink-0 text-muted-foreground"
            data-pareto-mark="true"
          />
        }
      >
        <ThumbsUpIcon className="size-3" aria-hidden="true" />
      </TooltipTrigger>
      <TooltipPopup side="top">
        <div className="grid gap-0.5 text-2xs leading-snug">
          <span className="font-medium">{label}</span>
          <span className="text-muted-foreground">
            {props.source === "artificialAnalysis"
              ? "API cost per task, Artificial Analysis"
              : "API list price, BenchLM.ai"}
          </span>
        </div>
      </TooltipPopup>
    </Tooltip>
  );
}
