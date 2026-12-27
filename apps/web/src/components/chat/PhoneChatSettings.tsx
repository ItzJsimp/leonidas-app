import { ArrowRightLeftIcon, ChevronDownIcon } from "lucide-react";
import type { ReactNode } from "react";

import { cn } from "~/lib/utils";
import { Button } from "../ui/button";
import { Sheet, SheetDescription, SheetPopup, SheetTitle } from "../ui/sheet";

/**
 * The phone's one place for what applies to the next message. The model name in the composer
 * opens it, so the composer itself keeps one shape and one button row.
 */
export function PhoneChatSettings(props: {
  readonly model: string;
  readonly effort: string | null;
  /** The effort goes under the model, so a bar with more controls still shows the whole name. */
  readonly stacked?: boolean;
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly onHandoff: () => void;
  readonly handoffDisabled: boolean;
  /** The model, effort, account, permission and reply style cards. */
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
        <span
          className={cn(
            "flex min-w-0",
            props.stacked ? "flex-col items-start leading-tight" : "items-center gap-1",
          )}
        >
          <span className="max-w-full truncate font-medium text-foreground">{props.model}</span>
          {props.effort ? (
            <span className={cn("text-muted-foreground", props.stacked && "text-xs")}>
              {props.effort}
            </span>
          ) : null}
        </span>
        <ChevronDownIcon aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
      </button>
      <Sheet open={props.open} onOpenChange={props.onOpenChange}>
        <SheetPopup side="bottom">
          <div className="flex max-h-[85dvh] scrollbar-gutter-both flex-col gap-3 overflow-y-auto px-4 pt-2 pb-safe">
            <span
              aria-hidden
              className="mx-auto h-1 w-9 shrink-0 rounded-full bg-muted-foreground/50"
            />
            <SheetTitle>Chat settings</SheetTitle>
            <SheetDescription className="sr-only">Applies to your next message.</SheetDescription>
            {props.controls}
            {props.workspace ? (
              <div className="shrink-0 rounded-xl border border-border py-1">{props.workspace}</div>
            ) : null}
            <Button
              variant="outline"
              className="mb-3 h-12 shrink-0"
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
