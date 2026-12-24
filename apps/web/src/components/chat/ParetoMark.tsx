import { GemIcon } from "lucide-react";

import type { ParetoPicks } from "../../lib/paretoPicks";
import { formatEffortLabel } from "../../lib/pickerModelStats";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";

/** The gem beside a model on the Pareto line, with its best effort when one was measured. */
export function ParetoMark(props: { source: ParetoPicks["source"]; effort: string | null }) {
  const effort =
    props.effort === null
      ? null
      : props.effort === "none"
        ? "No thinking"
        : formatEffortLabel(props.effort);
  const fromAa = props.source === "artificialAnalysis";
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <span
            role="img"
            aria-label={effort ? `On the Pareto line, best effort ${effort}` : "On the Pareto line"}
            className="inline-flex shrink-0 items-center gap-1 text-3xs leading-none text-muted-foreground"
            data-pareto-mark="true"
          />
        }
      >
        <GemIcon className="size-3 shrink-0" aria-hidden="true" />
        {effort}
      </TooltipTrigger>
      <TooltipPopup side="right" align="start">
        <div className="grid max-w-56 gap-1 text-xs">
          <span className="font-medium">
            {effort ? `On the Pareto line at ${effort} effort` : "On the Pareto line"}
          </span>
          <span className="text-muted-foreground">
            None of your other models scores as high for less.
          </span>
          <span className="text-muted-foreground">
            {fromAa
              ? "Cost is the API price to finish one test task. A subscription bills differently. Data from Artificial Analysis."
              : "Cost is the API list price. A subscription bills differently. Data from BenchLM.ai."}
          </span>
        </div>
      </TooltipPopup>
    </Tooltip>
  );
}
