import {
  FileIcon,
  InboxIcon,
  OctagonAlertIcon,
  PlusIcon,
  SendIcon,
  StarIcon,
  Trash2Icon,
} from "lucide-react";
import type { ReactElement } from "react";

import { Button } from "~/components/ui/button";
import { cn } from "~/lib/utils";

import { MAIL_FOLDERS, type MailFolderKey } from "./mail.logic";
import { MailSettings } from "./MailSettings";

const FOLDER_ICON = {
  inbox: InboxIcon,
  starred: StarIcon,
  sent: SendIcon,
  drafts: FileIcon,
  spam: OctagonAlertIcon,
  trash: Trash2Icon,
} as const;

const ROW =
  "flex items-center gap-3 truncate rounded-lg px-2.5 py-1.5 text-left text-sm text-sidebar-foreground hover:bg-sidebar-row-hover focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring max-md:min-h-11";

/** The left column: mailboxes, the fixed folders and the mailbox settings. */
export function MailSidebar(props: {
  readonly addresses: ReadonlyArray<string>;
  readonly mailbox: string;
  readonly folder: MailFolderKey | null;
  readonly agentAccess: boolean;
  readonly signingIn: boolean;
  readonly notice: string;
  readonly className: string;
  readonly onMailbox: (address: string) => void;
  readonly onFolder: (key: MailFolderKey) => void;
  readonly onAdd: () => void;
  readonly onSettingsChanged: () => void;
}): ReactElement {
  return (
    <nav
      aria-label="Mail folders"
      className={cn(
        "shrink-0 flex-col gap-0.5 overflow-y-auto bg-sidebar p-2.5 md:flex md:w-56",
        props.className,
      )}
    >
      {MAIL_FOLDERS.map((f) => {
        const Icon = FOLDER_ICON[f.key];
        return (
          <button
            key={f.key}
            type="button"
            onClick={() => props.onFolder(f.key)}
            aria-current={f.key === props.folder ? "true" : undefined}
            className={cn(ROW, f.key === props.folder && "bg-sidebar-row-selected font-medium")}
          >
            <Icon aria-hidden className="size-4 shrink-0" />
            {f.name}
          </button>
        );
      })}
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
