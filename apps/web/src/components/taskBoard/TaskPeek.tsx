import { type ReactNode, useEffect } from "react";

import { Sheet, SheetPopup } from "~/components/ui/sheet";
import { cn } from "~/lib/utils";
import { PEEK_WIDTH_PX, type PeekMode } from "./taskPeek.logic";

/**
 * Holds the open task. Beside the table it is a 468 px side peek, between 640 and 1024 px it
 * floats over the right edge, and on a phone it rises as a sheet. Full Page fills the task area.
 * Escape closes it unless a menu or field inside has its own use for the key.
 */
export function TaskPeek(props: {
  readonly mode: PeekMode;
  readonly fullPage: boolean;
  readonly onClose: () => void;
  readonly children: ReactNode;
}) {
  const { mode, onClose } = props;
  useEffect(() => {
    if (mode === "sheet") return; // The sheet closes itself on Escape.
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      if (
        event.target instanceof Element &&
        event.target.closest("input, textarea, select, [role=menu], [role=listbox], [role=dialog]")
      ) {
        return;
      }
      onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [mode, onClose]);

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
  return (
    <aside
      aria-label="Task details"
      style={props.fullPage ? undefined : { width: `min(${PEEK_WIDTH_PX}px, 100%)` }}
      className={cn(
        "flex min-h-0 shrink-0 scrollbar-gutter-both flex-col overflow-y-auto border-l border-border bg-background transition-[translate,opacity] duration-200 ease-drawer starting:translate-x-6 starting:opacity-0 motion-reduce:starting:translate-x-0",
        props.fullPage && "min-w-0 flex-1",
        !props.fullPage && mode === "overlay" && "absolute inset-y-0 right-0 z-30 shadow-xl",
      )}
    >
      {props.fullPage ? (
        <div className="mx-auto flex w-full max-w-4xl flex-1 flex-col">{props.children}</div>
      ) : (
        props.children
      )}
    </aside>
  );
}
