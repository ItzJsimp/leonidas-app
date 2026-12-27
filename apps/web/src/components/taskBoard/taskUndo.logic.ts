import type { TaskBoardCardUpdateInput } from "@t3tools/contracts";

import { priorityLabel, statusLabel, type TaskView } from "./taskBoard.logic";

/** The card fields one edit changes, as sent to `taskBoard.cardUpdate`. */
export type CardPatch = Omit<TaskBoardCardUpdateInput, "taskId" | "projectId" | "actor">;

/** One step the user can undo: a label for the toast and the data to revert it. */
export type UndoStep<T> = { readonly id: number; readonly label: string; readonly data: T };

export type UndoHistory<T> = {
  readonly past: ReadonlyArray<UndoStep<T>>;
  readonly future: ReadonlyArray<UndoStep<T>>;
};

export const MAX_UNDO_STEPS = 200;
export const EMPTY_HISTORY: UndoHistory<never> = { past: [], future: [] };

/** Adds a step, keeps the newest `MAX_UNDO_STEPS`, and clears redo. */
export function pushStep<T>(history: UndoHistory<T>, step: UndoStep<T>): UndoHistory<T> {
  return { past: [...history.past, step].slice(-MAX_UNDO_STEPS), future: [] };
}

/** The step to revert (the newest, or the one a toast names), moved to the redo stack. */
export function takeUndo<T>(history: UndoHistory<T>, id?: number) {
  const step =
    (id === undefined ? history.past.at(-1) : history.past.find((s) => s.id === id)) ?? null;
  if (!step) return { history, step };
  const past = history.past.filter((s) => s !== step);
  return { history: { past, future: [...history.future, step] }, step };
}

/** The newest undone step to apply again, moved back to the undo stack. */
export function takeRedo<T>(history: UndoHistory<T>) {
  const step = history.future.at(-1) ?? null;
  if (!step) return { history, step };
  return { history: { past: [...history.past, step], future: history.future.slice(0, -1) }, step };
}

/** Removes a step that cannot run (its save failed or went stale) from both stacks. */
export function dropStep<T>(history: UndoHistory<T>, id: number): UndoHistory<T> {
  return {
    past: history.past.filter((s) => s.id !== id),
    future: history.future.filter((s) => s.id !== id),
  };
}

// Card fields a patch and a task share by name. Notes and versions are not undoable values.
const UNDOABLE = [
  "title",
  "due",
  "milestone",
  "status",
  "priority",
  "projectSlug",
  "claimedBy",
  "assignee",
  "effort",
  "labels",
] as const;

/** The edits that put the Done when list back. Only a lone edit has a clear reverse. */
function inverseGates(task: TaskView, edit: NonNullable<CardPatch["gates"]>[number]) {
  const gates = task.gates ?? [];
  switch (edit.op) {
    case "add":
      return [{ op: "remove" as const, item: gates.length + 1 }];
    case "edit": {
      const old = gates.find((gate) => gate.item === edit.item);
      return old ? [{ op: "edit" as const, item: edit.item, text: old.text }] : null;
    }
    case "remove": {
      const old = gates.find((gate) => gate.item === edit.item);
      if (!old) return null;
      // An item added back lands last, so move it to where it was.
      return [
        { op: "add" as const, text: old.text },
        ...(edit.item < gates.length
          ? [{ op: "move" as const, item: gates.length, to: edit.item }]
          : []),
      ];
    }
    case "move":
      return [{ op: "move" as const, item: edit.to, to: edit.item }];
  }
}

/** The patch that puts back the task's current value of every field `patch` changes, or null. */
export function inversePatch(task: TaskView, patch: CardPatch): CardPatch | null {
  const before: Record<string, unknown> = {};
  for (const key of UNDOABLE) {
    if (patch[key] !== undefined) before[key] = task[key] ?? (key === "labels" ? [] : null);
  }
  if (patch.props) {
    before.props = Object.fromEntries(
      Object.keys(patch.props).map((key) => [key, task.props?.[key] ?? null]),
    );
  }
  if (patch.check) {
    before.check = patch.check.map(({ item, done }) => ({
      item,
      done: task.gates?.find((gate) => gate.item === item)?.done ?? !done,
    }));
  }
  if (patch.gates) {
    const edit = patch.gates.length === 1 ? patch.gates[0] : undefined;
    const reverse = edit ? inverseGates(task, edit) : null;
    if (!reverse) return null;
    before.gates = reverse;
  }
  return Object.keys(before).length > 0 ? (before as CardPatch) : null;
}

/** The toast text for one edit. */
export function editLabel(patch: CardPatch): string {
  const keys = Object.keys(patch).filter(
    (key) => key !== "expectedUpdatedAt" && key !== "note" && key !== "verified",
  );
  if (keys.length !== 1) return "Task changed";
  if (patch.status) return `Status set to ${statusLabel(patch.status)}`;
  if (patch.priority) return `Priority set to ${priorityLabel(patch.priority)}`;
  if (patch.title !== undefined) return "Title changed";
  if (patch.due !== undefined) return "Due date changed";
  if (patch.assignee !== undefined) return "Owner changed";
  if (patch.projectSlug !== undefined) return "Project changed";
  if (patch.check) return `Done when item ${patch.check[0]?.done ? "ticked" : "cleared"}`;
  if (patch.gates) return "Done when list changed";
  if (patch.props) return "Property changed";
  return "Task changed";
}
