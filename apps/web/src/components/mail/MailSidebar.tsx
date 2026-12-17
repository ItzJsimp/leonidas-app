import type { MailLabelView } from "@t3tools/contracts";
import {
  FileIcon,
  InboxIcon,
  OctagonAlertIcon,
  PencilIcon,
  PlusIcon,
  SendIcon,
  TagIcon,
  StarIcon,
  Trash2Icon,
} from "lucide-react";
import type { ReactElement } from "react";

import { Button } from "~/components/ui/button";
import { cn } from "~/lib/utils";

import { MAIL_FOLDERS } from "./mail.logic";
import { MailSettings } from "./MailSettings";

const FOLDER_ICON = {
  INBOX: InboxIcon,
  STARRED: StarIcon,
  SENT: SendIcon,
  DRAFT: FileIcon,
  SPAM: OctagonAlertIcon,
  TRASH: Trash2Icon,
} as const;

const ROW =
  "flex items-center gap-3 truncate rounded-lg px-2.5 py-1.5 text-left text-sm text-sidebar-foreground hover:bg-sidebar-row-hover focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring max-md:min-h-11";

/** The left column: mailboxes, the fixed folders and the mailbox settings. */
export function MailSidebar(props: {
  readonly addresses: ReadonlyArray<string>;
  readonly mailbox: string;
  /** The open folder or label id, or null while a search is showing. */
  readonly folder: string | null;
  readonly labels: ReadonlyArray<MailLabelView>;
  readonly agentAccess: boolean;
  readonly signingIn: boolean;
  readonly notice: string;
  readonly className: string;
  readonly onMailbox: (address: string) => void;
  readonly onFolder: (id: string) => void;
  readonly onAdd: () => void;
  readonly onCompose: () => void;
  readonly onSettingsChanged: () => void;
}): ReactElement {
  const userLabels = props.labels.filter((l) => l.kind === "user");
  return (
    <nav
      aria-label="Mail folders"
      className={cn(
        "shrink-0 flex-col gap-0.5 overflow-y-auto bg-sidebar p-2.5 md:flex md:w-56",
        props.className,
      )}
    >
      <Button size="lg" className="mb-2" onClick={props.onCompose}>
        <PencilIcon aria-hidden /> Compose
      </Button>
      {MAIL_FOLDERS.map((f) => {
        const Icon = FOLDER_ICON[f.id];
        const counts = props.labels.find((l) => l.id === f.id);
        // Gmail shows unread mail for the inbox and spam, and the number of drafts.
        const shown = f.id === "DRAFT" ? counts?.total : counts?.unread;
        return (
          <button
            key={f.id}
            type="button"
            onClick={() => props.onFolder(f.id)}
            aria-current={f.id === props.folder ? "true" : undefined}
            className={cn(ROW, f.id === props.folder && "bg-sidebar-row-selected font-medium")}
          >
            <Icon aria-hidden className="size-4 shrink-0" />
            <span className="flex-1 truncate">{f.name}</span>
            {shown ? <span className="text-xs tabular-nums">{shown}</span> : null}
          </button>
        );
      })}
      {userLabels.length > 0 ? (
        <>
          <p className="mt-4 px-2.5 text-xs text-muted-foreground">Labels</p>
          {userLabels.map((label) => (
            <button
              key={label.id}
              type="button"
              onClick={() => props.onFolder(label.id)}
              aria-current={label.id === props.folder ? "true" : undefined}
              className={cn(
                ROW,
                label.id === props.folder && "bg-sidebar-row-selected font-medium",
              )}
            >
              <TagIcon aria-hidden className="size-4 shrink-0" />
              <span className="flex-1 truncate">{label.name}</span>
              {label.unread ? <span className="text-xs tabular-nums">{label.unread}</span> : null}
            </button>
          ))}
        </>
      ) : null}
      <p className="mt-4 px-2.5 text-xs text-muted-foreground">Mailboxes</p>
      {props.addresses.map((address) => (
        <button
          key={address}
          type="button"
          onClick={() => props.onMailbox(address)}
          aria-current={address === props.mailbox ? "true" : undefined}
          className={cn(ROW, address === props.mailbox && "bg-sidebar-row-selected font-medium")}
        >
          {address}
        </button>
      ))}
      <Button
        size="compact"
        variant="ghost-muted"
        className="mt-1 justify-start max-md:h-11"
        disabled={props.signingIn}
        onClick={props.onAdd}
      >
        <PlusIcon aria-hidden /> Add mailbox
      </Button>
      {props.notice ? (
        <p role="status" className="px-2.5 py-2 text-xs text-muted-foreground">
          {props.notice}
        </p>
      ) : null}
      <MailSettings
        mailbox={props.mailbox}
        agentAccess={props.agentAccess}
        onChanged={props.onSettingsChanged}
      />
    </nav>
  );
}
