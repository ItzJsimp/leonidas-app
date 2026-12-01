import { Link, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { SearchIcon, SquarePenIcon } from "lucide-react";

import { openCommandPalette } from "~/commandPaletteBus";
import { useHandleNewThread } from "~/hooks/useHandleNewThread";
import { startNewThreadFromContext } from "~/lib/chatThreadActions";
import { useProjects, useThreadShells } from "~/state/entities";
import { cn } from "~/lib/utils";

import {
  PHONE_RECENT_CHAT_LIMIT,
  PHONE_ALL_CHAT_LIMIT,
  phoneRecentChats,
} from "./phoneRecentChats";

/** Starts a chat in the current project. Without a project, the start page explains how to begin. */
export function usePhoneNewChat() {
  const navigate = useNavigate();
  const { activeDraftThread, activeThread, defaultProjectRef, handleNewThread } =
    useHandleNewThread();
  return async () => {
    const started = await startNewThreadFromContext({
      activeDraftThread,
      activeThread: activeThread ?? undefined,
      defaultProjectRef,
      handleNewThread,
    });
    if (!started) void navigate({ to: "/" });
  };
}

/** The phone header's right-hand New chat button (the bell's place; the menu badge shows alerts). */
export function PhoneNewChatButton() {
  const startChat = usePhoneNewChat();
  return (
    <button
      type="button"
      aria-label="New chat"
      onClick={() => void startChat()}
      className="inline-flex size-11 shrink-0 items-center justify-center rounded-lg text-foreground outline-hidden hover:bg-accent focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring [-webkit-app-region:no-drag]"
    >
      <SquarePenIcon aria-hidden className="size-4.5" />
    </button>
  );
}

/**
 * The drawer's first row: search opens the command palette (chats and pages), and the pen starts a
 * new chat. Both close the drawer. The phone has no chat list button, so New chat lives here.
 */
export function PhoneDrawerSearch({ onOpen }: { readonly onOpen: () => void }) {
  const startChat = usePhoneNewChat();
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
        onClick={() => {
          onOpen();
          void startChat();
        }}
        className="inline-flex size-11 shrink-0 items-center justify-center rounded-xl text-foreground outline-hidden hover:bg-accent focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
      >
        <SquarePenIcon aria-hidden className="size-5" />
      </button>
    </div>
  );
}

/** The newest chats under the tabs, so a phone needs one menu, not two. */
export function PhoneRecentChats() {
  const projects = useProjects();
  const projectTitles = new Map(
    projects.map((project) => [`${project.environmentId}:${project.id}`, project.title]),
  );
  const threads = useThreadShells();
  const [showAll, setShowAll] = useState(false);
  const rows = phoneRecentChats(
    threads,
    Date.now(),
    showAll ? PHONE_ALL_CHAT_LIMIT : PHONE_RECENT_CHAT_LIMIT,
    projectTitles,
  );
  if (rows.length === 0) return null;
  const hasMore =
    showAll || threads.filter((thread) => thread.archivedAt === null).length > rows.length;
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
              className="flex min-h-14 items-start gap-3 rounded-lg px-2.5 py-2 outline-hidden hover:bg-accent focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
            >
              <span
                aria-hidden
                className={cn(
                  "mt-1.5 size-2 shrink-0 rounded-full",
                  row.dotClass ?? "bg-muted-foreground/30",
                )}
              />
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="line-clamp-2 text-sm leading-snug font-medium text-foreground">
                  {row.title}
                </span>
                <span className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-1 text-xs text-muted-foreground">
                  <span className="max-w-full truncate">
                    {[row.project, row.model].filter(Boolean).join(" · ")}
                  </span>
                  {row.status ? (
                    <span
                      className={cn(
                        "inline-flex h-5 shrink-0 items-center gap-1 rounded-full bg-foreground/[0.07] px-2 text-3xs font-semibold",
                        row.statusClass,
                      )}
                    >
                      <span
                        aria-hidden
                        className={cn("size-1.5 rounded-full", row.dotClass ?? "bg-current")}
                      />
                      {row.status}
                    </span>
                  ) : null}
                </span>
              </span>
              <time className="shrink-0 pt-0.5 text-xs text-muted-foreground tabular-nums">
                {row.time}
              </time>
            </Link>
          </li>
        ))}
      </ul>
      {hasMore ? (
        <button
          type="button"
          onClick={() => setShowAll((all) => !all)}
          className="mt-1 flex min-h-11 w-full items-center rounded-lg px-2.5 text-sm font-medium text-muted-foreground outline-hidden hover:bg-accent focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
        >
          {showAll ? "Show fewer chats" : "Show all chats"}
        </button>
      ) : null}
    </section>
  );
}
