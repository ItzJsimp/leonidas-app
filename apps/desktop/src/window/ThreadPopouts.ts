import type * as Electron from "electron";

import { holdBackgroundThrottlingOff } from "./backgroundThrottling.ts";

const THREAD_POPOUT_NAME_PREFIX = "leonidas-chat-window:";

export const isThreadPopoutName = (name: string) => name.startsWith(THREAD_POPOUT_NAME_PREFIX);

interface ThreadPopoutHooks {
  readonly openExternal: (url: string) => void;
  readonly onInput: (event: Electron.Event, input: Electron.Input) => void;
}

/**
 * Chats in their own window. Each one is an empty window that the main window's page draws into,
 * so it shares that page's process, connection and drafts. One IPC call from the app allows one
 * window with that name; every other `about:blank` popup stays blocked.
 */
export function makeThreadPopouts() {
  const allowedNames = new Set<string>();
  const popouts = new Map<string, Electron.BrowserWindow>();
  const openWindows = () => [...popouts.values()].filter((popout) => !popout.isDestroyed());

  return {
    allow: (name: string) => {
      if (isThreadPopoutName(name)) allowedNames.add(name);
    },
    get: (name: string): Electron.BrowserWindow | null => {
      const popout = popouts.get(name);
      return popout && !popout.isDestroyed() ? popout : null;
    },
    windows: openWindows,
    has: (window: Electron.BrowserWindow) => openWindows().includes(window),
    /** Uses up the permission for this window name. Null means the request is not a pop-out. */
    answer: (
      request: { readonly url: string; readonly frameName: string },
      options: Electron.BrowserWindowConstructorOptions,
    ): Electron.WindowOpenHandlerResponse | null =>
      request.url === "about:blank" && allowedNames.delete(request.frameName)
        ? {
            action: "allow",
            overrideBrowserWindowOptions: {
              width: 820,
              height: 740,
              minWidth: 420,
              minHeight: 420,
              autoHideMenuBar: true,
              ...options,
            },
          }
        : null,
    install: (window: Electron.BrowserWindow, hooks: ThreadPopoutHooks) => {
      const contents = window.webContents;
      const closeAll = () => {
        for (const popout of openWindows()) popout.destroy();
      };
      contents.on("did-create-window", (popout, { frameName }) => {
        if (!isThreadPopoutName(frameName)) return;
        popouts.set(frameName, popout);
        // The app runs in the main window's page. A covered or minimized page stops its frames,
        // timers and resize observers, which would freeze every chat window it draws.
        holdBackgroundThrottlingOff(contents, "thread-popouts", true);
        popout.webContents.setZoomLevel(contents.getZoomLevel());
        popout.webContents.setWindowOpenHandler(({ url }) => {
          hooks.openExternal(url);
          return { action: "deny" };
        });
        // The quit shortcut asks first in every window.
        popout.webContents.on("before-input-event", hooks.onInput);
        // The document must stay the empty one that the app draws into.
        popout.webContents.on("will-navigate", (event, url) => {
          event.preventDefault();
          hooks.openExternal(url);
        });
        popout.once("closed", () => {
          popouts.delete(frameName);
          if (popouts.size === 0 && !window.isDestroyed()) {
            holdBackgroundThrottlingOff(contents, "thread-popouts", false);
          }
        });
      });
      // A chat window is empty once the page that draws it reloads, crashes or closes.
      contents.on("did-navigate", closeAll);
      contents.on("render-process-gone", closeAll);
      window.on("closed", closeAll);
    },
  };
}
