import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/shell";
import type { KeybindingCommand } from "@t3tools/contracts";

import {
  hasUnseenCompletion,
  resolveSidebarThreadStatus,
  type SidebarThreadStatus,
} from "~/components/Sidebar.logic";

export const RECENT_CHAT_LIMIT = 10;

const NEEDS_YOU = { label: "Needs you", tone: "text-warning-foreground" };
const CHAT_STATES: Record<
  Exclude<SidebarThreadStatus, "ready">,
  { readonly label: string; readonly tone: string }
> = {
  approval: NEEDS_YOU,
  input: NEEDS_YOU,
  failed: { label: "Failed", tone: "text-error-foreground" },
  limited: { label: "Limited", tone: "text-warning-foreground" },
  working: { label: "Working", tone: "text-state-text" },
  waiting: { label: "Waiting", tone: "text-muted-foreground" },
};

/** The state word of a chat in the list. `seen` marks a finished chat that the user opened. */
export function recentChatState(
  thread: EnvironmentThreadShell,
  lastVisitedAt: string | undefined,
): { readonly label: string; readonly tone: string; readonly seen?: boolean } | null {
  const status = resolveSidebarThreadStatus(thread);
  if (status !== "ready") return CHAT_STATES[status];
  if (thread.latestRun?.status !== "completed" || !thread.latestRun.completedAt) return null;
  const seen = !hasUnseenCompletion({ ...thread, lastVisitedAt });
  return { label: "Done", tone: seen ? "text-muted-foreground" : "text-foreground", seen };
}

export interface SwitcherOpen {
  readonly order: readonly string[];
  readonly highlight: number;
  /** The list waits a moment, so a quick tap switches with no flash. */
  readonly shown: boolean;
  /** Another page is in front, so the newest chat is a place to go to as well. */
  readonly covered: boolean;
}

export type SwitcherEvent =
  | { readonly type: "tab"; readonly backwards: boolean }
  | { readonly type: "show" }
  | { readonly type: "commit" }
  | { readonly type: "choose"; readonly index: number }
  | { readonly type: "cancel" };

export interface SwitcherResult {
  readonly open: SwitcherOpen | null;
  readonly goTo: string | null;
}

const CLOSED: SwitcherResult = { open: null, goTo: null };

/** Visited chats come first. Chats with new activity fill the list up to the limit. */
export function recentChatOrder(
  visits: readonly string[],
  chats: ReadonlyArray<{ readonly key: string; readonly activityAt: number }>,
): string[] {
  const openable = new Set(chats.map((chat) => chat.key));
  const visited = visits.filter((key) => openable.has(key));
  const seen = new Set(visited);
  const fill = chats
    .filter((chat) => !seen.has(chat.key))
    .toSorted((a, b) => b.activityAt - a.activityAt)
    .map((chat) => chat.key);
  return [...visited, ...fill].slice(0, RECENT_CHAT_LIMIT);
}

export function openSwitcher(
  order: readonly string[],
  options: { readonly backwards: boolean; readonly covered: boolean },
): SwitcherOpen | null {
  const { backwards, covered } = options;
  if (order.length < (covered ? 1 : 2)) return null;
  const highlight = backwards ? order.length - 1 : covered ? 0 : 1;
  return { order, highlight, shown: false, covered };
}

export function updateSwitcher(open: SwitcherOpen, event: SwitcherEvent): SwitcherResult {
  const count = open.order.length;
  switch (event.type) {
    case "tab": {
      const highlight = (open.highlight + (event.backwards ? -1 : 1) + count) % count;
      return { open: { ...open, highlight, shown: true }, goTo: null };
    }
    case "show":
      return { open: { ...open, shown: true }, goTo: null };
    case "commit":
      return choose(open, open.highlight);
    case "choose":
      return choose(open, event.index);
    case "cancel":
      return CLOSED;
  }
}

function choose(open: SwitcherOpen, index: number): SwitcherResult {
  // The first row is the chat on screen, unless another page covers it.
  if (index === 0 && !open.covered) return CLOSED;
  return { open: null, goTo: open.order[index] ?? null };
}

/** A key press while the list is open. The list lasts while Ctrl is down. */
export function switcherKeyEvent(
  press: { readonly key: string; readonly ctrlKey: boolean; readonly shiftKey: boolean },
  command: KeybindingCommand | null,
): SwitcherEvent | null {
  if (press.key === "Escape") return { type: "cancel" };
  // Another window can take the release of Ctrl.
  if (!press.ctrlKey) return { type: "commit" };
  if (command === "thread.recent.next") return { type: "tab", backwards: false };
  if (command === "thread.recent.previous") return { type: "tab", backwards: true };
  if (press.key === "Tab") return { type: "tab", backwards: press.shiftKey };
  if (press.key === "Enter") return { type: "commit" };
  return null;
}
