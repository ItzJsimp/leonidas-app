import { DEFAULT_RESOLVED_KEYBINDINGS } from "@t3tools/shared/keybindings";
import { describe, expect, it } from "vite-plus/test";

import { resolveShortcutCommand } from "~/keybindings";

import {
  openSwitcher,
  RECENT_CHAT_LIMIT,
  recentChatOrder,
  recentChatState,
  switcherKeyEvent,
  updateSwitcher,
} from "./recentChats.logic";

const chats = (keys: string) => [...keys].map((key, index) => ({ key, activityAt: index }));
const at = { backwards: false, covered: false };

describe("recentChatOrder", () => {
  it("puts visits first, drops closed chats and fills with the newest activity", () => {
    expect(recentChatOrder(["b", "gone", "a"], chats("abcd"))).toEqual(["b", "a", "d", "c"]);
  });

  it("stops at the limit", () => {
    expect(recentChatOrder([], chats("abcdefghijklmnop"))).toHaveLength(RECENT_CHAT_LIMIT);
  });
});

describe("recentChatState", () => {
  const thread = (extra: object) =>
    ({ hasPendingApprovals: false, hasPendingUserInput: false, runtime: null, ...extra }) as never;
  const done = thread({
    latestRun: { status: "completed", completedAt: "2026-12-26T10:00:00.000Z" },
  });

  it("names the state, and marks a finished chat once the user opened it", () => {
    expect(recentChatState(thread({ hasPendingUserInput: true }), undefined)?.label).toBe(
      "Needs you",
    );
    expect(recentChatState(thread({ runtime: { status: "running" } }), undefined)?.label).toBe(
      "Working",
    );
    expect(recentChatState(thread({ latestRun: null }), undefined)).toBeNull();
    expect(recentChatState(done, "2026-12-26T09:00:00.000Z")).toMatchObject({ seen: false });
    expect(recentChatState(done, "2026-12-26T11:00:00.000Z")).toMatchObject({ seen: true });
  });
});

describe("the switcher", () => {
  it("goes back to the last chat on a tap", () => {
    const open = openSwitcher(["now", "last", "older"], at)!;
    expect(updateSwitcher(open, { type: "commit" }).goTo).toBe("last");
  });

  it("goes to the newest chat when another page covers it", () => {
    const open = openSwitcher(["last"], { backwards: false, covered: true })!;
    expect(updateSwitcher(open, { type: "commit" }).goTo).toBe("last");
  });

  it("opens nothing when there is no other chat", () => {
    expect(openSwitcher(["now"], at)).toBeNull();
    expect(openSwitcher([], { backwards: false, covered: true })).toBeNull();
  });

  it("moves both ways, wraps, and stays on the current chat when picked", () => {
    let open = openSwitcher(["now", "b", "c"], { backwards: true, covered: false })!;
    expect(open.highlight).toBe(2);
    open = updateSwitcher(open, { type: "tab", backwards: false }).open!;
    expect(open).toMatchObject({ highlight: 0, shown: true });
    expect(updateSwitcher(open, { type: "commit" })).toEqual({ open: null, goTo: null });
    expect(updateSwitcher(open, { type: "choose", index: 2 }).goTo).toBe("c");
    expect(updateSwitcher(open, { type: "cancel" })).toEqual({ open: null, goTo: null });
  });

  it("reads keys while it is open", () => {
    const press = (key: string, ctrlKey = true, shiftKey = false) => ({ key, ctrlKey, shiftKey });
    expect(switcherKeyEvent(press("Escape"), null)).toEqual({ type: "cancel" });
    expect(switcherKeyEvent(press("Tab", true, true), null)).toEqual({
      type: "tab",
      backwards: true,
    });
    expect(switcherKeyEvent(press("a", false), null)).toEqual({ type: "commit" });
    expect(switcherKeyEvent(press("a"), null)).toBeNull();
  });
});

describe("the default keys", () => {
  const resolve = (shiftKey: boolean, isDesktop: boolean) =>
    resolveShortcutCommand(
      { key: "Tab", ctrlKey: true, metaKey: false, altKey: false, shiftKey },
      DEFAULT_RESOLVED_KEYBINDINGS,
      { platform: "Win32", context: { isDesktop } },
    );

  it("gives Ctrl+Tab to recent chats in the desktop app only", () => {
    expect(resolve(false, true)).toBe("thread.recent.next");
    expect(resolve(true, true)).toBe("thread.recent.previous");
    expect(resolve(false, false)).toBeNull();
  });
});
