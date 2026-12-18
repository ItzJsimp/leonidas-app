import type { ModelSelection } from "@t3tools/contracts";

const EFFORT_OPTION_IDS = new Set(["effort", "reasoningEffort", "reasoning", "variant"]);

/** The model and effort a helper runs on, as one short muted line: "claude-haiku-5-5 · low". */
export function helperModelLine(selection: Pick<ModelSelection, "model" | "options">): string {
  const effort = selection.options?.find((option) => EFFORT_OPTION_IDS.has(option.id))?.value;
  return typeof effort === "string" && effort.length > 0
    ? `${selection.model} · ${effort}`
    : selection.model;
}
