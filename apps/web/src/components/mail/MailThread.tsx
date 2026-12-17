import type {
  MailLabelView,
  MailThreadMessageView,
  MailUserChangeAction,
} from "@t3tools/contracts";
import {
  ArrowLeftIcon,
  CheckIcon,
  CopyIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  ForwardIcon,
  MailIcon,
  PaperclipIcon,
  ReplyIcon,
  SmilePlusIcon,
  StarIcon,
} from "lucide-react";
import { type ReactElement, useState } from "react";

import { Button } from "~/components/ui/button";
import { WindowLoading } from "~/components/twoState/RailWindow";

import { IconAction, TriageButtons } from "./MailList";
import { MailBody } from "./MailBody";
import { MailAttachmentPreview, type OpenAttachment } from "./MailAttachmentPreview";
import { download, MessageMenu } from "./MailMessageMenu";
import { Popover, PopoverPopup, PopoverTrigger } from "~/components/ui/popover";
import { htmlToText } from "./mailHtml";
import {
  type ComposeFields,
  findCode,
  previewKind,
  forwardFields,
  formatMailFull,
  recipientLabel,
  replyFields,
  senderLabel,
} from "./mail.logic";
import { useMailAttachment, useMailThread } from "./useMail";
import { useMailKeys } from "./useMailKeys";

const OFFLINE = "Mail is not available now. Try again later.";

function Notice({ text }: { readonly text: string }) {
  return (
    <p role="status" className="px-4 py-3 text-sm text-muted-foreground">
      {text}
    </p>
  );
}

const REACTIONS = ["👍", "❤️", "😂", "🎉", "😮", "🙏"] as const;

/** The smile button: one tap sends a Gmail reaction to this message. */
function ReactButton({ onReact }: { readonly onReact: (emoji: string) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <Button
            variant="ghost-muted"
            size="icon"
            aria-label="Add reaction"
            className="max-md:size-11"
          />
        }
      >
        <SmilePlusIcon aria-hidden className="size-4" />
      </PopoverTrigger>
      <PopoverPopup align="end" aria-label="Reactions">
        <div className="flex gap-1">
          {REACTIONS.map((emoji) => (
            <Button
              key={emoji}
              variant="ghost"
              size="icon"
              aria-label={`React ${emoji}`}
              className="max-md:size-11"
              onClick={() => {
                setOpen(false);
                onReact(emoji);
              }}
            >
              <span className="text-lg">{emoji}</span>
            </Button>
          ))}
        </div>
      </PopoverPopup>
    </Popover>
  );
}

const fromBase64Url = (data: string): Uint8Array<ArrayBuffer> =>
  Uint8Array.from(atob(data.replaceAll("-", "+").replaceAll("_", "/")), (c) => c.charCodeAt(0));

/** Gmail's code card: a one-time code from the mail, ready to copy. */
function CodeCard({ code }: { readonly code: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="mx-5 mt-3 flex items-center gap-4 rounded-xl border border-border bg-muted/40 px-4 py-3 md:mx-8">
      <div className="min-w-0 flex-1">
        <p className="text-xs text-muted-foreground">Code</p>
        <p className="font-mono text-2xl tracking-widest tabular-nums">{code}</p>
      </div>
      <Button
        className="max-md:h-11"
        onClick={() => void navigator.clipboard.writeText(code).then(() => setCopied(true))}
      >
        {copied ? <CheckIcon aria-hidden /> : <CopyIcon aria-hidden />}
        {copied ? "Copied" : "Copy code"}
      </Button>
    </div>
  );
}

function MessageCard(props: {
  readonly m: MailThreadMessageView;
  readonly mailbox: string;
  readonly subject: string;
  readonly labels: ReadonlyArray<MailLabelView>;
  readonly onReply: () => void;
  readonly onForward: () => void;
  readonly onReact: (emoji: string) => void;
  readonly onChange: (action: MailUserChangeAction, label?: string, leave?: boolean) => void;
  readonly onNotice: (text: string) => void;
}) {
  const { m } = props;
  const readAttachment = useMailAttachment();
  const [opened, setOpened] = useState<OpenAttachment | null>(null);
  // PDFs and pictures open in the app. Other files save, as before.
  const open = async (index: number) => {
    const file = await readAttachment(props.mailbox, m.id, index);
    if (!file.ok) {
      props.onNotice(file.message);
      return;
    }
    const kind = previewKind(file.mimeType, file.name);
    const type = kind === "pdf" ? "application/pdf" : file.mimeType;
    const blob = new Blob([fromBase64Url(file.data)], { type });
    if (kind === null) download(blob, file.name);
    else setOpened({ name: file.name, kind, blob, url: URL.createObjectURL(blob) });
  };
  const closePreview = () => {
    if (opened) URL.revokeObjectURL(opened.url);
    setOpened(null);
  };
  const name = senderLabel(m.fromName, m.fromAddress);
  const starred = m.labelIds.includes("STARRED");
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
        <span className="shrink-0 pt-2 text-xs tabular-nums text-muted-foreground max-md:hidden">
          {formatMailFull(m.date)}
        </span>
        <div className="-mt-1 flex shrink-0 items-center">
          <IconAction
            label={starred ? "Remove star" : "Star"}
            onClick={() => props.onChange(starred ? "unstar" : "star")}
          >
            <StarIcon
              aria-hidden
              className={starred ? "size-4 fill-warning text-warning" : "size-4"}
            />
          </IconAction>
          <ReactButton onReact={props.onReact} />
          <IconAction label="Reply" onClick={props.onReply}>
            <ReplyIcon aria-hidden className="size-4" />
          </IconAction>
          <MessageMenu
            mailbox={props.mailbox}
            subject={props.subject}
            m={m}
            labels={props.labels}
            onReply={props.onReply}
            onForward={props.onForward}
            onChange={props.onChange}
            onNotice={props.onNotice}
          />
        </div>
      </header>
      <div className="md:pl-12">
        <MailBody html={m.bodyHtml} text={m.bodyText || m.snippet} />
        {m.attachmentNames.length > 0 ? (
          <ul className="mt-3 flex flex-wrap gap-2">
            {Array.from(m.attachmentNames.entries(), ([at, file]) => (
              // Two files in one mail can share a name.
              <li key={`${at}:${file}`}>
                <button
                  type="button"
                  aria-label={`${previewKind("", file) ? "Open" : "Download"} ${file}`}
                  onClick={() => void open(at)}
                  className="flex items-center gap-1.5 rounded-lg border border-border px-2.5 py-1 text-xs text-muted-foreground hover:bg-accent focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring max-md:min-h-11"
                >
                  <PaperclipIcon aria-hidden className="size-3.5" />
                  {file}
                </button>
              </li>
            ))}
          </ul>
        ) : null}
        <MailAttachmentPreview file={opened} onClose={closePreview} />
      </div>
    </article>
  );
}

/** The full-width open conversation: back, position in the list with its two arrows, then the mail. */
/** Marketing mail keeps junk in its plain text part, so a reply quotes what the HTML shows. */
const quotable = (messages: ReadonlyArray<MailThreadMessageView>) =>
  messages.map((m) => ({
    ...m,
    bodyText: (m.bodyHtml && htmlToText(m.bodyHtml)) || m.bodyText,
  }));

export function ThreadPane(props: {
  readonly mailbox: string;
  readonly folder: string;
  readonly threadId: string;
  /** Null when the thread is not in the loaded list, so there is nothing to step through. */
  readonly position: { readonly index: number; readonly count: number } | null;
  readonly onBack: () => void;
  readonly onStep: (by: -1 | 1) => void;
  /** A triage action for the folder, or mark unread. The caller returns to the list afterwards. */
  readonly onAction: (action: MailUserChangeAction) => void;
  /** Opens the compose window with a reply or a forward filled in. */
  readonly onCompose: (fields: ComposeFields) => void;
  readonly labels: ReadonlyArray<MailLabelView>;
  /** A change that keeps the mail open. Resolves true when it worked. */
  readonly onChange: (
    ids: ReadonlyArray<string>,
    action: MailUserChangeAction,
    label?: string,
  ) => Promise<boolean>;
  readonly onNotice: (text: string) => void;
  /** Sends at once, after the Undo window. Used for reactions. */
  readonly onSend: (fields: ComposeFields) => void;
}): ReactElement {
  const query = useMailThread(props.mailbox, props.threadId);
  const [showAll, setShowAll] = useState(false);
  const result = query.data;
  const thread = result?.ok ? result.thread : undefined;
  const { position } = props;
  const latest = thread?.messages.at(-1);
  const code = latest
    ? findCode(
        thread?.subject ?? "",
        (latest.bodyHtml && htmlToText(latest.bodyHtml)) || latest.bodyText,
      )
    : null;

  const changeOne = (
    m: MailThreadMessageView,
    action: MailUserChangeAction,
    label?: string,
    leave = false,
  ) => {
    // The last message going away leaves nothing to read, so the list comes back.
    if (leave && (action === "unread" || (thread?.messages.length ?? 0) <= 1)) props.onBack();
    void props.onChange([m.id], action, label).then((ok) => {
      if (ok) query.refresh();
    });
  };

  const replyTo = (m: MailThreadMessageView) =>
    replyFields(props.mailbox, thread?.subject ?? "", quotable([m]), props.threadId);

  useMailKeys((key) => {
    const run: Record<string, () => void> = {
      u: props.onBack,
      Escape: props.onBack,
      j: () => position && position.index < position.count - 1 && props.onStep(1),
      k: () => position && position.index > 0 && props.onStep(-1),
      e: () =>
        props.onAction(props.folder === "SPAM" || props.folder === "TRASH" ? "inbox" : "archive"),
      "#": () => props.onAction("trash"),
      "!": () => props.onAction("spam"),
      U: () => props.onAction("unread"),
      r: () => latest && props.onCompose(replyTo(latest)),
      a: () => latest && props.onCompose(replyTo(latest)),
      f: () =>
        latest && thread && props.onCompose(forwardFields(thread.subject, quotable([latest]))),
      s: () => latest && changeOne(latest, latest.labelIds.includes("STARRED") ? "unstar" : "star"),
    };
    const action = run[key];
    action?.();
    return action !== undefined;
  });

  // Gmail folds the middle of a long conversation into one "older messages" line.
  const messages = thread?.messages ?? [];
  const folded = !showAll && messages.length >= 4 ? messages.length - 3 : 0;
  return (
    <div className="flex min-w-0 flex-1 flex-col overflow-y-auto">
      <div className="flex items-center gap-1 border-b border-border px-2 py-1">
        <IconAction label="Back to list" onClick={props.onBack}>
          <ArrowLeftIcon aria-hidden className="size-4" />
        </IconAction>
        <TriageButtons folder={props.folder} onAction={props.onAction} />
        <IconAction label="Mark as unread" onClick={() => props.onAction("unread")}>
          <MailIcon aria-hidden className="size-4" />
        </IconAction>
        {position ? (
          <>
            <span className="ml-auto whitespace-nowrap text-xs tabular-nums text-muted-foreground">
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
          {code ? <CodeCard code={code} /> : null}
          {folded > 0 ? (
            <>
              <button
                type="button"
                onClick={() => setShowAll(true)}
                className="flex w-full items-center gap-3 px-5 py-3 text-left text-sm text-muted-foreground hover:bg-surface-raised focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring md:px-8"
              >
                <span className="font-medium text-foreground">
                  {senderLabel(messages[0]!.fromName, messages[0]!.fromAddress)}
                </span>
                <span className="min-w-0 flex-1 truncate">{messages[0]!.snippet}</span>
              </button>
              <button
                type="button"
                onClick={() => setShowAll(true)}
                className="mx-5 my-1 self-start rounded-full border border-border px-3 py-1 text-xs text-muted-foreground hover:bg-surface-raised focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring max-md:min-h-11 md:mx-8"
              >
                {folded === 1 ? "1 older message" : `${folded} older messages`}
              </button>
            </>
          ) : null}
          {(folded > 0 ? messages.slice(-2) : messages).map((m) => (
            <MessageCard
              key={m.id}
              m={m}
              mailbox={props.mailbox}
              subject={thread.subject}
              labels={props.labels}
              onReply={() => props.onCompose(replyTo(m))}
              onReact={(emoji) => props.onSend({ ...replyTo(m), reaction: emoji })}
              onForward={() => props.onCompose(forwardFields(thread.subject, quotable([m])))}
              onChange={(action, label, leave) => changeOne(m, action, label, leave)}
              onNotice={props.onNotice}
            />
          ))}
          <div className="flex gap-2 px-5 pb-8 pt-2 md:px-8 md:pl-20">
            <Button
              variant="outline"
              className="max-md:h-11"
              onClick={() =>
                props.onCompose(
                  replyFields(props.mailbox, thread.subject, quotable(thread.messages), thread.id),
                )
              }
            >
              <ReplyIcon aria-hidden /> Reply
            </Button>
            <Button
              variant="outline"
              className="max-md:h-11"
              onClick={() =>
                props.onCompose(forwardFields(thread.subject, quotable(thread.messages)))
              }
            >
              <ForwardIcon aria-hidden /> Forward
            </Button>
          </div>
        </>
      )}
    </div>
  );
}
