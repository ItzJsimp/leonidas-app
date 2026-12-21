import { createPortal } from "react-dom";

import type { TaskUndo } from "./useTaskUndo";

/** One line toast for the last edit: its name, an Undo action and (on desktop) the key. */
export function TaskUndoToast({ undo }: { readonly undo: TaskUndo }) {
  const { toast } = undo;
  if (!toast) return null;
  // A portal, so the phone sheet and the centered dialog do not cover it.
  return createPortal(
    <div
      role="status"
      // Above the list (its rows use z 1017) and the phone bulk bar. Enters with a short rise.
      className="fixed bottom-3.5 left-4 z-1100 md:left-54 inline-flex h-8 max-w-[calc(100vw-2rem)] items-center gap-2 rounded-lg border border-border bg-popover pr-1 pl-3 text-2xs whitespace-nowrap text-popover-foreground shadow-lg transition-[opacity,translate] duration-150 starting:translate-y-2 starting:opacity-0 max-md:bottom-24 motion-reduce:transition-none"
    >
      <span className="truncate">{toast.label}</span>
      {toast.stepId !== null ? (
        <>
          <button
            type="button"
            className="inline-flex h-6 items-center rounded-md px-2 font-semibold text-state-text outline-none transition-colors hover:bg-accent focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
            onClick={() => undo.undo(toast.stepId ?? undefined)}
          >
            Undo
          </button>
          <kbd className="mr-1.5 rounded border border-border px-1.5 font-mono text-3xs text-muted-foreground max-md:hidden">
            Ctrl Z
          </kbd>
        </>
      ) : null}
    </div>,
    document.body,
  );
}
