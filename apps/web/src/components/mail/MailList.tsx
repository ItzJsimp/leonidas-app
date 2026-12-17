import type { MailUserChangeAction } from "@t3tools/contracts";
import {
  ArchiveIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  InboxIcon,
  MailIcon,
  MailOpenIcon,
  OctagonAlertIcon,
  PaperclipIcon,
  RefreshCwIcon,
  StarIcon,
  Trash2Icon,
} from "lucide-react";
import { type ReactElement, useState } from "react";

import { Button } from "~/components/ui/button";
import { Checkbox } from "~/components/ui/checkbox";
import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";
import { cn } from "~/lib/utils";

import { formatMailWhen, type MailGroup, senderLabel, triageActions } from "./mail.logic";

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

const ACTION_ICONS: Partial<Record<MailUserChangeAction, typeof ArchiveIcon>> = {
  archive: ArchiveIcon,
  spam: OctagonAlertIcon,
  trash: Trash2Icon,
  inbox: InboxIcon,
};

/** The folder's triage buttons, in the order Gmail shows them. */
export function TriageButtons(props: {
  readonly folder: string;
  readonly onAction: (action: MailUserChangeAction) => void;
}): ReactElement {
  return (
    <>
      {triageActions(props.folder).map(({ action, label }) => {
        const Icon = ACTION_ICONS[action] ?? ArchiveIcon;
        return (
          <IconAction key={action} label={label} onClick={() => props.onAction(action)}>
            <Icon aria-hidden className="size-4" />
          </IconAction>
        );
      })}
    </>
  );
}

export function MailRow(props: {
  readonly group: MailGroup;
  readonly folder: string;
  readonly selected: boolean;
  /** The keyboard cursor (j and k) is on this row. */
  readonly cursor?: boolean;
  readonly checked: boolean;
  readonly nowMs: number;
  /** Names of the user labels, by id. A label missing here shows no chip. */
  readonly labelNames: ReadonlyMap<string, string>;
  readonly onOpen: () => void;
  readonly onCheck: (checked: boolean) => void;
  readonly onAction: (action: MailUserChangeAction) => void;
}): ReactElement {
  const { group } = props;
  const mail = group.latest;
  const unread = group.unreadIds.length > 0;
  const starred = group.starredIds.length > 0;
  const important = group.labelIds.includes("IMPORTANT");
  const chips = group.labelIds.flatMap((id) => props.labelNames.get(id) ?? []);
  // The hover actions mount on first hover or focus: 4 tooltips on every row slowed folder switches.
  const [hot, setHot] = useState(false);
  return (
    <div
      data-mail-cursor={props.cursor ? "" : undefined}
      onPointerEnter={() => setHot(true)}
      onFocus={() => setHot(true)}
      className={cn(
        "group relative flex items-center gap-1 border-b border-border pl-2 pr-3.5 text-sm hover:bg-surface-raised",
        (props.selected || props.checked) && "bg-surface-raised",
        props.cursor && "ring-1 ring-inset ring-ring",
        !unread && "text-muted-foreground",
      )}
    >
      <Checkbox
        size="touch"
        aria-label="Select conversation"
        checked={props.checked}
        onCheckedChange={(on) => props.onCheck(on === true)}
        className="mx-1.5"
      />
      <IconAction
        label={starred ? "Remove star" : "Star"}
        onClick={() => props.onAction(starred ? "unstar" : "star")}
      >
        <StarIcon
          aria-hidden
          className={cn("size-4", starred ? "fill-warning text-warning" : "text-muted-foreground")}
        />
      </IconAction>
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
        <span className={cn("truncate max-md:order-1", unread && "font-semibold text-foreground")}>
          {senderLabel(mail.fromName, mail.fromAddress)}
          {group.ids.length > 1 ? (
            <span className="ml-1 text-xs font-normal text-muted-foreground">
              {group.ids.length}
            </span>
          ) : null}
        </span>
        <span className="flex min-w-0 items-center gap-2 max-md:order-3 max-md:col-span-2">
          {chips.map((name) => (
            <span
              key={name}
              className="shrink-0 rounded-md bg-muted px-1.5 py-0.5 text-xs text-foreground"
            >
              {name}
            </span>
          ))}
          <span className="min-w-0 truncate">
            <span className={cn(unread && "font-semibold text-foreground")}>
              {mail.subject || "(no subject)"}
            </span>
            <span className="text-muted-foreground"> - {mail.snippet}</span>
          </span>
        </span>
        <span
          className={cn(
            "flex shrink-0 items-center justify-end gap-1.5 text-xs tabular-nums max-md:order-2",
            unread ? "font-semibold text-foreground" : "text-muted-foreground",
          )}
        >
          {group.hasAttachment ? (
            <PaperclipIcon aria-label="Has attachment" className="size-3.5" />
          ) : null}
          {formatMailWhen(mail.date, props.nowMs)}
        </span>
      </button>
      {/* Phones reach the same actions through the checkbox and the bulk bar. */}
      {hot ? (
        <div className="absolute inset-y-0 right-2 hidden items-center gap-0.5 bg-surface-raised pl-2 md:group-focus-within:flex md:group-hover:flex">
          <TriageButtons folder={props.folder} onAction={props.onAction} />
          <IconAction
            label={unread ? "Mark as read" : "Mark as unread"}
            onClick={() => props.onAction(unread ? "read" : "unread")}
          >
            {unread ? (
              <MailOpenIcon aria-hidden className="size-4" />
            ) : (
              <MailIcon aria-hidden className="size-4" />
            )}
          </IconAction>
        </div>
      ) : null}
    </div>
  );
}

/**
 * The list toolbar. With nothing selected: select all, refresh, the page range and the page
 * buttons. With a selection: the count and the bulk actions.
 */
export function ListToolbar(props: {
  readonly folder: string;
  readonly range: string;
  readonly hasPrev: boolean;
  readonly hasNext: boolean;
  readonly selectedCount: number;
  readonly rowCount: number;
  readonly onSelectAll: (all: boolean) => void;
  readonly onRefresh: () => void;
  readonly onPrev: () => void;
  readonly onNext: () => void;
  readonly onBulk: (action: MailUserChangeAction) => void;
}): ReactElement {
  const some = props.selectedCount > 0;
  return (
    <div className="flex items-center gap-1 border-b border-border px-3 py-1">
      <Checkbox
        size="touch"
        aria-label="Select all conversations"
        checked={some && props.selectedCount === props.rowCount}
        indeterminate={some && props.selectedCount < props.rowCount}
        disabled={props.rowCount === 0}
        onCheckedChange={(on) => props.onSelectAll(on === true)}
        className="mx-2"
      />
      {some ? (
        <>
          <span className="mr-1 text-xs text-muted-foreground">{props.selectedCount} selected</span>
          <TriageButtons folder={props.folder} onAction={props.onBulk} />
          <IconAction label="Mark as read" onClick={() => props.onBulk("read")}>
            <MailOpenIcon aria-hidden className="size-4" />
          </IconAction>
          <IconAction label="Mark as unread" onClick={() => props.onBulk("unread")}>
            <MailIcon aria-hidden className="size-4" />
          </IconAction>
        </>
      ) : (
        <IconAction label="Refresh" onClick={props.onRefresh}>
          <RefreshCwIcon aria-hidden className="size-4" />
        </IconAction>
      )}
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
