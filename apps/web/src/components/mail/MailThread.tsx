import type { MailThreadMessageView, MailUserChangeAction } from "@t3tools/contracts";
import {
  ArchiveIcon,
  ArrowLeftIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  ForwardIcon,
  MailIcon,
  OctagonAlertIcon,
  PaperclipIcon,
  ReplyIcon,
  Trash2Icon,
} from "lucide-react";
import type { ReactElement } from "react";

import { Button } from "~/components/ui/button";
import { WindowLoading } from "~/components/twoState/RailWindow";

import { IconAction } from "./MailList";
import { MailBody } from "./MailBody";
import {
  type ComposeFields,
  forwardFields,
  formatMailFull,
  recipientLabel,
  replyFields,
  senderLabel,
} from "./mail.logic";
import { useMailThread } from "./useMail";

const OFFLINE = "Mail is not available now. Try again later.";

function Notice({ text }: { readonly text: string }) {
  return (
    <p role="status" className="px-4 py-3 text-sm text-muted-foreground">
      {text}
    </p>
  );
}

function MessageCard(props: { readonly m: MailThreadMessageView; readonly mailbox: string }) {
  const { m } = props;
  const name = senderLabel(m.fromName, m.fromAddress);
  return (
    <article className="px-5 py-4 md:px-8">
      <header className="mb-3 flex items-start gap-3">
        <span
          aria-hidden
          className="flex size-9 shrink-0 items-center justify-center rounded-full bg-muted text-sm font-medium"
        >
          {name.slice(0, 1).toUpperCase()}
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm">
            <span className="font-semibold">{name}</span>{" "}
            {m.fromName ? (
              <span className="text-muted-foreground">&lt;{m.fromAddress}&gt;</span>
            ) : null}
          </p>
          <p className="truncate text-xs text-muted-foreground">
            to {recipientLabel(m.to, props.mailbox)}
          </p>
        </div>
        <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
          {formatMailFull(m.date)}
        </span>
      </header>
      <div className="md:pl-12">
        <MailBody html={m.bodyHtml} text={m.bodyText || m.snippet} />
        {m.attachmentNames.length > 0 ? (
          <ul className="mt-3 flex flex-wrap gap-2">
            {Array.from(m.attachmentNames.entries(), ([at, file]) => (
              <li
                // Two files in one mail can share a name.
                key={`${at}:${file}`}
                className="flex items-center gap-1.5 rounded-lg border border-border px-2.5 py-1 text-xs text-muted-foreground"
              >
                <PaperclipIcon aria-hidden className="size-3.5" />
                {file}
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    </article>
  );
}

/** The full-width open conversation: back, position in the list with its two arrows, then the mail. */
export function ThreadPane(props: {
  readonly mailbox: string;
  readonly threadId: string;
  /** Null when the thread is not in the loaded list, so there is nothing to step through. */
  readonly position: { readonly index: number; readonly count: number } | null;
  readonly onBack: () => void;
  readonly onStep: (by: -1 | 1) => void;
  /** Archive, report spam, delete or mark unread. The caller returns to the list afterwards. */
  readonly onAction: (action: MailUserChangeAction) => void;
  /** Opens the compose window with a reply or a forward filled in. */
  readonly onCompose: (fields: ComposeFields) => void;
}): ReactElement {
  const query = useMailThread(props.mailbox, props.threadId);
  const result = query.data;
  const thread = result?.ok ? result.thread : undefined;
  const { position } = props;
  return (
    <div className="flex min-w-0 flex-1 flex-col overflow-y-auto">
      <div className="flex items-center gap-1 border-b border-border px-2 py-1">
        <IconAction label="Back to list" onClick={props.onBack}>
          <ArrowLeftIcon aria-hidden className="size-4" />
        </IconAction>
        <IconAction label="Archive" onClick={() => props.onAction("archive")}>
          <ArchiveIcon aria-hidden className="size-4" />
        </IconAction>
        <IconAction label="Report spam" onClick={() => props.onAction("spam")}>
          <OctagonAlertIcon aria-hidden className="size-4" />
        </IconAction>
        <IconAction label="Delete" onClick={() => props.onAction("trash")}>
          <Trash2Icon aria-hidden className="size-4" />
        </IconAction>
        <IconAction label="Mark as unread" onClick={() => props.onAction("unread")}>
          <MailIcon aria-hidden className="size-4" />
        </IconAction>
        {position ? (
          <>
            <span className="ml-auto text-xs tabular-nums text-muted-foreground">
              {position.index + 1} of {position.count}
            </span>
            <IconAction
              label="Newer"
              onClick={() => props.onStep(-1)}
              disabled={position.index === 0}
            >
              <ChevronLeftIcon aria-hidden className="size-4" />
            </IconAction>
            <IconAction
              label="Older"
              onClick={() => props.onStep(1)}
              disabled={position.index >= position.count - 1}
            >
              <ChevronRightIcon aria-hidden className="size-4" />
            </IconAction>
          </>
        ) : null}
      </div>
      {!result ? (
        query.error ? (
          <Notice text={OFFLINE} />
        ) : (
          <WindowLoading label="Opening mail" />
        )
      ) : !thread ? (
        <Notice text={result.message} />
      ) : (
        <>
          <h2 className="px-5 pb-1 pt-5 text-xl md:px-8">{thread.subject || "(no subject)"}</h2>
          {thread.messages.map((m) => (
            <MessageCard key={m.id} m={m} mailbox={props.mailbox} />
          ))}
          <div className="flex gap-2 px-5 pb-8 pt-2 md:px-8 md:pl-20">
            <Button
              variant="outline"
              className="max-md:h-11"
              onClick={() =>
                props.onCompose(
                  replyFields(props.mailbox, thread.subject, thread.messages, thread.id),
                )
              }
            >
              <ReplyIcon aria-hidden /> Reply
            </Button>
            <Button
              variant="outline"
              className="max-md:h-11"
              onClick={() => props.onCompose(forwardFields(thread.subject, thread.messages))}
            >
              <ForwardIcon aria-hidden /> Forward
            </Button>
          </div>
        </>
      )}
    </div>
  );
}
