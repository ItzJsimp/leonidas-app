import { type ReactNode, useEffect } from "react";

import { Dialog, DialogPopup } from "~/components/ui/dialog";
import { Sheet, SheetPopup } from "~/components/ui/sheet";
import { cn } from "~/lib/utils";
import { PEEK_WIDTH_PX, type PeekMode } from "./taskPeek.logic";
import type { OpenMode } from "./tasksPage.logic";

// A control with its own use for the arrow keys or Escape keeps them.
const OWN_KEYS =
  "input, textarea, select, [role=menu], [role=listbox], [aria-haspopup], [role=combobox], [contenteditable=true]";

/**
 * Holds the open task in its open mode. Side peek: 468 px beside the table (over the right edge
 * between 640 and 1024 px). Center peek: a card over a dimmed page. Full page fills the task area.
 * On a phone every mode rises as a sheet. Escape closes it and the arrow keys step to the previous
 * or next task, unless a menu or field inside has its own use for the key.
 */
export function TaskPeek(props: {
  readonly mode: PeekMode;
  readonly openIn: OpenMode;
  readonly onClose: () => void;
  readonly onStep: (step: -1 | 1) => void;
  readonly children: ReactNode;
}) {
  const { mode, onClose, onStep } = props;
  useEffect(() => {
    if (mode === "sheet") return; // The sheet closes itself on Escape.
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented) return;
      const target = event.target instanceof Element ? event.target : null;
      if (target?.closest(OWN_KEYS)) return;
      if (event.key === "Escape") {
        // The center card is a dialog and closes itself.
        if (!target?.closest("[role=dialog]")) onClose();
      } else if (
        (event.key === "ArrowUp" || event.key === "ArrowDown") &&
        !event.altKey &&
        !event.ctrlKey &&
        !event.metaKey &&
        !event.shiftKey &&
        // Arrows inside the table or the board belong to them.
        (!target || target === document.body || target.closest("[data-task-peek]"))
      ) {
        event.preventDefault();
        onStep(event.key === "ArrowUp" ? -1 : 1);
      }
    };
    // Capture: the center dialog stops keys from bubbling to the window.
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [mode, onClose, onStep]);

  if (mode === "sheet") {
    return (
      <Sheet open onOpenChange={(open) => !open && onClose()}>
        <SheetPopup side="bottom" showCloseButton={false} className="h-[88dvh]">
          <div aria-hidden className="mx-auto mt-2 h-1 w-10 shrink-0 rounded-full bg-border" />
          <div className="flex min-h-0 flex-1 flex-col rounded-t-2xl pb-safe">{props.children}</div>
        </SheetPopup>
      </Sheet>
    );
  }
  if (props.openIn === "center") {
    return (
      <Dialog open onOpenChange={(open) => !open && onClose()}>
        <DialogPopup
          aria-label="Task details"
          data-task-peek
          bottomStickOnMobile={false}
          showCloseButton={false}
          variant="peek"
        >
          <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">{props.children}</div>
        </DialogPopup>
      </Dialog>
    );
  }
  const fullPage = props.openIn === "full";
  return (
    <aside
      aria-label="Task details"
      data-task-peek
      style={fullPage ? undefined : { width: `min(${PEEK_WIDTH_PX}px, 100%)` }}
      className={cn(
        "flex min-h-0 shrink-0 scrollbar-gutter-both flex-col overflow-y-auto border-l border-border bg-background transition-[translate,opacity] duration-200 ease-drawer starting:translate-x-6 starting:opacity-0 motion-reduce:starting:translate-x-0",
        fullPage && "min-w-0 flex-1",
        !fullPage && mode === "overlay" && "absolute inset-y-0 right-0 z-30 shadow-xl",
      )}
    >
      {fullPage ? (
        <div className="mx-auto flex w-full max-w-4xl flex-1 flex-col">{props.children}</div>
      ) : (
        props.children
      )}
    </aside>
  );
}
