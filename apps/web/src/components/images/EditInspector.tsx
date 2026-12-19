import { MonitorIcon } from "lucide-react";
import { useEffect, useRef, type FormEvent } from "react";

import { Button } from "../ui/button";
import { Textarea } from "../ui/textarea";
import { Toggle } from "../ui/toggle";
import { ProgressBar } from "../commandCenter/charts";
import { Hint } from "./Hint";
import type { GalleryItem } from "./imageTypes";
import type { EditTool } from "./EditToolStrip";

const LABEL = "text-xs font-medium text-muted-foreground";

export type ExpandSide = "left" | "top" | "right" | "bottom";
export const EXPAND_SIDES: readonly ExpandSide[] = ["left", "top", "right", "bottom"];
export const EXPAND_AMOUNTS: readonly number[] = [64, 128, 256, 512];

export type EditInspectorProps = {
  readonly expandSides: ReadonlySet<ExpandSide>;
  readonly onExpandSide: (side: ExpandSide) => void;
  readonly expandAmount: number;
  readonly onExpandAmount: (amount: number) => void;
  readonly tool: EditTool;
  readonly onSubmit: (event: FormEvent) => void;
  readonly prompt: string;
  readonly onPrompt: (value: string) => void;
  readonly brushSize: number;
  readonly onBrushSize: (value: number) => void;
  readonly erase: boolean;
  readonly onErase: (value: boolean) => void;
  readonly onClear: () => void;
  readonly editMode: "edit" | "variation";
  readonly onEditMode: (mode: "edit" | "variation") => void;
  readonly size: string;
  readonly modelLabel: string;
  readonly modelReady: boolean;
  readonly canApply: boolean;
  readonly running: GalleryItem | undefined;
  readonly onCancel: () => void;
  readonly onSeeModels: () => void;
  /** Bump to move focus into the text box. */
  readonly focusKey: number;
};

const APPLY: Record<EditTool, string> = {
  brush: "Fill selection",
  instruct: "Apply",
  upscale: "Upscale 2x",
  expand: "Expand",
};

const TITLE: Record<EditTool, string> = {
  brush: "Fill a selection",
  instruct: "Edit with words",
  upscale: "Upscale",
  expand: "Expand the picture",
};

/** The Edit inspector (Doop `oZU7lU2BqM`): the tool's settings on top, cost and the run button below. */
export function EditInspector(props: EditInspectorProps) {
  const { tool, running } = props;
  const promptRef = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (props.focusKey) promptRef.current?.focus();
  }, [props.focusKey]);
  const percent = running?.totalSteps
    ? Math.round(((running.completedSteps ?? 0) / running.totalSteps) * 100)
    : 0;
  return (
    <form
      onSubmit={props.onSubmit}
      aria-label="Edit settings"
      className="flex min-h-0 w-full flex-col border-t border-border min-[728px]:w-75 min-[728px]:shrink-0 min-[728px]:border-t-0 min-[728px]:border-l"
    >
      <div className="flex flex-1 flex-col gap-4 p-4">
        <h2 className="text-sm font-semibold">{TITLE[tool]}</h2>
        {tool === "brush" ? (
          <>
            <div className="flex flex-col gap-2">
              <div className="flex justify-between">
                <label htmlFor="edit-brush-size" className={LABEL}>
                  Brush size
                </label>
                <span className="font-mono text-xs text-muted-foreground tabular-nums">
                  {props.brushSize}
                </span>
              </div>
              <input
                id="edit-brush-size"
                type="range"
                min={4}
                max={100}
                value={props.brushSize}
                onChange={(event) => props.onBrushSize(Number(event.target.value))}
                className="h-4 w-full cursor-pointer accent-state"
              />
            </div>
            <div className="flex items-center gap-1.5">
              <Toggle
                variant="chip"
                size="chip"
                pressed={!props.erase}
                onPressedChange={() => props.onErase(false)}
              >
                Paint
              </Toggle>
              <Toggle
                variant="chip"
                size="chip"
                pressed={props.erase}
                onPressedChange={() => props.onErase(true)}
              >
                Erase
              </Toggle>
              <Button
                type="button"
                variant="ghost-muted"
                size="sm"
                className="ms-auto"
                onClick={props.onClear}
              >
                Clear
              </Button>
            </div>
          </>
        ) : null}
        {tool === "instruct" ? (
          <div role="group" aria-label="Edit mode" className="flex items-center gap-1.5">
            <Toggle
              variant="chip"
              size="chip"
              pressed={props.editMode === "edit"}
              onPressedChange={() => props.onEditMode("edit")}
            >
              Edit this image
            </Toggle>
            <Toggle
              variant="chip"
              size="chip"
              pressed={props.editMode === "variation"}
              onPressedChange={() => props.onEditMode("variation")}
            >
              New variation
            </Toggle>
          </div>
        ) : null}
        {tool === "expand" ? (
          <>
            <div role="group" aria-label="Sides to expand" className="flex flex-col gap-2">
              <span className={LABEL}>Sides</span>
              <div className="flex flex-wrap gap-1.5">
                {EXPAND_SIDES.map((side) => (
                  <Toggle
                    key={side}
                    variant="chip"
                    size="chip"
                    pressed={props.expandSides.has(side)}
                    onPressedChange={() => props.onExpandSide(side)}
                  >
                    {side[0]!.toUpperCase() + side.slice(1)}
                  </Toggle>
                ))}
              </div>
            </div>
            <div role="group" aria-label="Pixels to add" className="flex flex-col gap-2">
              <span className={LABEL}>Add per side</span>
              <div className="flex flex-wrap gap-1.5">
                {EXPAND_AMOUNTS.map((amount) => (
                  <Toggle
                    key={amount}
                    variant="chip"
                    size="chip"
                    pressed={props.expandAmount === amount}
                    onPressedChange={() => props.onExpandAmount(amount)}
                  >
                    {amount} px
                  </Toggle>
                ))}
              </div>
            </div>
            <p className="text-sm tabular-nums">{props.size}</p>
            <div className="flex flex-col gap-2">
              <label htmlFor="edit-prompt" className={LABEL}>
                Fill with
              </label>
              <Textarea
                id="edit-prompt"
                aria-label="What to draw in the new area"
                placeholder="More sky and distant hills"
                value={props.prompt}
                maxLength={4000}
                onChange={(event) => props.onPrompt(event.target.value)}
                className="min-h-20"
              />
            </div>
          </>
        ) : tool === "upscale" ? (
          <>
            <div className="flex flex-col gap-2">
              <span className={LABEL}>Scale</span>
              <div className="flex gap-1.5">
                <Toggle variant="chip" size="chip" pressed>
                  2x
                </Toggle>
                <Hint tip="No 4x model is installed yet">
                  <Toggle variant="chip" size="chip" disabled>
                    4x
                  </Toggle>
                </Hint>
              </div>
            </div>
            <p className="text-sm tabular-nums">{props.size}</p>
          </>
        ) : (
          <div className="flex flex-col gap-2">
            <label htmlFor="edit-prompt" className={LABEL}>
              {tool === "brush" ? "Fill with" : "Describe a change"}
            </label>
            <Textarea
              id="edit-prompt"
              ref={promptRef}
              aria-label="Image edit instructions"
              placeholder={
                tool === "brush"
                  ? "A small potted succulent in a white ceramic pot"
                  : "Make it dusk"
              }
              value={props.prompt}
              maxLength={4000}
              onChange={(event) => props.onPrompt(event.target.value)}
              className="min-h-20"
            />
          </div>
        )}
        <div className="flex flex-col gap-2">
          <span className={LABEL}>Model</span>
          <div className="flex h-8 items-center gap-2 rounded-lg border border-input px-3 text-sm">
            <MonitorIcon className="size-4 text-muted-foreground" />
            {props.modelLabel}
          </div>
        </div>
        {!props.modelReady ? (
          <div
            role="alert"
            className="flex flex-col gap-1.5 rounded-lg border border-error/40 bg-error-surface p-3 text-sm"
          >
            <p className="font-semibold text-error-foreground">Can't edit yet</p>
            <p>This tool needs {props.modelLabel}. Your work stays here.</p>
            <Button type="button" size="sm" variant="outline" onClick={props.onSeeModels}>
              See models
            </Button>
          </div>
        ) : null}
      </div>
      <div className="flex flex-col gap-2 border-t border-border px-4 py-3">
        {running ? (
          <>
            <div role="status" className="flex flex-col gap-2 text-xs">
              <span className="font-medium">
                {running.totalSteps
                  ? `Step ${running.completedSteps ?? 0} of ${running.totalSteps}`
                  : "Working"}
              </span>
              <ProgressBar percent={percent} label="Edit progress" />
            </div>
            <Button type="button" variant="outline" size="lg" onClick={props.onCancel}>
              Cancel
            </Button>
          </>
        ) : (
          <>
            <span className="text-xs">Free, this PC</span>
            <Button type="submit" size="lg" disabled={!props.canApply}>
              {APPLY[tool]}
            </Button>
          </>
        )}
      </div>
    </form>
  );
}
