import { useAtomValue } from "@effect/atom-react";
import {
  parseScopedThreadKey,
  scopedThreadKey,
  scopeProjectRef,
  scopeThreadRef,
} from "@t3tools/client-runtime/environment";
import { useRouter } from "@tanstack/react-router";
import { CheckIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { create } from "zustand";

import { isCommandPaletteOpen } from "~/commandPaletteBus";
import { ProjectFavicon } from "~/components/ProjectFavicon";
import { resolveThreadLastVisitedAt } from "~/components/Sidebar.logic";
import { threadTimeLabel } from "~/components/sidebar/LeoSidebarThreadRow";
import { chatActivityAt } from "~/components/sidebar/projectList.logic";
import { CommandFooter } from "~/components/ui/command";
import { Kbd, KbdGroup } from "~/components/ui/kbd";
import { useStableCallback } from "~/hooks/useStableCallback";
import { useThreadRouteRef } from "~/hooks/useThreadRouteTarget";
import { resolveShortcutCommand } from "~/keybindings";
import { isTerminalFocused } from "~/lib/terminalFocus";
import { cn } from "~/lib/utils";
import { appAtomRegistry } from "~/rpc/atomRegistry";
import { useProject, useQuietThreadShell } from "~/state/entities";
import { primaryServerKeybindingsAtom } from "~/state/server";
import { environmentThreadShells } from "~/state/threads";
import { buildThreadRouteParams, isThreadRoutePathname } from "~/threadRoutes";
import { useUiStateStore } from "~/uiStateStore";

import {
  openSwitcher,
  RECENT_CHAT_LIMIT,
  recentChatOrder,
  recentChatState,
  switcherKeyEvent,
  updateSwitcher,
  type SwitcherEvent,
  type SwitcherOpen,
} from "./recentChats.logic";

const SHOW_DELAY_MS = 200;
// Settings and Usage are pages in a window, so they do not block the switch.
const BLOCKING_DIALOG =
  ':is([data-slot="dialog-popup"],[data-slot="alert-dialog-popup"],[data-slot="sheet-popup"])[data-open]:not([data-app-modal])';

const useSwitcher = create<{ readonly open: SwitcherOpen | null }>(() => ({ open: null }));

/** The chats this window showed, newest first. It lives in memory only. */
let visits: readonly string[] = [];
const recordVisit = (key: string) => {
  // Closed chats drop out later, so keep more than one list needs.
  visits = [key, ...visits.filter((visit) => visit !== key)].slice(0, RECENT_CHAT_LIMIT * 5);
};

/** Ctrl+Tab: a tap goes back to the last chat, a hold shows the list. */
export function RecentChatSwitcher() {
  const router = useRouter();
  const routeRef = useThreadRouteRef();
  const routeKey = routeRef === null ? null : scopedThreadKey(routeRef);
  const keybindings = useAtomValue(primaryServerKeybindingsAtom);
  const open = useSwitcher((state) => state.open);

  useEffect(() => {
    if (routeKey !== null) recordVisit(routeKey);
  }, [routeKey]);

  const goTo = (key: string) => {
    const ref = parseScopedThreadKey(key);
    if (ref === null) return;
    // A second quick tap comes before the new route is on screen.
    recordVisit(key);
    void router.navigate({ to: "/$environmentId/$threadId", params: buildThreadRouteParams(ref) });
  };
  const dispatch = useStableCallback((event: SwitcherEvent) => {
    const current = useSwitcher.getState().open;
    if (current === null) return;
    const result = updateSwitcher(current, event);
    useSwitcher.setState({ open: result.open });
    if (result.goTo !== null) goTo(result.goTo);
  });

  useEffect(() => {
    let showTimer: ReturnType<typeof setTimeout> | undefined;
    const onKeyDown = (event: KeyboardEvent) => {
      const current = useSwitcher.getState().open;
      if (current === null && event.defaultPrevented) return;
      if (event.target instanceof Element && event.target.closest("[data-keybinding-capture]")) {
        return;
      }
      const command = resolveShortcutCommand(event, keybindings, {
        context: { terminalFocus: isTerminalFocused() },
      });
      if (current !== null) {
        event.preventDefault();
        event.stopImmediatePropagation();
        const switcherEvent = switcherKeyEvent(event, command);
        if (switcherEvent !== null) dispatch(switcherEvent);
        return;
      }
      if (command !== "thread.recent.next" && command !== "thread.recent.previous") return;
      if (isCommandPaletteOpen() || document.querySelector(BLOCKING_DIALOG) !== null) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      const order = recentChatOrder(
        visits,
        appAtomRegistry.get(environmentThreadShells.navigationThreadShellsAtom).map((thread) => ({
          key: scopedThreadKey(scopeThreadRef(thread.environmentId, thread.id)),
          activityAt: chatActivityAt(thread),
        })),
      );
      const first = order[0] === undefined ? null : parseScopedThreadKey(order[0]);
      const next = openSwitcher(order, {
        backwards: command === "thread.recent.previous",
        covered: first === null || !isThreadRoutePathname(router.latestLocation.pathname, first),
      });
      if (next === null) return;
      useSwitcher.setState({ open: next });
      // Only Ctrl holds the list open. Another key combination switches at once.
      if (!event.ctrlKey) return dispatch({ type: "commit" });
      clearTimeout(showTimer);
      showTimer = setTimeout(() => dispatch({ type: "show" }), SHOW_DELAY_MS);
    };
    const onKeyUp = (event: KeyboardEvent) => {
      if (event.key === "Control") dispatch({ type: "commit" });
    };
    const cancel = () => dispatch({ type: "cancel" });
    window.addEventListener("keydown", onKeyDown, true);
    window.addEventListener("keyup", onKeyUp, true);
    window.addEventListener("blur", cancel);
    return () => {
      clearTimeout(showTimer);
      window.removeEventListener("keydown", onKeyDown, true);
      window.removeEventListener("keyup", onKeyUp, true);
      window.removeEventListener("blur", cancel);
    };
  }, [dispatch, keybindings, router]);

  // The focus does not move, so the chosen chat is read out here. The region is always present:
  // screen readers often skip one that arrives with its text.
  const [liveRegion, setLiveRegion] = useState<HTMLElement | null>(null);
  return (
    <>
      <div ref={setLiveRegion} role="status" className="sr-only" />
      {open?.shown ? (
        <RecentChatList open={open} liveRegion={liveRegion} dispatch={dispatch} />
      ) : null}
    </>
  );
}

function RecentChatList({
  open,
  liveRegion,
  dispatch,
}: {
  readonly open: SwitcherOpen;
  readonly liveRegion: HTMLElement | null;
  readonly dispatch: (event: SwitcherEvent) => void;
}) {
  return (
    <div
      className="fixed inset-0 z-50 flex flex-col items-center px-4 py-4 [-webkit-app-region:no-drag] sm:py-24"
      // The focus stays where it was, so the press must not move it.
      onPointerDown={(event) => {
        event.preventDefault();
        if (event.target === event.currentTarget) dispatch({ type: "cancel" });
      }}
    >
      <div className="dialog-glass flex max-h-105 min-h-0 w-full max-w-xl flex-col overflow-hidden rounded-2xl border text-foreground">
        <div
          role="listbox"
          aria-label="Recent chats"
          className="min-h-0 overflow-y-auto overscroll-contain p-2"
        >
          {open.order.map((key, index) => (
            <RecentChatRow
              key={key}
              chatKey={key}
              selected={index === open.highlight}
              liveRegion={liveRegion}
              onChoose={() => dispatch({ type: "choose", index })}
            />
          ))}
        </div>
        <CommandFooter>
          <div className="flex items-center gap-3">
            <KbdGroup>
              <Kbd>Ctrl</Kbd>
              <span>Release to open</span>
            </KbdGroup>
            <KbdGroup>
              <Kbd>Esc</Kbd>
              <span>Cancel</span>
            </KbdGroup>
          </div>
        </CommandFooter>
      </div>
    </div>
  );
}

const scrollIntoView = (node: HTMLElement | null) => node?.scrollIntoView({ block: "nearest" });

function RecentChatRow({
  chatKey,
  selected,
  liveRegion,
  onChoose,
}: {
  readonly chatKey: string;
  readonly selected: boolean;
  readonly liveRegion: HTMLElement | null;
  readonly onChoose: () => void;
}) {
  const thread = useQuietThreadShell(parseScopedThreadKey(chatKey));
  const project = useProject(
    thread?.projectId ? scopeProjectRef(thread.environmentId, thread.projectId) : null,
  );
  const localLastVisitedAt = useUiStateStore((state) => state.threadLastVisitedAtById[chatKey]);
  if (thread === null) return null;
  const state = recentChatState(
    thread,
    resolveThreadLastVisitedAt(thread.lastVisitedAt, localLastVisitedAt),
  );
  const label = [thread.title, project?.title, state?.label].filter(Boolean).join(", ");
  return (
    <div
      ref={selected ? scrollIntoView : undefined}
      role="option"
      aria-selected={selected}
      aria-label={label}
      className={cn(
        "flex cursor-default items-center gap-2.5 rounded-lg px-2 py-1.5 text-sm select-none",
        selected && "bg-foreground/10",
      )}
      onClick={onChoose}
      // On macOS a click with Ctrl down is a context menu.
      onContextMenu={(event) => {
        event.preventDefault();
        onChoose();
      }}
    >
      {selected && liveRegion ? createPortal(label, liveRegion) : null}
      {project ? <ProjectFavicon project={project} className="size-4 shrink-0" /> : null}
      <span className="min-w-0 flex-1 truncate font-medium">{thread.title}</span>
      {project ? (
        <span className="max-w-40 shrink-0 truncate text-xs text-muted-foreground">
          {project.title}
        </span>
      ) : null}
      {state?.seen ? (
        <CheckIcon role="img" aria-label="Done" className={cn("size-3.5 shrink-0", state.tone)} />
      ) : state ? (
        <span className={cn("shrink-0 text-xs", state.tone)}>{state.label}</span>
      ) : null}
      <span className="w-8 shrink-0 text-right text-xs text-muted-foreground tabular-nums">
        {threadTimeLabel(thread)}
      </span>
    </div>
  );
}
