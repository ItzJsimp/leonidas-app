import type { MailSummaryView } from "@t3tools/contracts";
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  PaperclipIcon,
  RefreshCwIcon,
  StarIcon,
} from "lucide-react";
import type { ReactElement } from "react";

import { Button } from "~/components/ui/button";
import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";
import { cn } from "~/lib/utils";

import { formatMailWhen, senderLabel } from "./mail.logic";

/** An icon-only button with a tooltip. Phones get a 44 px target. */
export function IconAction(props: {
  readonly label: string;
  readonly onClick: () => void;
  readonly disabled?: boolean;
  readonly children: ReactElement;
}): ReactElement {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            variant="ghost-muted"
            size="icon"
            aria-label={props.label}
            disabled={props.disabled}
            className="max-md:size-11"
            onClick={props.onClick}
          />
        }
      >
        {props.children}
      </TooltipTrigger>
      <TooltipPopup>{props.label}</TooltipPopup>
    </Tooltip>
  );
}

export function MailRow(props: {
  readonly mail: MailSummaryView;
  readonly selected: boolean;
  readonly nowMs: number;
  readonly onOpen: () => void;
}): ReactElement {
  const { mail } = props;
  const starred = mail.labelIds.includes("STARRED");
  const important = mail.labelIds.includes("IMPORTANT");
  return (
    <div
      className={cn(
        "group relative flex items-center gap-1 border-b border-border pl-3 pr-3.5 text-sm hover:bg-surface-raised",
        props.selected && "bg-surface-raised",
        !mail.unread && "text-muted-foreground",
      )}
    >
      <StarIcon
        aria-label={starred ? "Starred" : undefined}
        aria-hidden={starred ? undefined : true}
        className={cn(
          "size-4 shrink-0",
          starred ? "fill-warning text-warning" : "text-muted-foreground/60",
        )}
      />
      <ChevronRightIcon
        aria-label={important ? "Important" : undefined}
        aria-hidden={important ? undefined : true}
        className={cn("size-4 shrink-0", important ? "text-state" : "text-muted-foreground/40")}
      />
      <button
        type="button"
        onClick={props.onOpen}
        aria-current={props.selected ? "true" : undefined}
        className="grid min-w-0 flex-1 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 py-2 text-left focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring max-md:min-h-11 md:grid-cols-[11rem_minmax(0,1fr)_auto]"
      >
        <span
          className={cn("truncate max-md:order-1", mail.unread && "font-semibold text-foreground")}
        >
          {senderLabel(mail.fromName, mail.fromAddress)}
        </span>
        <span className="min-w-0 truncate max-md:order-3 max-md:col-span-2">
          <span className={cn(mail.unread && "font-semibold text-foreground")}>
            {mail.subject || "(no subject)"}
          </span>
          <span className="text-muted-foreground"> - {mail.snippet}</span>
        </span>
        <span
          className={cn(
            "flex shrink-0 items-center justify-end gap-1.5 text-xs tabular-nums max-md:order-2",
            mail.unread ? "font-semibold text-foreground" : "text-muted-foreground",
          )}
        >
          {mail.hasAttachment ? (
            <PaperclipIcon aria-label="Has attachment" className="size-3.5" />
          ) : null}
          {formatMailWhen(mail.date, props.nowMs)}
        </span>
      </button>
    </div>
  );
}

/** The list toolbar: refresh on the left, the page range and the two page buttons on the right. */
export function ListToolbar(props: {
  readonly range: string;
  readonly hasPrev: boolean;
  readonly hasNext: boolean;
  readonly onRefresh: () => void;
  readonly onPrev: () => void;
  readonly onNext: () => void;
}): ReactElement {
  return (
    <div className="flex items-center gap-1 border-b border-border px-2 py-1">
      <IconAction label="Refresh" onClick={props.onRefresh}>
        <RefreshCwIcon aria-hidden className="size-4" />
      </IconAction>
      <span className="ml-auto text-xs tabular-nums text-muted-foreground">{props.range}</span>
      <IconAction label="Newer" onClick={props.onPrev} disabled={!props.hasPrev}>
        <ChevronLeftIcon aria-hidden className="size-4" />
      </IconAction>
      <IconAction label="Older" onClick={props.onNext} disabled={!props.hasNext}>
        <ChevronRightIcon aria-hidden className="size-4" />
      </IconAction>
    </div>
  );
}
