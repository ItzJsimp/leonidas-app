import { MailIcon, MenuIcon, SearchIcon } from "lucide-react";
import { type FormEvent, type ReactElement, useEffect, useState } from "react";

import { WindowEmpty, WindowLoading } from "~/components/twoState/RailWindow";
import { WindowHeader } from "~/components/twoState/WindowHeader";
import { Button } from "~/components/ui/button";
import { SidebarInset } from "~/components/ui/sidebar";
import { cn } from "~/lib/utils";

import { ListToolbar, MailRow } from "./MailList";
import { MailSidebar } from "./MailSidebar";
import { ThreadPane } from "./MailThread";
import { MAIL_FOLDERS, type MailFolderKey, pagerText } from "./mail.logic";
import { useMailboxes, useMailConnect, useMailPage } from "./useMail";

const OFFLINE = "Mail is not available now. Try again later.";
/** A check with nothing new costs one small request. */
const REFRESH_MS = 20_000;
const FIRST_PAGE: ReadonlyArray<string | undefined> = [undefined];

function Notice({ text }: { readonly text: string }) {
  return (
    <p role="status" className="px-4 py-3 text-sm text-muted-foreground">
      {text}
    </p>
  );
}

/** The Mail tab: a Gmail-style layout in Leonidas tokens (Doop frames "Mail · B" and "Mail · C"). */
export function MailView(): ReactElement {
  const boxes = useMailboxes();
  const connect = useMailConnect();
  const [picked, setPicked] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [query, setQuery] = useState("");
  const [folder, setFolder] = useState<MailFolderKey>("inbox");
  // The page tokens seen so far: the last one is the page on screen.
  const [tokens, setTokens] = useState(FIRST_PAGE);
  const [threadId, setThreadId] = useState<string | null>(null);
  const [notice, setNotice] = useState("");
  const [signingIn, setSigningIn] = useState(false);
  // Phones have no room for the left column, so it opens over the list.
  const [railOpen, setRailOpen] = useState(false);
  // shortcut: one clock read per render, so "9:02 AM" and "Tue" stay stable. Upgrade for a live clock.
  // eslint-disable-next-line react-hooks/purity
  const nowMs = Date.now();

  const addresses = boxes.data?.mailboxes.map((b) => b.address) ?? [];
  const mailbox = picked !== null && addresses.includes(picked) ? picked : (addresses[0] ?? null);
  const labelId = MAIL_FOLDERS.find((f) => f.key === folder)?.labelId ?? null;
  const pageIndex = tokens.length - 1;
  const page = useMailPage(mailbox, query, labelId, tokens[pageIndex]);
  const data = page.data;
  const rows = data?.ok ? data.messages : [];
  const { refresh } = page;

  useEffect(() => {
    if (pageIndex !== 0) return;
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") refresh();
    }, REFRESH_MS);
    return () => clearInterval(timer);
  }, [pageIndex, refresh]);

  const show = (next: { folder?: MailFolderKey; query?: string }) => {
    if (next.folder) setFolder(next.folder);
    setQuery(next.query ?? "");
    setDraft(next.query ?? "");
    setTokens(FIRST_PAGE);
    setThreadId(null);
    setRailOpen(false);
  };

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
    show({ query: draft });
  };

  const position = (() => {
    const index = rows.findIndex((m) => m.threadId === threadId);
    return index < 0 ? null : { index, count: rows.length };
  })();

  const emptyText = query.trim()
    ? "No mail matches that search."
    : `${MAIL_FOLDERS.find((f) => f.key === folder)?.name ?? "This folder"} is empty.`;

  const list = !data ? (
    page.error ? (
      <Notice text={OFFLINE} />
    ) : (
      <WindowLoading label="Loading mail" />
    )
  ) : !data.ok ? (
    <Notice text={data.message} />
  ) : rows.length === 0 ? (
    <Notice text={emptyText} />
  ) : (
    rows.map((mail) => (
      <MailRow
        key={mail.id}
        mail={mail}
        nowMs={nowMs}
        selected={mail.threadId === threadId}
        onOpen={() => setThreadId(mail.threadId)}
      />
    ))
  );
  const nextToken = data?.ok ? data.nextPageToken : null;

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
        line="Add a Gmail mailbox to read your mail here. Agents cannot send it."
      />
      <div className="mt-4 flex justify-center">
        <Button disabled={signingIn} onClick={() => void signIn()}>
          Sign in with Google
        </Button>
      </div>
      {notice ? <Notice text={notice} /> : null}
    </div>
  ) : (
    <div className="flex min-h-0 flex-1 flex-col">
      <form
        onSubmit={onSearch}
        className={cn("flex items-center gap-2 p-2.5", threadId && "max-md:hidden")}
      >
        <label className="flex h-9 flex-1 items-center gap-2 rounded-full border border-input bg-card px-3.5 text-sm max-md:h-11 md:max-w-2xl">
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
          aria-label="Folders and mailboxes"
          className="size-11 md:hidden"
          onClick={() => setRailOpen(true)}
        >
          <MenuIcon aria-hidden />
        </Button>
      </form>
      <div className="flex min-h-0 flex-1">
        <MailSidebar
          addresses={addresses}
          mailbox={mailbox}
          folder={query.trim() ? null : folder}
          agentAccess={boxes.data.agentAccess}
          signingIn={signingIn}
          notice={notice}
          className={railOpen ? "flex w-full" : "hidden"}
          onMailbox={(address) => {
            setPicked(address);
            show({});
          }}
          onFolder={(key) => show({ folder: key })}
          onAdd={() => void signIn()}
          onSettingsChanged={() => {
            setThreadId(null);
            boxes.refresh();
          }}
        />
        <section
          aria-label={threadId ? "Message" : "Mail list"}
          className={cn(
            "min-w-0 flex-1 flex-col overflow-hidden border-border md:mb-2.5 md:mr-2.5 md:flex md:rounded-xl md:border",
            railOpen ? "max-md:hidden" : "flex",
          )}
        >
          {threadId ? (
            <ThreadPane
              key={`${mailbox}:${threadId}`}
              mailbox={mailbox}
              threadId={threadId}
              position={position}
              onBack={() => setThreadId(null)}
              onStep={(by) => {
                const next = rows[(position?.index ?? 0) + by];
                if (next) setThreadId(next.threadId);
              }}
            />
          ) : (
            <>
              <ListToolbar
                range={pagerText(pageIndex, rows.length)}
                hasPrev={pageIndex > 0}
                hasNext={nextToken !== null}
                onRefresh={refresh}
                onPrev={() => setTokens(tokens.slice(0, -1))}
                onNext={() => nextToken && setTokens([...tokens, nextToken])}
              />
              <div className="min-h-0 flex-1 overflow-y-auto">{list}</div>
            </>
          )}
        </section>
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
