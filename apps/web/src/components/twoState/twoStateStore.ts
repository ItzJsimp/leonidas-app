import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

import { resolveStorage } from "~/lib/storage";
import type { ThreadRouteTarget } from "~/threadRoutes";

import { clampRailWidth, COLUMN_DEFAULT_WIDTH, RAIL_DEFAULT_WIDTH } from "./shellLayout";
import type { ThreadPlace } from "./swapKeys";

export const SHELL_LAYOUT_STORAGE_KEY = "leonidas:shell-layout:v1";

/** A rail page the left pane shows: its path and its open tab. */
export interface LeftPage {
  readonly path: string;
  readonly tab: string | null;
}

interface TwoStateState {
  /** Command Center (or a rail window) beside the chat when the window is wide enough. */
  readonly split: boolean;
  /** The left pane's share of the width, 0 to 1. */
  readonly ratio: number;
  /** The chat list column at the chat pane's left edge. */
  readonly chatListOpen: boolean;
  /** The chat the rail's Chat icon and the swap key return to. */
  readonly lastThread: ThreadPlace | null;
  /** The last rail page, so the left pane of the split keeps it while a chat is open. */
  readonly leftPage: LeftPage | null;
  /** The chat route the shell showed before a Settings or Usage modal opened. Not saved. */
  readonly chatRoute: ThreadRouteTarget | null;
  readonly setSplit: (split: boolean) => void;
  readonly setRatio: (ratio: number) => void;
  readonly setChatListOpen: (open: boolean) => void;
  readonly rememberThread: (place: ThreadPlace) => void;
  readonly rememberLeftPage: (page: LeftPage) => void;
  readonly rememberChatRoute: (target: ThreadRouteTarget | null) => void;
  /** Sidebar headings the person opened or closed, by group name. */
  readonly railGroups: Readonly<Record<string, boolean>>;
  readonly setRailGroup: (group: string, open: boolean) => void;
  /** The sidebar width in px, held between the limits in shellLayout. */
  readonly railWidth: number;
  readonly setRailWidth: (width: number) => void;
  /** The width in px of the one-column window's column, held between the same limits. */
  readonly columnWidth: number;
  readonly setColumnWidth: (width: number) => void;
  /** The person hid the column. The phone drawer ignores it. */
  readonly columnHidden: boolean;
  readonly setColumnHidden: (hidden: boolean) => void;
}

/** The router builds a new target object on every update, so compare the chat it names. */
const sameChatRoute = (a: ThreadRouteTarget | null, b: ThreadRouteTarget | null) =>
  a === null || b === null
    ? a === b
    : a.kind === "server"
      ? b.kind === "server" &&
        a.threadRef.environmentId === b.threadRef.environmentId &&
        a.threadRef.threadId === b.threadRef.threadId
      : b.kind === "draft" && a.draftId === b.draftId;

export const useTwoStateStore = create<TwoStateState>()(
  persist(
    (set) => ({
      split: false,
      ratio: 0.5,
      chatListOpen: true,
      lastThread: null,
      leftPage: null,
      chatRoute: null,
      railGroups: {},
      railWidth: RAIL_DEFAULT_WIDTH,
      setRailWidth: (width) => set({ railWidth: clampRailWidth(width) }),
      columnWidth: COLUMN_DEFAULT_WIDTH,
      setColumnWidth: (width) => set({ columnWidth: clampRailWidth(width) }),
      columnHidden: false,
      setColumnHidden: (columnHidden) => set({ columnHidden }),
      setRailGroup: (group, open) =>
        set((state) => ({ railGroups: { ...state.railGroups, [group]: open } })),
      setSplit: (split) => set({ split }),
      setRatio: (ratio) => set({ ratio }),
      setChatListOpen: (chatListOpen) => set({ chatListOpen }),
      rememberThread: (place) =>
        set((state) =>
          state.lastThread?.environmentId === place.environmentId &&
          state.lastThread.threadId === place.threadId
            ? state
            : { lastThread: place },
        ),
      rememberLeftPage: (page) =>
        set((state) =>
          state.leftPage?.path === page.path && state.leftPage.tab === page.tab
            ? state
            : { leftPage: page },
        ),
      rememberChatRoute: (chatRoute) =>
        set((state) => (sameChatRoute(state.chatRoute, chatRoute) ? state : { chatRoute })),
    }),
    {
      name: SHELL_LAYOUT_STORAGE_KEY,
      version: 3,
      // Version 3 removed the split view button, so close a split left open by an older version.
      migrate: (persisted, version) =>
        version < 3 ? { ...(persisted as object), split: false } : persisted,
      storage: createJSONStorage(() =>
        resolveStorage(typeof window !== "undefined" ? window.localStorage : undefined),
      ),
      partialize: ({
        split,
        ratio,
        chatListOpen,
        lastThread,
        leftPage,
        railGroups,
        railWidth,
        columnWidth,
        columnHidden,
      }) => ({
        split,
        ratio,
        chatListOpen,
        lastThread,
        leftPage,
        railGroups,
        railWidth,
        columnWidth,
        columnHidden,
      }),
    },
  ),
);
