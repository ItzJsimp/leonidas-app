import { ArrowRightLeftIcon, ChevronDownIcon } from "lucide-react";
import type { ReactNode } from "react";

import { Button } from "../ui/button";
import { Sheet, SheetDescription, SheetPopup, SheetTitle } from "../ui/sheet";

/**
 * The phone's one place for what applies to the next message. The model name in the composer
 * opens it, so the composer itself keeps one shape and one button row.
 */
export function PhoneChatSettings(props: {
  readonly model: string;
  readonly effort: string | null;
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly onHandoff: () => void;
  readonly handoffDisabled: boolean;
  /** The model, permission and reply style pickers. */
  readonly controls: ReactNode;
  /** Folder and branch rows. */
  readonly workspace: ReactNode;
}) {
  return (
    <>
      <button
        type="button"
        aria-label={`Chat settings: ${props.model}${props.effort ? `, ${props.effort}` : ""}`}
        aria-haspopup="dialog"
        onClick={() => props.onOpenChange(true)}
        className="flex h-11 min-w-0 items-center gap-1 rounded-lg px-0.5 text-sm outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
      >
        <span className="truncate font-medium text-foreground">{props.model}</span>
        {props.effort ? <span className="text-muted-foreground">{props.effort}</span> : null}
        <ChevronDownIcon aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
      </button>
      <Sheet open={props.open} onOpenChange={props.onOpenChange}>
        <SheetPopup side="bottom">
          <div className="flex max-h-[75dvh] flex-col gap-3 overflow-y-auto p-4 pb-safe">
            <SheetTitle>Chat settings</SheetTitle>
            <SheetDescription className="sr-only">Applies to your next message.</SheetDescription>
            <div className="flex flex-col items-start gap-2">{props.controls}</div>
            {props.workspace}
            <Button
              variant="outline"
              disabled={props.handoffDisabled}
              onClick={() => {
                props.onOpenChange(false);
                props.onHandoff();
              }}
            >
              <ArrowRightLeftIcon aria-hidden />
              Handoff
            </Button>
          </div>
        </SheetPopup>
      </Sheet>
    </>
  );
}
