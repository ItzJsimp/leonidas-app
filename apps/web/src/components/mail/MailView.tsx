import type { MailSummaryView } from "@t3tools/contracts";
import {
  ArrowLeftIcon,
  MailIcon,
  MenuIcon,
  PaperclipIcon,
  PlusIcon,
  SearchIcon,
} from "lucide-react";
import { type FormEvent, type ReactElement, useEffect, useState } from "react";

import { WindowEmpty, WindowLoading } from "~/components/twoState/RailWindow";
import { WindowHeader } from "~/components/twoState/WindowHeader";
import { Button } from "~/components/ui/button";
import { SidebarInset } from "~/components/ui/sidebar";
import { cn } from "~/lib/utils";

import { DraftPanel } from "./DraftPanel";
import { MailBody } from "./MailBody";
import { MailSettings } from "./MailSettings";
import { formatMailWhen, replyDraftFor, senderLabel } from "./mail.logic";
import { useMailboxes, useMailConnect, useMailList, useMailThread } from "./useMail";

const OFFLINE = "Mail is not available now. Try again later.";
/** A check with nothing new costs one small request. */
const REFRESH_MS = 20_000;

function Notice({ text }: { readonly text: string }) {
  return (
    <p role="status" className="px-4 py-3 text-sm text-muted-foreground">
      {text}
    </p>
  );
}

function MessageRow(props: {
  readonly mail: MailSummaryView;
  readonly selected: boolean;
  readonly nowMs: number;
  readonly onOpen: () => void;
}) {
  const { mail } = props;
  return (
    <button
      type="button"
      onClick={props.onOpen}
      aria-current={props.selected ? "true" : undefined}
      className={cn(
        "flex w-full items-center gap-2.5 border-b border-border px-3.5 py-2.5 text-left text-sm focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
        props.selected && "bg-surface-raised",
        !mail.unread && "text-muted-foreground",
      )}
    >
      <span
        aria-label={mail.unread ? "Unread" : undefined}
        className={cn("size-2 shrink-0 rounded-full", mail.unread && "bg-state")}
      />
      <span className={cn("w-28 shrink-0 truncate", mail.unread && "font-medium text-foreground")}>
        {senderLabel(mail.fromName, mail.fromAddress)}
      </span>
      <span className="min-w-0 flex-1 truncate">
        <span className={cn(mail.unread && "font-medium text-foreground")}>{mail.subject}</span>{" "}
        <span className="text-muted-foreground">{mail.snippet}</span>
      </span>
      {mail.hasAttachment ? (
        <PaperclipIcon aria-label="Has attachment" className="size-3.5 shrink-0" />
      ) : null}
      <span className="shrink-0 text-2xs tabular-nums text-muted-foreground">
        {formatMailWhen(mail.date, props.nowMs)}
      </span>
    </button>
  );
}

/** One page of rows. The first inbox page paints from the local copy, then Gmail's answer lands. */
function InboxPage(props: {
  readonly mailbox: string;
  readonly query: string;
  readonly pageToken: string | undefined;
  readonly threadId: string | null;
  readonly nowMs: number;
  readonly onOpen: (threadId: string) => void;
  /** Set on the last page only. */
  readonly onMore: ((pageToken: string) => void) | undefined;
}) {
  const first = props.pageToken === undefined;
  const fresh = useMailList(props.mailbox, props.query, { pageToken: props.pageToken });
  const local = useMailList(first && !props.query.trim() ? props.mailbox : null, "", {
    cached: true,
  });
  const data = fresh.data ?? (local.data?.messages.length ? local.data : undefined);
  const { refresh } = fresh;

  useEffect(() => {
    if (!first) return;
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") refresh();
    }, REFRESH_MS);
    return () => clearInterval(timer);
  }, [first, refresh]);

  if (!data)
    return fresh.error ? <Notice text={OFFLINE} /> : <WindowLoading label="Loading inbox" />;
  if (!data.ok) return <Notice text={data.message} />;
  if (first && data.messages.length === 0) {
    return (
      <Notice text={props.query.trim() ? "No mail matches that search." : "Your inbox is empty."} />
    );
  }
  const next = data.nextPageToken;
  return (
    <>
      {data.messages.map((mail) => (
        <MessageRow
          key={mail.id}
          mail={mail}
          nowMs={props.nowMs}
          selected={mail.threadId === props.threadId}
          onOpen={() => props.onOpen(mail.threadId)}
        />
      ))}
      {props.onMore && next ? (
        <div className="flex justify-center p-2.5">
          <Button size="compact" variant="outline" onClick={() => props.onMore?.(next)}>
            Load more
          </Button>
        </div>
      ) : null}
    </>
  );
}

/** Remounted per mailbox and search, so loaded pages never carry over. */
function InboxList(props: {
  readonly mailbox: string;
  readonly query: string;
  readonly threadId: string | null;
  readonly nowMs: number;
  readonly onOpen: (threadId: string) => void;
}) {
  const [tokens, setTokens] = useState<ReadonlyArray<string>>([]);
  return (
    <>
      {[undefined, ...tokens].map((pageToken, index) => (
        <InboxPage
          {...props}
          key={pageToken ?? "first"}
          pageToken={pageToken}
          onMore={index === tokens.length ? (next) => setTokens([...tokens, next]) : undefined}
        />
      ))}
    </>
  );
}

function ThreadPane(props: {
  readonly mailbox: string;
  readonly threadId: string;
  readonly nowMs: number;
  readonly onBack: () => void;
}) {
  const query = useMailThread(props.mailbox, props.threadId);
  const result = query.data;
  const thread = result?.ok ? result.thread : undefined;
  return (
    <div className="flex min-w-0 flex-1 flex-col overflow-y-auto">
      <div className="flex items-center border-b border-border px-3.5 py-2 md:hidden">
        <Button variant="ghost-muted" size="compact" onClick={props.onBack}>
          <ArrowLeftIcon aria-hidden /> Back to inbox
        </Button>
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
          <div className="border-b border-border px-5 py-4">
            <h2 className="text-base font-semibold">{thread.subject || "(no subject)"}</h2>
          </div>
          {thread.messages.map((m) => (
            <article key={m.id} className="border-b border-border px-5 py-4">
              <header className="mb-2 flex flex-wrap items-baseline gap-2">
                <span className="font-medium">{senderLabel(m.fromName, m.fromAddress)}</span>
                <span className="text-xs text-muted-foreground">{m.fromAddress}</span>
                <span className="ml-auto text-2xs tabular-nums text-muted-foreground">
                  {formatMailWhen(m.date, props.nowMs)}
                </span>
              </header>
              <MailBody html={m.bodyHtml} text={m.bodyText || m.snippet} />
              {m.attachmentNames.length > 0 ? (
                <ul className="mt-3 flex flex-wrap gap-2">
                  {Array.from(m.attachmentNames.entries(), ([at, name]) => (
                    <li
                      // Two files in one mail can share a name.
                      key={`${at}:${name}`}
                      className="flex items-center gap-1.5 rounded-lg border border-border px-2.5 py-1 text-xs text-muted-foreground"
                    >
                      <PaperclipIcon aria-hidden className="size-3.5" />
                      {name}
                    </li>
                  ))}
                </ul>
              ) : null}
            </article>
          ))}
          <DraftPanel
            key={thread.id}
            mailbox={props.mailbox}
            threadId={thread.id}
            {...replyDraftFor(props.mailbox, thread.subject, thread.messages)}
          />
        </>
      )}
    </div>
  );
}

/** The Mail tab: mailboxes, the inbox list and the thread, side by side (Doop pick A). */
export function MailView(): ReactElement {
  const boxes = useMailboxes();
  const connect = useMailConnect();
  const [picked, setPicked] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [query, setQuery] = useState("");
  const [threadId, setThreadId] = useState<string | null>(null);
  const [notice, setNotice] = useState("");
  const [signingIn, setSigningIn] = useState(false);
  // Phones have no room for the rail, so it opens over the inbox.
  const [railOpen, setRailOpen] = useState(false);
  // shortcut: one clock read per render, so "9:02 AM" and "Tue" stay stable. Upgrade for a live clock.
  // eslint-disable-next-line react-hooks/purity
  const nowMs = Date.now();

  const addresses = boxes.data?.mailboxes.map((b) => b.address) ?? [];
  const mailbox = picked !== null && addresses.includes(picked) ? picked : (addresses[0] ?? null);

  const signIn = async () => {
    setSigningIn(true);
    setNotice("Finish the Google sign-in in your browser.");
    const result = await connect();
    setSigningIn(false);
    setNotice(result.ok ? "" : result.message);
    if (result.ok) {
      // The browser has focus after Google. Bring the app back in front of it.
      void window.desktopBridge?.revealMainWindow?.().catch(() => undefined);
      boxes.refresh();
      if (result.mailbox) setPicked(result.mailbox);
    }
  };

  const onSearch = (event: FormEvent) => {
    event.preventDefault();
    setThreadId(null);
    setQuery(draft);
  };

  const connectButton = (
    <Button
      size="compact"
      variant="outline"
      className="max-md:h-11"
      disabled={signingIn}
      onClick={() => void signIn()}
    >
      <PlusIcon aria-hidden /> Add mailbox
    </Button>
  );

  const body = !boxes.data ? (
    boxes.error ? (
      <Notice text={OFFLINE} />
    ) : (
      <WindowLoading label="Loading mail" />
    )
  ) : addresses.length === 0 || mailbox === null ? (
    <div className="p-6">
      <WindowEmpty
        icon={MailIcon}
        title="No mailbox yet"
        line="Add a Gmail mailbox to read your mail here. Leonidas reads and sorts it, and never sends without you."
      />
      <div className="mt-4 flex justify-center">
        <Button disabled={signingIn} onClick={() => void signIn()}>
          Sign in with Google
        </Button>
      </div>
      {notice ? <Notice text={notice} /> : null}
    </div>
  ) : (
    <div className="flex min-h-0 flex-1">
      <nav
        aria-label="Mailboxes"
        className={cn(
          "shrink-0 flex-col gap-1 overflow-y-auto border-r border-sidebar-border bg-sidebar p-2.5 md:flex md:w-56",
          railOpen ? "flex w-full" : "hidden",
        )}
      >
        <Button
          variant="ghost-muted"
          className="h-11 justify-start md:hidden"
          onClick={() => setRailOpen(false)}
        >
          <ArrowLeftIcon aria-hidden /> Back to inbox
        </Button>
        {addresses.map((address) => (
          <button
            key={address}
            type="button"
            onClick={() => {
              setPicked(address);
              setThreadId(null);
              setRailOpen(false);
            }}
            aria-current={address === mailbox ? "true" : undefined}
            className={cn(
              "truncate rounded-lg px-2 py-1.5 text-left max-md:min-h-11 text-sm text-sidebar-foreground hover:bg-sidebar-row-hover focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
              address === mailbox && "bg-sidebar-row-selected font-medium",
            )}
          >
            {address}
          </button>
        ))}
        <div className="mt-2">{connectButton}</div>
        {notice ? <Notice text={notice} /> : null}
        <MailSettings
          mailbox={mailbox}
          agentAccess={boxes.data.agentAccess}
          onChanged={() => {
            setThreadId(null);
            boxes.refresh();
          }}
        />
      </nav>
      <section
        aria-label="Inbox"
        className={cn(
          "min-w-0 flex-col border-r border-border md:flex md:w-[440px] md:shrink-0",
          threadId ? "hidden" : "flex flex-1",
          railOpen && "max-md:hidden",
        )}
      >
        <form onSubmit={onSearch} className="flex items-center gap-2 border-b border-border p-2.5">
          <label className="flex h-8 flex-1 items-center gap-2 rounded-lg max-md:h-11 border border-input bg-card px-2.5 text-sm">
            <SearchIcon aria-hidden className="size-4 text-muted-foreground" />
            <input
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              aria-label="Search mail"
              placeholder="Search mail, for example from:sam newer_than:7d"
              className="min-w-0 flex-1 bg-transparent outline-hidden placeholder:text-placeholder"
            />
          </label>
          <Button
            type="button"
            variant="outline"
            aria-label="Mailboxes and settings"
            className="size-11 md:hidden"
            onClick={() => setRailOpen(true)}
          >
            <MenuIcon aria-hidden />
          </Button>
        </form>
        <div className="min-h-0 flex-1 overflow-y-auto">
          <InboxList
            key={`${mailbox}:${query}`}
            mailbox={mailbox}
            query={query}
            threadId={threadId}
            nowMs={nowMs}
            onOpen={setThreadId}
          />
        </div>
      </section>
      <div className={cn("min-w-0 flex-1 flex-col", threadId ? "flex" : "hidden md:flex")}>
        {threadId ? (
          <ThreadPane
            key={`${mailbox}:${threadId}`}
            mailbox={mailbox}
            threadId={threadId}
            nowMs={nowMs}
            onBack={() => setThreadId(null)}
          />
        ) : (
          <div className="p-6">
            <Notice text="Pick a message to read it." />
          </div>
        )}
      </div>
    </div>
  );

  return (
    <SidebarInset className="isolate h-full min-h-0 overflow-hidden overscroll-y-none">
      <WindowHeader title="Mail" />
      {body}
    </SidebarInset>
  );
}
