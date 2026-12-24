import type { ModelSelection } from "@t3tools/contracts";

import { formatModelSlugName } from "@t3tools/shared/model";

import { formatLabel } from "../subagents/spawnApproval.logic";

const EFFORT_OPTION_IDS = new Set(["effort", "reasoningEffort", "reasoning", "variant"]);

/** The model and effort a helper runs on, as one short muted line: "Claude Haiku 5.5 · Low". */
export function helperModelLine(selection: Pick<ModelSelection, "model" | "options">): string {
  const effort = selection.options?.find((option) => EFFORT_OPTION_IDS.has(option.id))?.value;
  const name = formatModelSlugName(selection.model);
  return typeof effort === "string" && effort.length > 0
    ? `${name} · ${formatLabel(effort)}`
    : name;
}
