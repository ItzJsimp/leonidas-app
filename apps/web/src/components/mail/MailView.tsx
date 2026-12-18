import { MailIcon, MenuIcon, PencilIcon, SearchIcon } from "lucide-react";
import type { MailUserChangeAction } from "@t3tools/contracts";
import { type FormEvent, type ReactElement, useEffect, useRef, useState } from "react";

import { WindowEmpty, WindowLoading } from "~/components/twoState/RailWindow";
import { WindowHeader } from "~/components/twoState/WindowHeader";
import { Button } from "~/components/ui/button";
import { SidebarInset } from "~/components/ui/sidebar";
import { useStableCallback } from "~/hooks/useStableCallback";
import { cn } from "~/lib/utils";

import { ComposeWindow } from "./ComposeWindow";
import { ListToolbar, MailRow } from "./MailList";
import { MailSearchOptions } from "./MailSearchOptions";
import { MailSidebar } from "./MailSidebar";
import { ThreadPane } from "./MailThread";
import {
  BLANK_COMPOSE,
  changeTargets,
  type ComposeFields,
  groupByThread,
  MAIL_FOLDERS,
  type MailGroup,
  pagerText,
  queueSend,
  UNDO_MS,
} from "./mail.logic";
import {
  useMailboxes,
  useMailChange,
  useMailConnect,
  useMailLabels,
  useMailPage,
  useMailAccountSettings,
  useMailContacts,
  useMailSend,
  useMailTools,
} from "./useMail";
import { Starts } from "~/teach/Starts";
import { useMailKeys } from "./useMailKeys";
import { onMailOpenRequest, takeMailOpenRequest } from "./mailOpenRequest";
import { htmlToText } from "./mailHtml";

const OFFLINE = "Mail is not available now. Try again later.";
/** A check with nothing new costs one small request. */
const REFRESH_MS = 20_000;
const REOPEN_STALE_MS = 3_000;
const FIRST_PAGE: ReadonlyArray<string | undefined> = [undefined];
const NO_SELECTION: ReadonlySet<string> = new Set();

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
  const [folder, setFolder] = useState("INBOX");
  const [selected, setSelected] = useState(NO_SELECTION);
  // The page tokens seen so far: the last one is the page on screen.
  const [tokens, setTokens] = useState(FIRST_PAGE);
  // Conversations on each earlier page, so the range counts conversations like Gmail.
  const [earlierRows, setEarlierRows] = useState<ReadonlyArray<number>>([]);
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
  const labelId = folder === "INBOX" ? null : folder;
  const pageIndex = tokens.length - 1;
  const page = useMailPage(mailbox, query, labelId, tokens[pageIndex]);
  const data = page.data;
  const rowsData = data?.ok ? data.messages : undefined;
  const groups = groupByThread(rowsData ?? []);
  const { refresh } = page;
  const labels = useMailLabels(mailbox);
  const labelList = labels.data?.ok ? labels.data.labels : [];
  const labelNames = new Map(
    labelList.flatMap((l) => (l.kind === "user" ? [[l.id, l.name] as const] : [])),
  );
  const changeMail = useMailChange();
  const tools = useMailTools();
  const contacts = useMailContacts(mailbox);
  const account = useMailAccountSettings(mailbox).data;
  // Gmail adds the signature only in its own apps, so compose writes it in.
  const signature =
    account?.ok && account.settings ? htmlToText(account.settings.signatureHtml) : "";
  // The row j and k point at. -1 is none.
  const [cursor, setCursor] = useState(-1);
  const searchBox = useRef<HTMLInputElement>(null);
  const sendMail = useMailSend();
  // The compose window, and a message held for the Undo window or on its way.
  const [compose, setCompose] = useState<ComposeFields | null>(null);
  const [composeNotice, setComposeNotice] = useState("");
  const [outgoing, setOutgoing] = useState<{
    readonly fields: ComposeFields;
    readonly cancel: () => void;
    readonly sending: boolean;
  } | null>(null);
  const refreshLabels = labels.refresh;

  // Mail moved from another folder may belong in this one, so a folder opened again with old
  // data is read again.
  const refreshIfOld = useStableCallback(() => {
    if (page.updatedAt > 0 && Date.now() - page.updatedAt > REOPEN_STALE_MS) refresh();
  });
  const shownFolder = useRef(folder);
  useEffect(() => {
    if (shownFolder.current === folder) return;
    shownFolder.current = folder;
    refreshIfOld();
  }, [folder, refreshIfOld]);

  // A notification click opens its conversation, now or when this tab mounts.
  useEffect(() => {
    const take = () => {
      const request = takeMailOpenRequest();
      if (!request) return;
      setPicked(request.mailbox);
      setFolder("INBOX");
      setQuery("");
      setDraft("");
      setTokens(FIRST_PAGE);
      setRailOpen(false);
      setThreadId(request.threadId);
    };
    take();
    return onMailOpenRequest(take);
  }, []);

  useEffect(() => {
    if (pageIndex !== 0) return;
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") refresh();
    }, REFRESH_MS);
    return () => clearInterval(timer);
  }, [pageIndex, refresh]);

  const show = (next: { folder?: string; query?: string }) => {
    setSelected(NO_SELECTION);
    if (next.folder) setFolder(next.folder);
    setQuery(next.query ?? "");
    setDraft(next.query ?? "");
    setTokens(FIRST_PAGE);
    setEarlierRows([]);
    setThreadId(null);
    setCursor(-1);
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
    const index = groups.findIndex((g) => g.threadId === threadId);
    return index < 0 ? null : { index, count: groups.length };
  })();

  const folderName =
    MAIL_FOLDERS.find((f) => f.id === folder)?.name ??
    labelList.find((l) => l.id === folder)?.name ??
    "This folder";
  const emptyText = query.trim() ? "No mail matches that search." : `${folderName} is empty.`;
  const total = query.trim() ? null : (labelList.find((l) => l.id === folder)?.total ?? null);

  /** Runs one action on the chosen conversations, then reads the list and the counts again. */
  const apply = async (chosen: ReadonlyArray<MailGroup>, action: MailUserChangeAction) => {
    if (mailbox === null) return;
    const ids = [...new Set(chosen.flatMap((g) => changeTargets(g, action)))];
    if (ids.length === 0) return;
    const result = await changeMail(mailbox, ids, action);
    setNotice(result.ok ? "" : result.message);
    setSelected(NO_SELECTION);
    refresh();
    refreshLabels();
  };

  /** An action inside the open mail, such as star or label. The mail stays open. */
  const changeOpen = async (
    ids: ReadonlyArray<string>,
    action: MailUserChangeAction,
    label?: string,
  ) => {
    if (mailbox === null) return false;
    const result = await changeMail(mailbox, ids, action, label);
    setNotice(result.ok ? "" : result.message);
    refresh();
    refreshLabels();
    return result.ok;
  };

  const startCompose = (fields: ComposeFields) => {
    // One message at a time: a second send would drop the first one's Undo handle.
    if (outgoing) {
      setNotice("Wait for the last message to finish sending.");
      return;
    }
    setComposeNotice("");
    setCompose(
      signature && !fields.body.includes(signature)
        ? { ...fields, body: `\n\n-- \n${signature}${fields.body}` }
        : fields,
    );
  };

  /** Holds the message for the Undo window. Nothing leaves before it ends. */
  const sendComposed = (fields: ComposeFields) => {
    if (mailbox === null) return;
    const from = mailbox;
    setCompose(null);
    const cancel = queueSend(() => {
      setOutgoing((o) => (o ? { ...o, sending: true } : o));
      void sendMail(from, fields).then((result) => {
        setOutgoing(null);
        if (result.ok) {
          setNotice("Message sent.");
          refresh();
          refreshLabels();
        } else {
          setComposeNotice(result.message);
          setCompose(fields);
        }
      });
    }, UNDO_MS);
    setOutgoing({ fields, cancel, sending: false });
  };

  const undoSend = () => {
    if (!outgoing || outgoing.sending) return;
    outgoing.cancel();
    setComposeNotice("");
    setCompose(outgoing.fields);
    setOutgoing(null);
  };

  const openGroup = (group: MailGroup) => {
    setThreadId(group.threadId);
    if (group.unreadIds.length > 0) void apply([group], "read");
  };

  useMailKeys((key) => {
    if (key === "c" && mailbox !== null) startCompose(BLANK_COMPOSE);
    else if (key === "/") searchBox.current?.focus();
    else if (threadId !== null || groups.length === 0) return false;
    else if (key === "j" || key === "k") {
      const next = Math.min(Math.max(cursor + (key === "j" ? 1 : -1), 0), groups.length - 1);
      setCursor(next);
      requestAnimationFrame(() =>
        document.querySelector("[data-mail-cursor]")?.scrollIntoView({ block: "nearest" }),
      );
    } else {
      const at = groups[cursor];
      if (!at) return false;
      const act: Record<string, () => void> = {
        o: () => openGroup(at),
        Enter: () => openGroup(at),
        x: () =>
          setSelected((prev) => {
            const next = new Set(prev);
            if (next.has(at.threadId)) next.delete(at.threadId);
            else next.add(at.threadId);
            return next;
          }),
        e: () => void apply([at], folder === "SPAM" || folder === "TRASH" ? "inbox" : "archive"),
        "#": () => void apply([at], "trash"),
        "!": () => void apply([at], "spam"),
        s: () => void apply([at], at.starredIds.length > 0 ? "unstar" : "star"),
        U: () => void apply([at], "unread"),
        I: () => void apply([at], "read"),
      };
      if (!act[key]) return false;
      act[key]();
    }
    return true;
  });

  const list = !data ? (
    page.error ? (
      <Notice text={OFFLINE} />
    ) : (
      <WindowLoading label="Loading mail" />
    )
  ) : !data.ok ? (
    <Notice text={data.message} />
  ) : groups.length === 0 ? (
    <Notice text={emptyText} />
  ) : (
    groups.map((group, at) => (
      <MailRow
        key={group.threadId}
        group={group}
        cursor={at === cursor}
        folder={folder}
        nowMs={nowMs}
        labelNames={labelNames}
        selected={group.threadId === threadId}
        checked={selected.has(group.threadId)}
        onOpen={() => openGroup(group)}
        onCheck={(on) =>
          setSelected((prev) => {
            const next = new Set(prev);
            if (on) next.add(group.threadId);
            else next.delete(group.threadId);
            return next;
          })
        }
        onAction={(action) => void apply([group], action)}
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
      <Starts
        page="mail"
        actions={{ "connect-mail": () => void signIn() }}
        connected={{ mail: false }}
        className="mt-4 pb-16"
      />
    </div>
  ) : (
    <div className="flex min-h-0 flex-1 flex-col">
      <form
        onSubmit={onSearch}
        className={cn("flex items-center gap-2 p-2.5", threadId && "max-md:hidden")}
      >
        <div className="flex h-9 flex-1 items-center gap-2 rounded-full border border-input bg-card pl-3.5 pr-1 text-sm max-md:h-11 md:max-w-2xl">
          <SearchIcon aria-hidden className="size-4 text-muted-foreground" />
          <input
            ref={searchBox}
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            aria-label="Search mail"
            placeholder="Search mail"
            className="min-w-0 flex-1 bg-transparent outline-hidden placeholder:text-placeholder"
          />
          <MailSearchOptions onSearch={(text) => show({ query: text })} />
        </div>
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
          labels={labelList}
          agentAccess={boxes.data.agentAccess}
          signingIn={signingIn}
          notice={notice}
          className={railOpen ? "flex w-full" : "hidden"}
          onMailbox={(address) => {
            setPicked(address);
            show({});
          }}
          onFolder={(id) => show({ folder: id })}
          onAdd={() => void signIn()}
          onCompose={() => {
            setRailOpen(false);
            startCompose(BLANK_COMPOSE);
          }}
          onCreateLabel={async (name) => {
            const result = await tools.createLabel(mailbox, name);
            if (result.ok) refreshLabels();
            return result.ok ? "" : result.message;
          }}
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
              folder={folder}
              threadId={threadId}
              position={position}
              onBack={() => setThreadId(null)}
              onStep={(by) => {
                const next = groups[(position?.index ?? 0) + by];
                if (next) openGroup(next);
              }}
              onCompose={startCompose}
              labels={labelList}
              onChange={changeOpen}
              onNotice={setNotice}
              onSend={sendComposed}
              onAction={(action) => {
                const open = groups.find((g) => g.threadId === threadId);
                setThreadId(null);
                if (open) void apply([open], action);
              }}
            />
          ) : (
            <>
              <ListToolbar
                folder={folder}
                range={pagerText(
                  earlierRows.reduce((sum, rows) => sum + rows, 0),
                  groups.length,
                  total,
                )}
                selectedCount={selected.size}
                rowCount={groups.length}
                onSelectAll={(all) =>
                  setSelected(all ? new Set(groups.map((g) => g.threadId)) : NO_SELECTION)
                }
                onBulk={(action) =>
                  void apply(
                    groups.filter((g) => selected.has(g.threadId)),
                    action,
                  )
                }
                hasPrev={pageIndex > 0}
                hasNext={nextToken !== null}
                onRefresh={refresh}
                onPrev={() => {
                  setTokens(tokens.slice(0, -1));
                  setEarlierRows(earlierRows.slice(0, -1));
                }}
                onNext={() => {
                  if (!nextToken) return;
                  setTokens([...tokens, nextToken]);
                  setEarlierRows([...earlierRows, groups.length]);
                }}
              />
              <div className="min-h-0 flex-1 overflow-y-auto">{list}</div>
            </>
          )}
        </section>
      </div>
    </div>
  );

  return (
    <SidebarInset className="relative isolate h-full min-h-0 overflow-hidden overscroll-y-none">
      <WindowHeader title="Mail" />
      {body}
      {mailbox !== null && !compose && !threadId ? (
        <Button
          aria-label="Compose"
          size="icon-xl"
          className="absolute bottom-4 right-4 z-20 md:hidden"
          onClick={() => startCompose(BLANK_COMPOSE)}
        >
          <PencilIcon aria-hidden />
        </Button>
      ) : null}
      {compose ? (
        <ComposeWindow
          // A new window each time, so fields never carry over between messages.
          key={`${compose.threadId ?? "new"}:${compose.subject}:${compose.to}`}
          initial={compose}
          notice={composeNotice}
          onSend={sendComposed}
          contacts={contacts}
          onClose={() => setCompose(null)}
        />
      ) : null}
      {outgoing ? (
        <div
          role="status"
          className="absolute bottom-4 left-4 z-40 flex items-center gap-3 rounded-lg border border-border bg-card px-4 py-2 text-sm shadow-lg max-md:right-4"
        >
          {outgoing.sending ? "Sending..." : "Sending in 5 seconds"}
          {outgoing.sending ? null : (
            <Button variant="ghost-muted" size="compact" className="max-md:h-11" onClick={undoSend}>
              Undo
            </Button>
          )}
        </div>
      ) : null}
    </SidebarInset>
  );
}
