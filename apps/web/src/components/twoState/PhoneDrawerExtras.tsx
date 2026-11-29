import { Link, useNavigate } from "@tanstack/react-router";
import { SearchIcon, SquarePenIcon } from "lucide-react";

import { openCommandPalette } from "~/commandPaletteBus";
import { useHandleNewThread } from "~/hooks/useHandleNewThread";
import { startNewThreadFromContext } from "~/lib/chatThreadActions";
import { useThreadShells } from "~/state/entities";
import { cn } from "~/lib/utils";

import { phoneRecentChats } from "./phoneRecentChats";

/**
 * The drawer's first row: search opens the command palette (chats and pages), and the pen starts a
 * new chat. Both close the drawer. The phone has no chat list button, so New chat lives here.
 */
export function PhoneDrawerSearch({ onOpen }: { readonly onOpen: () => void }) {
  const navigate = useNavigate();
  const { activeDraftThread, activeThread, defaultProjectRef, handleNewThread } =
    useHandleNewThread();
  const startChat = async () => {
    onOpen();
    const started = await startNewThreadFromContext({
      activeDraftThread,
      activeThread: activeThread ?? undefined,
      defaultProjectRef,
      handleNewThread,
    });
    // Without a project the chat start page explains how to begin.
    if (!started) void navigate({ to: "/" });
  };
  return (
    <div className="mb-1 flex shrink-0 items-center gap-1.5">
      <button
        type="button"
        onClick={() => {
          onOpen();
          openCommandPalette();
        }}
        className="flex h-11 min-w-0 flex-1 items-center gap-2.5 rounded-xl bg-surface-raised px-3 text-left text-sm text-muted-foreground outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
      >
        <SearchIcon aria-hidden className="size-4.5 shrink-0" />
        <span className="truncate">Search</span>
      </button>
      <button
        type="button"
        aria-label="New chat"
        onClick={() => void startChat()}
        className="inline-flex size-11 shrink-0 items-center justify-center rounded-xl text-foreground outline-hidden hover:bg-accent focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
      >
        <SquarePenIcon aria-hidden className="size-5" />
      </button>
    </div>
  );
}

/** The newest chats under the tabs, so a phone needs one menu, not two. */
export function PhoneRecentChats() {
  const rows = phoneRecentChats(useThreadShells());
  if (rows.length === 0) return null;
  return (
    <section aria-label="Recent chats" className="mt-2">
      <p
        aria-hidden
        className="px-2.5 pt-3 pb-1 text-3xs font-semibold tracking-wider text-muted-foreground uppercase"
      >
        Recent chats
      </p>
      <ul className="flex flex-col">
        {rows.map((row) => (
          <li key={row.key}>
            <Link
              to="/$environmentId/$threadId"
              params={{ environmentId: row.environmentId, threadId: row.threadId }}
              className="flex min-h-12 items-center gap-3 rounded-lg px-2.5 py-1.5 outline-hidden hover:bg-accent focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
            >
              <span
                aria-hidden
                className={cn("size-2 shrink-0 rounded-full", row.dotClass ?? "bg-transparent")}
              />
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="truncate text-sm font-medium text-foreground">{row.title}</span>
                {row.status ? (
                  <span className="truncate text-xs text-muted-foreground">{row.status}</span>
                ) : null}
              </span>
              <time className="shrink-0 text-xs text-muted-foreground tabular-nums">
                {row.time}
              </time>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
