import type { TaskBoardGateEdit } from "@t3tools/contracts";
import { firstOpenGate, groupSubSteps } from "@t3tools/shared/livePlan";
import { ArrowDownIcon, ArrowUpIcon, PlusIcon, XIcon } from "lucide-react";
import { useState } from "react";

import { Button } from "~/components/ui/button";
import { Checkbox } from "~/components/ui/checkbox";
import { Input } from "~/components/ui/input";

import type { TaskView } from "./taskBoard.logic";
import type { TaskActions } from "./taskBoard.types";
import { useLiveSubSteps } from "./useLiveSubSteps";
import { Tip } from "~/components/twoState/Tip";

/**
 * The Done when list of an AIOS card: tick, rewrite, reorder, remove and add. Reorder uses buttons,
 * not drag, so a phone and a keyboard reach it the same way. Each change is one card update.
 */
export function TaskGates(props: {
  readonly task: TaskView;
  readonly actions: TaskActions;
  readonly busy: boolean;
}) {
  const { task, actions, busy } = props;
  const gates = task.gates ?? [];
  // Read here, not in TaskDetail: a streaming chat updates this thread state many times a second,
  // and only this list should render again.
  const openGate = firstOpenGate(gates);
  const liveSteps = useLiveSubSteps(task);
  const subSteps =
    openGate && liveSteps.length > 0
      ? groupSubSteps(liveSteps, gates.length, openGate.item)
      : undefined;
  const currentGate = openGate?.item;
  const [draft, setDraft] = useState("");
  const [editing, setEditing] = useState<number | null>(null);
  const [text, setText] = useState("");
  const disabled = busy || !actions.canEdit;
  const edit = (edits: ReadonlyArray<TaskBoardGateEdit>) => actions.editGates(task, edits);

  const commitEdit = (item: number, current: string) => {
    const next = text.trim();
    setEditing(null);
    if (next && next !== current) edit([{ op: "edit", item, text: next }]);
  };
  const add = () => {
    const next = draft.trim();
    if (!next) return;
    setDraft("");
    edit([{ op: "add", text: next }]);
  };

  return (
    <div className="flex flex-col gap-1">
      <ul className="flex flex-col gap-0.5" aria-label="Done when items">
        {gates.map((gate, index) => (
          <li
            key={gate.item}
            aria-current={subSteps && gate.item === currentGate ? "step" : undefined}
            className="group flex flex-wrap items-center gap-2 py-0.5"
          >
            <Checkbox
              size="touch"
              checked={gate.done}
              disabled={disabled}
              aria-label={`Done: ${gate.text}`}
              onCheckedChange={(done) => actions.tickGate(task, gate.item, done === true)}
            />
            {editing === gate.item ? (
              <Input
                size="sm"
                autoFocus
                aria-label={`Edit item ${gate.item}`}
                value={text}
                onChange={(event) => setText(event.target.value)}
                onBlur={() => commitEdit(gate.item, gate.text)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") commitEdit(gate.item, gate.text);
                  if (event.key === "Escape") setEditing(null);
                }}
              />
            ) : (
              <button
                type="button"
                disabled={disabled}
                className="min-h-6 min-w-0 flex-1 cursor-text text-left text-sm max-sm:min-h-11 [overflow-wrap:anywhere] disabled:cursor-default"
                onClick={() => {
                  setText(gate.text);
                  setEditing(gate.item);
                }}
              >
                <span className={gate.done ? "text-muted-foreground line-through" : ""}>
                  {gate.text}
                </span>
              </button>
            )}
            <span className="flex shrink-0 items-center opacity-100 sm:opacity-0 sm:group-focus-within:opacity-100 sm:group-hover:opacity-100">
              <Tip text="Move up">
                <Button
                  size="icon-xs"
                  className="max-sm:size-11"
                  variant="ghost"
                  disabled={disabled || index === 0}
                  aria-label={`Move item ${gate.item} up`}
                  onClick={() => edit([{ op: "move", item: gate.item, to: gate.item - 1 }])}
                >
                  <ArrowUpIcon />
                </Button>
              </Tip>
              <Tip text="Move down">
                <Button
                  size="icon-xs"
                  className="max-sm:size-11"
                  variant="ghost"
                  disabled={disabled || index === gates.length - 1}
                  aria-label={`Move item ${gate.item} down`}
                  onClick={() => edit([{ op: "move", item: gate.item, to: gate.item + 1 }])}
                >
                  <ArrowDownIcon />
                </Button>
              </Tip>
              <Tip text="Remove item">
                <Button
                  size="icon-xs"
                  className="max-sm:size-11"
                  variant="ghost"
                  disabled={disabled}
                  aria-label={`Remove item ${gate.item}`}
                  onClick={() => edit([{ op: "remove", item: gate.item }])}
                >
                  <XIcon />
                </Button>
              </Tip>
            </span>
            {subSteps?.get(gate.item)?.length ? (
              <ul
                className="flex basis-full flex-col pl-8 gap-0.5 text-xs text-muted-foreground"
                aria-label={`Live steps for item ${gate.item}`}
              >
                {subSteps.get(gate.item)?.map((step) => (
                  <li
                    key={step.text}
                    className={`[overflow-wrap:anywhere] ${step.status === "completed" ? "line-through" : ""}`}
                  >
                    {step.status === "inProgress" ? "Now: " : ""}
                    {step.text}
                  </li>
                ))}
              </ul>
            ) : null}
          </li>
        ))}
      </ul>
      {actions.canEdit ? (
        <div className="flex items-center gap-2">
          <Input
            size="sm"
            aria-label="Add a Done when item"
            placeholder="Add an item"
            value={draft}
            disabled={disabled}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") add();
            }}
          />
          <Tip text="Add item">
            <Button
              size="icon-xs"
              className="max-sm:size-11"
              variant="outline"
              disabled={disabled || draft.trim() === ""}
              aria-label="Add item"
              onClick={add}
            >
              <PlusIcon />
            </Button>
          </Tip>
        </div>
      ) : null}
    </div>
  );
}
