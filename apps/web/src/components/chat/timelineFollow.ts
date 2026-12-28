import type { LegendListRef } from "@legendapp/list/react";
import type { MessageId, RunId } from "@t3tools/contracts";
import { CHAT_LIST_ANCHOR_OFFSET } from "@t3tools/shared/chatList";
import { Debouncer } from "@tanstack/react-pacer";
import { type RefObject, type SetStateAction, useState } from "react";

import { isElementOfAnyWindow } from "~/lib/ownerWindow";
import type { ChatComposerHandle } from "./ChatComposer";
import {
  eventPathContainsSelector,
  TYPE_TO_FOCUS_EDITABLE_SELECTOR,
  TYPE_TO_FOCUS_FLOATING_LAYER_SELECTOR,
} from "./leoComposerFocusRedirect";
import { resolveTimelineIsAtEnd } from "./MessagesTimeline.logic";
import type { PageScrollKey } from "./pageScrollController";
import {
  CHAT_TIMELINE_ANCHOR_OFFSET,
  observeTimelineRun,
  timelineContentOverflowsViewport,
  type TimelineRunObservation,
  type TimelineScrollMode,
} from "./timelineScrollAnchoring";
import { isTimelineScrollTarget } from "./timelineScrollTarget";

/** The sent message that the timeline holds near the top while its reply grows. */
export interface TimelineAnchor {
  readonly threadKey: string | null;
  readonly messageId: MessageId | null;
}

export interface TimelineFollowPorts {
  readonly list: RefObject<LegendListRef | null>;
  readonly composer: RefObject<Pick<
    ChatComposerHandle,
    "collapseForTimelineScrollKey" | "restoreAfterTimelineReachedEnd"
  > | null>;
  /** The height the composer covers at the end of the timeline. */
  readonly composerInset: RefObject<number>;
  readonly showScrollToEnd: (show: boolean) => void;
  /**
   * LegendList's maintainScrollAtEnd re-pins on its own, so the timeline needs a
   * render-visible flag to switch it off once the user scrolls away.
   */
  readonly setLiveFollow: (follow: boolean) => void;
  readonly setAnchor: (anchor: SetStateAction<TimelineAnchor>) => void;
}

const SCROLL_CANCEL_SENTINEL = Object.freeze({});
const SCROLL_KEYS_UP = new Set(["PageUp", "Home", "ArrowUp"]);
const SCROLL_KEYS_DOWN = new Set(["PageDown", "End", "ArrowDown"]);

// Drops the send-time anchored end space. That space holds a sent message near the top while
// its turn streams, and it keeps LegendList's maintainScrollAtEnd switched off while installed.
// Tool activity and every return to the live edge release the anchor, otherwise the timeline
// settles into "following-end" with nothing following anything.
const releaseAnchor = (anchor: TimelineAnchor): TimelineAnchor =>
  anchor.messageId === null ? anchor : { ...anchor, messageId: null };

/**
 * Timeline follow: decides whether the open chat follows new text, holds a sent message near
 * the top, or stays where the user reads. ChatView reports what happened. Nothing else may
 * change the scroll mode.
 */
export function createTimelineFollow(ports: TimelineFollowPorts) {
  let mode: TimelineScrollMode = "following-end";
  let atEnd = true;
  let intent: "toward-end" | "away-from-end" | null = null;
  // Follow holds only while no user scroll came after it: the two generations match.
  let userScrollGeneration = 0;
  let followGeneration: number | null = 0;
  let pendingAnchor: MessageId | null = null;
  let positionedAnchor: MessageId | null = null;
  let settledAnchor: MessageId | null = null;
  let observation: TimelineRunObservation | null = null;
  let pendingRestore: {
    readonly messageId: MessageId;
    readonly offset: number;
    readonly userScrollGeneration: number;
  } | null = null;
  let restoreFrame: number | null = null;
  /** The timeline sets this while it restores a remembered position. */
  const positionRestore: { current: (() => void) | null } = { current: null };

  // Debounce *showing* the scroll-to-end pill so it doesn't flash during
  // thread switches. LegendList fires scroll events with isAtEnd=false while
  // initialScrollAtEnd is settling; hiding is always immediate.
  const showScrollToEndLater = new Debouncer(() => ports.showScrollToEnd(true), { wait: 150 });
  const hideScrollToEnd = () => {
    showScrollToEndLater.cancel();
    ports.showScrollToEnd(false);
  };

  const listIsAtEnd = () => resolveTimelineIsAtEnd(ports.list.current?.getState());
  const isAtLogicalEnd = () => listIsAtEnd() ?? atEnd;
  const contentOverflows = () =>
    timelineContentOverflowsViewport(ports.list.current?.getState(), {
      composerInset: ports.composerInset.current,
      anchorOffset: CHAT_TIMELINE_ANCHOR_OFFSET,
    });

  const userNavigated = () => {
    positionRestore.current?.();
    userScrollGeneration += 1;
    const wasProgrammaticScrollMode = mode !== "free-scrolling";
    mode = "free-scrolling";
    followGeneration = null;
    ports.setLiveFollow(false);
    pendingAnchor = null;
    positionedAnchor = null;
    settledAnchor = null;
    pendingRestore = null;
    if (restoreFrame !== null) {
      cancelAnimationFrame(restoreFrame);
      restoreFrame = null;
    }
    if (!wasProgrammaticScrollMode) return;
    // While following or anchoring, our scrollToEnd/scrollToOffset calls can
    // sit in LegendList's pending-imperative-scroll queue (it defers them
    // while layout settles) and fire seconds later with stale targets,
    // yanking the view away after the user scrolled. Starting a new
    // imperative scroll cancels everything queued; targeting an item that
    // is not in the data makes the new request itself resolve without ever
    // scrolling, so this is a pure cancel.
    void ports.list.current?.scrollToItem({ item: SCROLL_CANCEL_SENTINEL, animated: false });
    // An already-started animated scroll (behavior: smooth) keeps running in
    // the browser regardless of the queue; a same-position instant write is
    // the only way to halt it where it is.
    const scrollNode = ports.list.current?.getScrollableNode() as
      | { scrollTop?: number }
      | null
      | undefined;
    const currentScrollTop = scrollNode?.scrollTop;
    if (scrollNode && typeof currentScrollTop === "number") scrollNode.scrollTop = currentScrollTop;
  };

  /** A sent turn returns to the live edge and holds its new row near the top. */
  const turnSent = (threadKey: string | null, messageId: MessageId) => {
    atEnd = true;
    mode = "anchoring-new-turn";
    followGeneration = userScrollGeneration;
    ports.setLiveFollow(true);
    pendingAnchor = messageId;
    hideScrollToEnd();
    ports.setAnchor({ threadKey, messageId });
  };

  // Live-follow stays active after send/thread-open until an actual list scroll
  // gesture opts out.
  const scrollToEnd = (animated = false) => {
    positionRestore.current?.();
    atEnd = true;
    mode = "following-end";
    followGeneration = userScrollGeneration;
    ports.setLiveFollow(true);
    pendingAnchor = null;
    hideScrollToEnd();
    ports.setAnchor(releaseAnchor);
    // The anchored end space must be gone before the scroll measures, or the
    // list lands short of the real end (#6519).
    requestAnimationFrame(() => {
      void ports.list.current?.scrollToEnd?.({ animated });
    });
  };

  const threadOpened = (followEnd: boolean) => {
    atEnd = followEnd;
    intent = null;
    mode = followEnd ? "following-end" : "free-scrolling";
    followGeneration = followEnd ? userScrollGeneration : null;
    ports.setLiveFollow(followEnd);
    pendingAnchor = null;
    positionedAnchor = null;
    settledAnchor = null;
    showScrollToEndLater.cancel();
    ports.showScrollToEnd(!followEnd);
  };

  /** Frames a run that this window did not send, such as a queued message that starts. */
  const runObserved = (run: {
    readonly threadKey: string | null;
    readonly hydrated: boolean;
    readonly runId: RunId | null;
    readonly queued: boolean;
    readonly userMessageId: () => MessageId | null;
  }) => {
    const isNewRun =
      observation?.hydrated === true &&
      observation.threadKey === run.threadKey &&
      run.runId !== null &&
      observation.runId !== run.runId;
    const next = observeTimelineRun(observation, {
      threadKey: run.threadKey,
      hydrated: run.hydrated,
      runId: run.runId,
      queued: run.queued,
      messageId: isNewRun ? run.userMessageId() : null,
    });
    observation = next.observation;
    if (next.anchorMessageId === null || pendingAnchor !== null || mode === "free-scrolling")
      return;
    turnSent(run.threadKey, next.anchorMessageId);
  };

  const anchorReady = (messageId: MessageId, anchorIndex: number) => {
    if (pendingAnchor === messageId) pendingAnchor = null;
    if (positionedAnchor === messageId) return;
    positionedAnchor = messageId;
    settledAnchor = null;
    const positionAnchor = (remainingAttempts: number) => {
      requestAnimationFrame(() => {
        if (positionedAnchor !== messageId) return;
        const list = ports.list.current;
        if (!list) {
          if (remainingAttempts > 0) positionAnchor(remainingAttempts - 1);
          return;
        }
        const scrollNode = list.getScrollableNode();
        let finished = false;
        const finishAnimatedPositioning = () => {
          if (finished) return;
          finished = true;
          window.clearTimeout(fallbackTimer);
          scrollNode.removeEventListener("scrollend", finishAnimatedPositioning);
          if (positionedAnchor !== messageId) return;
          void list.scrollToOffset({ offset: list.getState().scroll, animated: false });
          settledAnchor = messageId;
        };
        const fallbackTimer = window.setTimeout(finishAnimatedPositioning, 750);
        scrollNode.addEventListener("scrollend", finishAnimatedPositioning, { once: true });
        void list.scrollToIndex({
          index: anchorIndex,
          animated: true,
          viewPosition: 0,
          viewOffset: CHAT_LIST_ANCHOR_OFFSET,
        });
      });
    };
    requestAnimationFrame(() => positionAnchor(12));
  };

  const anchorSizeChanged = (messageId: MessageId) => {
    if (settledAnchor !== messageId || followGeneration === userScrollGeneration) return;
    const offset = ports.list.current?.getState().scroll;
    if (offset === undefined) return;
    pendingRestore ??= { messageId, offset, userScrollGeneration };
    if (restoreFrame !== null) return;
    restoreFrame = requestAnimationFrame(() => {
      restoreFrame = null;
      const pending = pendingRestore;
      pendingRestore = null;
      if (
        !pending ||
        settledAnchor !== pending.messageId ||
        pending.userScrollGeneration !== userScrollGeneration
      )
        return;
      const list = ports.list.current;
      const currentOffset = list?.getState().scroll;
      if (typeof currentOffset === "number" && Math.abs(currentOffset - pending.offset) <= 2) {
        void list?.scrollToOffset({ offset: pending.offset, animated: false });
      }
    });
  };

  const isAtEndChanged = (isAtEnd: boolean) => {
    if (!isAtEnd && followGeneration === userScrollGeneration) {
      hideScrollToEnd();
      return;
    }
    if (atEnd === isAtEnd) return;
    atEnd = isAtEnd;
    if (isAtEnd) {
      if (intent === "toward-end") ports.composer.current?.restoreAfterTimelineReachedEnd();
      mode = "following-end";
      followGeneration = userScrollGeneration;
      ports.setLiveFollow(true);
      // Reachable only once manual navigation has already broken follow, so
      // the anchored turn framing is over: the user scrolled back to the live
      // edge and expects the stream to stick to it again, exactly like the
      // scroll-to-end pill (#6519).
      ports.setAnchor(releaseAnchor);
      hideScrollToEnd();
    } else {
      mode = "free-scrolling";
      followGeneration = null;
      showScrollToEndLater.maybeExecute();
    }
  };

  const pageScrollStarted = (key: PageScrollKey) => {
    intent = key === "PageUp" ? "away-from-end" : "toward-end";
    ports.composer.current?.collapseForTimelineScrollKey(key);
    if ((key === "PageUp" && contentOverflows()) || !isAtLogicalEnd()) userNavigated();
  };

  const listenTo = (scrollNode: HTMLElement, view: Window) => {
    // The gestures below must only break follow when they can actually
    // move the viewport away from the live edge (#5566): a spurious break
    // while pinned at the end produces no scroll event, never re-arms,
    // and streaming silently stops following. Underflowing content can't
    // scroll at all, so nothing there should break follow.
    //
    // The follow re-arm band, not the strict flag: streaming growth makes
    // isAtEnd flicker false for a frame before the follow scroll catches
    // up, and a gesture landing in that window while still pinned would
    // otherwise break follow with no scroll event left to re-arm it.
    const viewportIsAwayFromEnd = () => listIsAtEnd() === false;
    // Only an upward wheel is a navigation intent; wheeling down while
    // following either does nothing (at the end) or moves toward it.
    const handleWheel = (event: WheelEvent) => {
      if (event.ctrlKey || !isTimelineScrollTarget(event.target, scrollNode, event.deltaY)) return;
      if (event.deltaY > 0) {
        intent = "toward-end";
        if (atEnd) ports.composer.current?.restoreAfterTimelineReachedEnd();
      } else if (event.deltaY < 0) {
        intent = "away-from-end";
        if (contentOverflows()) userNavigated();
      }
    };
    // Touch direction isn't observable here (touchmove fires on any
    // finger motion, scrolling or not), so break only once the drag has
    // actually carried the viewport out of the end band: an upward flick
    // gets there within its first few events and later touchmoves break.
    const handleTouchMove = () => {
      if (viewportIsAwayFromEnd()) userNavigated();
    };
    // Scrollbar drags produce no wheel/touch events; they are the only
    // pointerdowns whose target is the scroll node itself rather than a
    // message row. Content clicks break follow only away from the end
    // (reading or selecting up there must hold position); clicking near
    // the live edge keeps following.
    const handlePointerDown = (event: PointerEvent) => {
      if (event.target === scrollNode ? contentOverflows() : viewportIsAwayFromEnd())
        userNavigated();
    };
    // Keyboard scrolling (PageUp/Home/ArrowUp) bypasses wheel and
    // pointer events entirely; without this the timeline yanks back to
    // the end on the next stream chunk. Clicking message text can leave
    // DOM focus on body, so these keys must also be heard at document.
    const handleKeyDown = (event: KeyboardEvent) => {
      if (
        !isElementOfAnyWindow(event.target) ||
        (!scrollNode.contains(event.target) &&
          event.target !== view.document.body &&
          event.target !== view.document.documentElement) ||
        event.defaultPrevented ||
        event.isComposing ||
        event.altKey ||
        event.ctrlKey ||
        event.metaKey ||
        event.shiftKey ||
        eventPathContainsSelector(event, TYPE_TO_FOCUS_EDITABLE_SELECTOR) ||
        view.document.querySelector(TYPE_TO_FOCUS_FLOATING_LAYER_SELECTOR)
      )
        return;
      const up = SCROLL_KEYS_UP.has(event.key);
      if (!up && !SCROLL_KEYS_DOWN.has(event.key)) return;
      if (
        scrollNode.contains(event.target) &&
        !isTimelineScrollTarget(event.target, scrollNode, up ? -1 : 1)
      )
        return;
      if (up) {
        intent = "away-from-end";
        if (contentOverflows()) {
          userNavigated();
          ports.composer.current?.collapseForTimelineScrollKey(event.key);
        }
        return;
      }
      intent = "toward-end";
      if (viewportIsAwayFromEnd()) userNavigated();
      ports.composer.current?.collapseForTimelineScrollKey(event.key);
      if (isAtLogicalEnd()) ports.composer.current?.restoreAfterTimelineReachedEnd();
    };
    scrollNode.addEventListener("wheel", handleWheel, { passive: true });
    scrollNode.addEventListener("touchmove", handleTouchMove, { passive: true });
    scrollNode.addEventListener("pointerdown", handlePointerDown, { passive: true });
    view.document.addEventListener("keydown", handleKeyDown);
    return () => {
      scrollNode.removeEventListener("wheel", handleWheel);
      scrollNode.removeEventListener("touchmove", handleTouchMove);
      scrollNode.removeEventListener("pointerdown", handlePointerDown);
      view.document.removeEventListener("keydown", handleKeyDown);
    };
  };

  /** Listens for the gestures that stop following. Returns the cleanup. */
  const attach = (view: Window) => {
    let removeListeners: (() => void) | null = null;
    let frame: number | null = null;
    const tryAttach = (remainingAttempts: number) => {
      frame = requestAnimationFrame(() => {
        frame = null;
        const scrollNode = ports.list.current?.getScrollableNode();
        if (scrollNode) removeListeners = listenTo(scrollNode, view);
        // The list may not have mounted on the first frame after a thread
        // switch. Without a retry the opt-out listeners never attach and
        // live-follow becomes impossible to escape for the whole thread.
        else if (remainingAttempts > 0) tryAttach(remainingAttempts - 1);
      });
    };
    tryAttach(12);
    return () => {
      if (frame !== null) cancelAnimationFrame(frame);
      removeListeners?.();
    };
  };

  return {
    positionRestore,
    isAtLogicalEnd,
    isAnchoringTurn: () => mode === "anchoring-new-turn",
    attach,
    userNavigated,
    pageScrollStarted,
    scrollToEnd,
    threadOpened,
    turnSent,
    runObserved,
    anchorReady,
    anchorSizeChanged,
    isAtEndChanged,
  };
}

/** One timeline follow for the life of the chat view. */
export function useTimelineFollow(ports: TimelineFollowPorts) {
  const [follow] = useState(() => createTimelineFollow(ports));
  return follow;
}
