import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import type { ScopedThreadRef } from "@t3tools/contracts";
import { create } from "zustand";

import { useOwnerWindow } from "./lib/ownerWindow";

export interface ThreadPopout {
  readonly key: string;
  /** The window's name, which is how the desktop app finds it. */
  readonly name: string;
  readonly threadRef: ScopedThreadRef;
  readonly window: Window;
  /** Where React draws the chat. */
  readonly chat: HTMLElement;
  /** Where the chat's menus, popovers, tooltips and dialogs mount. */
  readonly popups: HTMLElement;
  /** The chat, which `openThreadPopout` loads before it lists the window. */
  readonly ChatView: typeof import("./components/ChatView").default;
  readonly stopMirroringStyles: () => void;
}

/**
 * Chats shown in their own window. The window is an empty document this page draws into, so a
 * pop-out shares this page's connections, drafts and chat state instead of starting a client.
 *
 * Desktop only: a browser freezes the frames, timers and resize observers of a covered or
 * background page, which would freeze the pop-outs it draws. The desktop app keeps its page running.
 */
export const useThreadPopoutStore = create<{
  readonly popouts: ReadonlyArray<ThreadPopout>;
  /**
   * The quote link each pop-out last followed, by chat key. The main window keeps it in its URL,
   * which a pop-out must leave alone.
   */
  readonly quoteLinks: Readonly<Record<string, ThreadPopoutQuoteLink>>;
  /** The pop-out the user last worked in, by thread key; null when that is the main window. */
  readonly workingKey: string | null;
}>(() => ({ popouts: [], quoteLinks: {}, workingKey: null }));

export interface ThreadPopoutQuoteLink {
  readonly href: string;
  /** Changes on every click, so the same quote can show again. */
  readonly activation: string | undefined;
}

export const threadPopoutsSupported =
  typeof window !== "undefined" && window.desktopBridge?.allowThreadPopout !== undefined;

// `window.open` reuses a window that has the same name, and a closing window keeps its name for a
// moment. A fresh name for each pop-out always makes a new window.
let openedPopouts = 0;

function findThreadPopout(threadRef: ScopedThreadRef): ThreadPopout | undefined {
  const key = scopedThreadKey(threadRef);
  return useThreadPopoutStore.getState().popouts.find((popout) => popout.key === key);
}

export function useThreadPopout(threadRef: ScopedThreadRef | null): ThreadPopout | undefined {
  const key = threadRef === null ? null : scopedThreadKey(threadRef);
  return useThreadPopoutStore((state) => state.popouts.find((popout) => popout.key === key));
}

/**
 * The pop-out the user is working in, if it is not the main window. The app's dialogs and toasts
 * are hosted once, in the main window's tree; they draw in this window so the user sees them.
 */
export function useWorkingThreadPopout(): ThreadPopout | undefined {
  return useThreadPopoutStore((state) =>
    state.popouts.find((popout) => popout.key === state.workingKey),
  );
}

let watchingMainWindowFocus = false;
function watchMainWindowFocus(): void {
  if (watchingMainWindowFocus) return;
  watchingMainWindowFocus = true;
  window.addEventListener("focus", () => useThreadPopoutStore.setState({ workingKey: null }));
}

export function isThreadPoppedOut(threadRef: ScopedThreadRef): boolean {
  return findThreadPopout(threadRef) !== undefined;
}

/** Whether the user is looking at the thread in its own window. */
export function isThreadPopoutFocused(threadRef: ScopedThreadRef): boolean {
  return findThreadPopout(threadRef)?.window.document.hasFocus() ?? false;
}

/** Shows a quote of the chat in the chat's own window. */
export function showQuoteInThreadPopout(threadRef: ScopedThreadRef, link: ThreadPopoutQuoteLink) {
  useThreadPopoutStore.setState((state) => ({
    quoteLinks: { ...state.quoteLinks, [scopedThreadKey(threadRef)]: link },
  }));
}

/** The chat this part of the app shows in its own window, or null in the main window. */
export function useOwnThreadPopoutRef(): ScopedThreadRef | null {
  const view = useOwnerWindow();
  return useThreadPopoutStore(
    (state) => state.popouts.find((popout) => popout.window === view)?.threadRef ?? null,
  );
}

/** The pop-out that has the keyboard, if one does. */
export function focusedThreadPopout(): ThreadPopout | undefined {
  return useThreadPopoutStore
    .getState()
    .popouts.find((popout) => popout.window.document.hasFocus());
}

/** The document the user is working in, for code that runs outside the chat's own React tree. */
export function focusedDocument(): Document {
  return focusedThreadPopout()?.window.document ?? document;
}

/**
 * The clipboard of the window the user is working in. A document can write to the clipboard only
 * while it has focus, and a click in a pop-out leaves this page's document without it.
 */
export function focusedClipboard(): Clipboard {
  return (focusedThreadPopout()?.window.navigator ?? navigator).clipboard;
}

/**
 * Raises the thread's window, and says whether it has one. A page cannot raise an Electron window
 * by itself.
 */
export function revealThreadPopout(threadRef: ScopedThreadRef): boolean {
  const popout = findThreadPopout(threadRef);
  if (popout) void window.desktopBridge?.revealThreadPopout?.(popout.name);
  return popout !== undefined;
}

interface WindowControlsOverlay extends EventTarget {
  readonly visible: boolean;
}

function windowControlsOverlayOf(view: Window | null): WindowControlsOverlay | undefined {
  const navigator: (Navigator & { windowControlsOverlay?: WindowControlsOverlay }) | undefined =
    view?.navigator;
  return navigator?.windowControlsOverlay;
}

/**
 * Copies this page's styles and root attributes into `child`, and keeps them current. The `wco`
 * class is the child's own: each window reports whether its native buttons cover its page.
 */
function mirrorDocumentStyles(child: Document): () => void {
  const copies = new Map<Node, Node>();
  const overlay = windowControlsOverlayOf(child.defaultView);
  const syncHead = () => {
    const sources = document.head.querySelectorAll('style, link[rel="stylesheet"]');
    const live = new Set<Node>(sources);
    for (const [source, copy] of copies) {
      if (live.has(source)) continue;
      copy.parentNode?.removeChild(copy);
      copies.delete(source);
    }
    for (const source of sources) {
      const previous = copies.get(source);
      if (previous?.textContent === source.textContent) continue;
      const copy = child.importNode(source, true);
      if (previous) previous.parentNode?.replaceChild(copy, previous);
      else child.head.appendChild(copy);
      copies.set(source, copy);
    }
  };
  const syncRoot = () => {
    const source = document.documentElement;
    for (const name of child.documentElement.getAttributeNames()) {
      if (!source.hasAttribute(name)) child.documentElement.removeAttribute(name);
    }
    for (const name of source.getAttributeNames()) {
      child.documentElement.setAttribute(name, source.getAttribute(name) ?? "");
    }
    child.documentElement.classList.toggle("wco", overlay?.visible === true);
  };
  syncHead();
  syncRoot();
  const headObserver = new MutationObserver(syncHead);
  headObserver.observe(document.head, { childList: true, subtree: true, characterData: true });
  const rootObserver = new MutationObserver(syncRoot);
  rootObserver.observe(document.documentElement, { attributes: true });
  overlay?.addEventListener("geometrychange", syncRoot);
  return () => {
    headObserver.disconnect();
    rootObserver.disconnect();
    overlay?.removeEventListener("geometrychange", syncRoot);
  };
}

/**
 * A node made by another window's document is not an instance of this page's `Element`, which
 * breaks `instanceof` checks across the app and its libraries. React, and libraries that portal
 * into a node of their own, make nodes with the document they draw in. The pop-out's document
 * makes them with this page's document instead, and adopts them when they are inserted.
 */
function makeNodesWithThisDocument(child: Document): void {
  Object.defineProperties(child, {
    createElement: { value: document.createElement.bind(document) },
    createElementNS: { value: document.createElementNS.bind(document) },
    createTextNode: { value: document.createTextNode.bind(document) },
    createComment: { value: document.createComment.bind(document) },
    createDocumentFragment: { value: document.createDocumentFragment.bind(document) },
  });
}

function createPopoutContainer(child: Document): HTMLElement {
  const container = document.createElement("div");
  child.body.appendChild(container);
  return container;
}

/**
 * The packaged app loads its styles from files. A chat drawn before they arrive is measured
 * unstyled, and the timeline keeps the widest width it has measured.
 */
function stylesLoaded(child: Document): Promise<unknown> {
  const pending = [
    ...child.head.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"]'),
  ].filter((link) => link.sheet === null);
  return Promise.all(
    pending.map(
      (link) =>
        new Promise((resolve) => {
          link.addEventListener("load", resolve, { once: true });
          link.addEventListener("error", resolve, { once: true });
        }),
    ),
  );
}

const opening = new Set<string>();
// One entry for each open that is still waiting. `closeAllThreadPopouts` calls them.
const cancelPendingOpens = new Set<() => void>();

/**
 * Opens the thread in its own window, or raises the one it already has. False when the window
 * could not be made; a request that another one overtakes is not a failure. `popOutThread`
 * reports a failure to the user.
 */
export async function openThreadPopout(
  threadRef: ScopedThreadRef,
  // The caller imports the chat, so this store stays small for the pages that only read it.
  loadChat: () => Promise<typeof import("./components/threadPopoutChat")>,
): Promise<boolean> {
  if (revealThreadPopout(threadRef)) return true;
  const key = scopedThreadKey(threadRef);
  // A second request for the same thread can arrive while the first one waits.
  if (opening.has(key)) return true;
  opening.add(key);
  let cancelled = false;
  // The window and its style mirror until the store lists them. An open that stops before then
  // closes both.
  let pending: { readonly window: Window; readonly stopMirroringStyles: () => void } | null = null;
  const cancel = () => {
    cancelled = true;
    pending?.window.close();
  };
  cancelPendingOpens.add(cancel);
  try {
    openedPopouts += 1;
    const name = `leonidas-chat-window:${openedPopouts}`;
    await window.desktopBridge?.allowThreadPopout?.(name);
    if (cancelled) return true;
    const child = window.open("about:blank", name, "popup");
    if (child === null) return false;
    makeNodesWithThisDocument(child.document);
    const stopMirroringStyles = mirrorDocumentStyles(child.document);
    pending = { window: child, stopMirroringStyles };
    // A window closed while it gets ready never reports its styles as loaded.
    const closed = new Promise<"closed">((resolve) => {
      child.addEventListener("pagehide", () => resolve("closed"), { once: true });
    });
    // The chat loads here, with the first pop-out, so pages without one do not download it. It
    // must not load under Suspense instead: React holds a suspended tree back for a moment before
    // it shows it, and the composer's editor is destroyed when its first render is not shown at
    // once.
    const ready = await Promise.race([
      Promise.all([loadChat(), stylesLoaded(child.document)]),
      closed,
    ]);
    if (ready === "closed" || cancelled || child.closed) return true;
    // The chat's file icons point at a sprite, which they find only in their own document.
    ready[0].ensurePierreIconSprite(child.document);
    const popout: ThreadPopout = {
      key,
      name,
      threadRef,
      window: child,
      chat: createPopoutContainer(child.document),
      popups: createPopoutContainer(child.document),
      ChatView: ready[0].ChatView,
      stopMirroringStyles,
    };
    // The user closing the window returns the thread to the main window.
    child.addEventListener("pagehide", () => closeThreadPopout(threadRef));
    watchMainWindowFocus();
    child.addEventListener("focus", () => useThreadPopoutStore.setState({ workingKey: key }));
    // A new window opens in front, but the user can leave it while the chat loads.
    useThreadPopoutStore.setState((state) => ({
      popouts: [...state.popouts, popout],
      workingKey: child.document.hasFocus() ? key : state.workingKey,
    }));
    pending = null;
    return true;
  } finally {
    // Also when the chat fails to load, which `popOutThread` reports.
    pending?.stopMirroringStyles();
    pending?.window.close();
    opening.delete(key);
    cancelPendingOpens.delete(cancel);
  }
}

/** Closes every pop-out. Nothing draws into them once the part of the app that does is gone. */
export function closeAllThreadPopouts(): void {
  for (const cancel of cancelPendingOpens) cancel();
  for (const popout of useThreadPopoutStore.getState().popouts) closeThreadPopout(popout.threadRef);
}

/** Closes the thread's window, which returns the thread to the main window. */
export function closeThreadPopout(threadRef: ScopedThreadRef): void {
  const popout = findThreadPopout(threadRef);
  if (!popout) return;
  useThreadPopoutStore.setState((state) => {
    const { [popout.key]: _quoteLink, ...quoteLinks } = state.quoteLinks;
    return {
      popouts: state.popouts.filter((entry) => entry !== popout),
      quoteLinks,
      workingKey: state.workingKey === popout.key ? null : state.workingKey,
    };
  });
  popout.stopMirroringStyles();
  popout.window.close();
}
