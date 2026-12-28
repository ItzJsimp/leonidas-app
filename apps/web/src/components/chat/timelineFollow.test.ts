import type { LegendListRef } from "@legendapp/list/react";
import { MessageId, RunId } from "@t3tools/contracts";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { createTimelineFollow, type TimelineAnchor } from "./timelineFollow";

const MESSAGE = MessageId.make("message-1");

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("requestAnimationFrame", (run: () => void) => setTimeout(run, 16));
  vi.stubGlobal("cancelAnimationFrame", (id: ReturnType<typeof setTimeout>) => clearTimeout(id));
  vi.stubGlobal("window", globalThis);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

function setup() {
  const scrollNode = Object.assign(new EventTarget(), { scrollTop: 400 });
  const list = {
    getState: vi.fn(() => ({ scroll: scrollNode.scrollTop })),
    getScrollableNode: () => scrollNode,
    scrollToEnd: vi.fn(async () => {}),
    scrollToIndex: vi.fn(async () => {}),
    scrollToItem: vi.fn(async () => {}),
    scrollToOffset: vi.fn(async () => {}),
  };
  const composer = {
    collapseForTimelineScrollKey: vi.fn(),
    restoreAfterTimelineReachedEnd: vi.fn(),
  };
  const shown = {
    button: false,
    following: true,
    anchor: { threadKey: "thread", messageId: null } as TimelineAnchor,
  };
  const follow = createTimelineFollow({
    list: { current: list as unknown as LegendListRef },
    composer: { current: composer },
    composerInset: { current: 0 },
    showScrollToEnd: (show) => (shown.button = show),
    setLiveFollow: (value) => (shown.following = value),
    setAnchor: (next) => (shown.anchor = typeof next === "function" ? next(shown.anchor) : next),
  });
  return { follow, list, scrollNode, composer, shown };
}

describe("timeline follow", () => {
  it("holds a sent message, and releases it when the user goes to the end", () => {
    const { follow, list, shown } = setup();
    follow.turnSent("thread", MESSAGE);
    expect(follow.isAnchoringTurn()).toBe(true);
    expect(shown).toEqual({
      button: false,
      following: true,
      anchor: { threadKey: "thread", messageId: MESSAGE },
    });

    follow.scrollToEnd(true);
    vi.runAllTimers();
    expect(follow.isAnchoringTurn()).toBe(false);
    expect(shown.anchor.messageId).toBeNull();
    expect(list.scrollToEnd).toHaveBeenCalledWith({ animated: true });
  });

  it("stops following when the user scrolls away, and starts again at the end", () => {
    const { follow, list, shown } = setup();
    follow.userNavigated();
    follow.isAtEndChanged(false);
    vi.advanceTimersByTime(200);
    expect(shown).toMatchObject({ button: true, following: false });
    expect(list.scrollToItem).toHaveBeenCalledTimes(1);

    follow.isAtEndChanged(true);
    expect(shown).toMatchObject({ button: false, following: true });
  });

  it("does not show the button for a short step away from the end while it follows", () => {
    const { follow, shown } = setup();
    follow.isAtEndChanged(false);
    vi.advanceTimersByTime(200);
    expect(shown).toMatchObject({ button: false, following: true });
  });

  it("does not show the button when the user is back at the end within 150 ms", () => {
    const { follow, shown } = setup();
    follow.userNavigated();
    follow.isAtEndChanged(false);
    vi.advanceTimersByTime(100);
    follow.isAtEndChanged(true);
    vi.advanceTimersByTime(500);
    expect(shown.button).toBe(false);
  });

  it("stops a position restore and a queued scroll when the user takes over", () => {
    const { follow, list } = setup();
    const stopRestore = vi.fn();
    follow.positionRestore.current = stopRestore;
    follow.turnSent("thread", MESSAGE);
    follow.anchorReady(MESSAGE, 3);
    follow.userNavigated();
    vi.runAllTimers();
    expect(stopRestore).toHaveBeenCalledTimes(1);
    expect(list.scrollToIndex).not.toHaveBeenCalled();
  });

  it("moves the sent message to the top once", () => {
    const { follow, list, scrollNode } = setup();
    follow.turnSent("thread", MESSAGE);
    follow.anchorReady(MESSAGE, 3);
    follow.anchorReady(MESSAGE, 3);
    vi.advanceTimersByTime(40);
    scrollNode.dispatchEvent(new Event("scrollend"));
    vi.runAllTimers();
    expect(list.scrollToIndex).toHaveBeenCalledTimes(1);
    expect(list.scrollToOffset).toHaveBeenCalledTimes(1);
  });

  it("opens a chat where the user left it", () => {
    const { follow, shown } = setup();
    follow.threadOpened(false);
    expect(shown).toMatchObject({ button: true, following: false });
    follow.threadOpened(true);
    expect(shown).toMatchObject({ button: false, following: true });
  });

  it("frames a run from elsewhere only while the chat follows", () => {
    const { follow, shown } = setup();
    const observe = (run: string | null, message: MessageId) =>
      follow.runObserved({
        threadKey: "thread",
        hydrated: true,
        runId: run === null ? null : RunId.make(run),
        queued: false,
        userMessageId: () => message,
      });
    observe(null, MESSAGE);
    observe("run-1", MESSAGE);
    expect(shown.anchor.messageId).toBe(MESSAGE);

    follow.scrollToEnd();
    follow.userNavigated();
    observe("run-2", MessageId.make("message-2"));
    expect(shown.anchor.messageId).toBeNull();
    expect(shown.following).toBe(false);
  });

  it("collapses the message box for Page Up, and gives it back at the end", () => {
    const { follow, composer } = setup();
    follow.pageScrollStarted("PageDown");
    expect(composer.collapseForTimelineScrollKey).toHaveBeenCalledWith("PageDown");
    follow.userNavigated();
    follow.isAtEndChanged(false);
    follow.isAtEndChanged(true);
    expect(composer.restoreAfterTimelineReachedEnd).toHaveBeenCalledTimes(1);
  });
});
