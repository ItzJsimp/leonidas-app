import { useEffect, useRef, useState } from "react";

import { useStableCallback } from "~/hooks/useStableCallback";

import {
  EMPTY_HISTORY,
  dropStep,
  pushStep,
  takeRedo,
  takeUndo,
  type UndoHistory,
} from "./taskUndo.logic";

/** Reverts and re-applies one step. Each resolves false when it did not change the card. */
export type UndoAction = {
  readonly undo: () => Promise<boolean>;
  readonly redo: () => Promise<boolean>;
};

/** The toast on screen. `stepId` is the step its Undo button reverts, or null for a plain notice. */
export type UndoToast = {
  readonly key: number;
  readonly label: string;
  readonly stepId: number | null;
};

export type TaskUndo = {
  readonly toast: UndoToast | null;
  /** Adds a step and shows its toast. Returns the id for `drop`. */
  readonly record: (label: string, action: UndoAction) => number;
  /** Removes a step whose save failed, and its toast. */
  readonly drop: (id: number) => void;
  readonly undo: (stepId?: number) => void;
};

const UNDO_TOAST_MS = 8_000;
const TEXT_TARGET = "input, textarea, select, [contenteditable]";

/**
 * One undo history for the Tasks page. Ctrl+Z undoes and Ctrl+Shift+Z redoes, except in a text
 * field, which keeps its own undo.
 */
export function useTaskUndo(): TaskUndo {
  const history = useRef<UndoHistory<UndoAction>>(EMPTY_HISTORY);
  const nextId = useRef(1);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // One undo or redo at a time, so fast key presses apply in order.
  const running = useRef(false);
  const [toast, setToast] = useState<UndoToast | null>(null);
  const shown = useRef(0);

  const show = (label: string, stepId: number | null) => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setToast(null), UNDO_TOAST_MS);
    setToast({ key: ++shown.current, label, stepId });
  };

  const run = async (direction: "undo" | "redo", stepId?: number) => {
    if (running.current) return;
    const taken =
      direction === "undo" ? takeUndo(history.current, stepId) : takeRedo(history.current);
    if (!taken.step) {
      show(`Nothing to ${direction}`, null);
      return;
    }
    const { step } = taken;
    history.current = taken.history;
    running.current = true;
    let applied = false;
    // try/catch, not try/finally: the React Compiler cannot compile finally without catch.
    try {
      applied = await step.data[direction]();
    } catch {
      applied = false;
    }
    running.current = false;
    // A step that did not apply (a stale card, a failed save) cannot be repeated over the card.
    if (applied) show(`${direction === "undo" ? "Undone" : "Redone"}: ${step.label}`, null);
    else history.current = dropStep(history.current, step.id);
  };

  const record = (label: string, action: UndoAction) => {
    const id = nextId.current++;
    history.current = pushStep(history.current, { id, label, data: action });
    show(label, id);
    return id;
  };

  const drop = (id: number) => {
    history.current = dropStep(history.current, id);
    setToast((current) => (current?.stepId === id ? null : current));
  };

  const onKeyDown = useStableCallback((event: KeyboardEvent) => {
    if (!(event.ctrlKey || event.metaKey) || event.altKey || event.defaultPrevented) return;
    if (event.key.toLowerCase() !== "z") return;
    if (event.target instanceof Element && event.target.closest(TEXT_TARGET)) return;
    event.preventDefault();
    void run(event.shiftKey ? "redo" : "undo");
  });
  useEffect(() => {
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      if (timer.current) clearTimeout(timer.current);
    };
  }, [onKeyDown]);

  return { toast, record, drop, undo: (stepId) => void run("undo", stepId) };
}
