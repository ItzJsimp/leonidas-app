// @effect-diagnostics globalTimers:off -- The overlay timeouts run at an Electron callback boundary outside Effect fibers.
// @effect-diagnostics nodeBuiltinImport:off -- This desktop-only module writes its own overlay page.
import * as NodeFSP from "node:fs/promises";
import * as NodePath from "node:path";

import * as Electron from "electron";

import {
  SNIP_OVERLAY_EVENT_CHANNEL,
  SNIP_OVERLAY_FRAME_CHANNEL,
  SNIP_OVERLAY_VIEW_CHANNEL,
} from "../ipc/channels.ts";
import type { SnipCapture } from "./SnipCompose.ts";
import { startSnipDeadline } from "./SnipDeadline.ts";
import { startSnipElementFinder } from "./SnipElements.ts";
import { contains, dipToPhysicalPoint, type SnipDisplay, type SnipPoint } from "./SnipGeometry.ts";
import { renderSnipOverlayPage } from "./SnipOverlayPage.ts";
import type { SnipCommand, SnipOutcome, SnipSession, SnipView } from "./SnipSession.ts";

/** A stuck full-screen overlay is worse than a lost snip, so it closes itself. */
const SNIP_OVERLAY_TIMEOUT_MS = 5 * 60_000;
/** An overlay that does not paint in this time is broken. The snip then fails with a message. */
const SNIP_OVERLAY_OPEN_TIMEOUT_MS = 5_000;
/** A hidden page keeps its textures, up to 250 MB a snip. New windows give that memory back. */
const SNIP_OVERLAY_RENEW_MS = 2_000;
const COMMANDS: ReadonlyArray<string> = [
  "area",
  "window",
  "screen",
  "arrow",
  "box",
  "blur",
  "undo",
] satisfies ReadonlyArray<SnipCommand>;

type OverlayEvent = {
  readonly type: "move" | "down" | "up" | "cancel" | "command" | "painted";
  readonly command?: SnipCommand;
  readonly x: number;
  readonly y: number;
};

/** What one overlay page needs to show a new snip. The preload draws `bgra`, the page gets the rest. */
export type SnipOverlayFrame = {
  readonly originX: number;
  readonly originY: number;
  readonly scale: number;
  readonly width: number;
  readonly height: number;
  readonly view: SnipView;
  /** True when the window is already open but transparent, so the page can wait for a real frame. */
  readonly awake: boolean;
  readonly bgra: Uint8Array;
};

function isOverlayEvent(value: unknown): value is OverlayEvent {
  if (typeof value !== "object" || value === null) return false;
  const event = value as Record<string, unknown>;
  return (
    (event.type === "move" ||
      event.type === "down" ||
      event.type === "up" ||
      event.type === "cancel" ||
      event.type === "painted" ||
      (event.type === "command" &&
        typeof event.command === "string" &&
        COMMANDS.includes(event.command))) &&
    typeof event.x === "number" &&
    typeof event.y === "number" &&
    Number.isFinite(event.x) &&
    Number.isFinite(event.y)
  );
}

export type SnipOverlay = {
  /** Keeps hidden, loaded overlay windows ready, so a snip only has to show them. */
  readonly warm: (displays: ReadonlyArray<SnipDisplay>) => void;
  /**
   * Opens the kept windows fully transparent while the screen is still copied. That skips the wait
   * and the black flash of a window that wakes up. `release` must follow.
   */
  readonly wake: (displays: ReadonlyArray<SnipDisplay>) => void;
  readonly pick: (input: {
    readonly session: SnipSession;
    readonly displays: ReadonlyArray<SnipDisplay>;
    readonly frames: ReadonlyMap<number, SnipCapture>;
  }) => Promise<SnipOutcome>;
  /** Brings an open overlay back to the front and gives it the keyboard. */
  readonly focus: () => void;
  /** Ends the snip and takes the overlay off the screen. Safe to call more than once. */
  readonly release: () => void;
  /** Closes the kept windows too. */
  readonly dispose: () => void;
};

type OverlayWindow = {
  readonly key: string;
  readonly window: Electron.BrowserWindow;
  readonly loaded: Promise<void>;
};

export function makeSnipOverlay(input: {
  readonly preloadPath: string;
  readonly pagePath: string;
  readonly elementWorkerPath: string;
  readonly mac: boolean;
}): SnipOverlay {
  const pool = new Map<number, OverlayWindow>();
  let pageWritten: Promise<string> | undefined;
  let cleanup: (() => void) | undefined;
  let focusWindow: Electron.BrowserWindow | undefined;
  let warmDisplays: ReadonlyArray<SnipDisplay> = [];
  let awake = false;
  let renewal: ReturnType<typeof setTimeout> | undefined;

  const writePage = () =>
    (pageWritten ??= NodeFSP.mkdir(NodePath.dirname(input.pagePath), { recursive: true })
      .then(() => NodeFSP.writeFile(input.pagePath, renderSnipOverlayPage()))
      .then(() => input.pagePath));

  const drop = (displayId: number) => {
    const entry = pool.get(displayId);
    pool.delete(displayId);
    if (entry && !entry.window.isDestroyed()) entry.window.destroy();
  };

  const open = (display: SnipDisplay, key: string): OverlayWindow => {
    const window = new Electron.BrowserWindow({
      ...display.dipBounds,
      show: false,
      frame: false,
      resizable: false,
      movable: false,
      minimizable: false,
      maximizable: false,
      fullscreenable: false,
      skipTaskbar: true,
      hasShadow: false,
      backgroundColor: "#000000",
      // A panel takes keys without bringing Leonidas forward, and may cover the menu bar.
      ...(input.mac
        ? {
            type: "panel",
            enableLargerThanScreen: true,
            roundedCorners: false,
            acceptFirstMouse: true,
          }
        : // A browser under a normal window goes to sleep and reports wrong control positions.
          { type: "toolbar" }),
      webPreferences: {
        preload: input.preloadPath,
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
        // The page paints the next snip while it is still hidden.
        backgroundThrottling: false,
      },
    });
    window.setAlwaysOnTop(true, "screen-saver");
    if (input.mac) {
      window.setVisibleOnAllWorkspaces(true, {
        visibleOnFullScreen: true,
        skipTransformProcessType: true,
      });
    }
    // Windows sizes a new window with the scale of the primary display. Set it again in place.
    window.setBounds(display.dipBounds);
    const loaded = writePage().then((path) => window.loadFile(path));
    void loaded.catch(() => undefined);
    window.webContents.once("render-process-gone", () => {
      if (pool.get(display.id)?.window === window) drop(display.id);
    });
    return { key, window, loaded };
  };

  /** Reuses each window whose display did not change, and opens the missing ones. */
  const prepare = (displays: ReadonlyArray<SnipDisplay>) => {
    const wanted = new Set(displays.map((display) => display.id));
    for (const id of pool.keys()) if (!wanted.has(id)) drop(id);
    return displays.map((display) => {
      const key = JSON.stringify([display.dipBounds, display.scaleFactor]);
      const known = pool.get(display.id);
      if (known?.key === key && !known.window.isDestroyed()) return { display, ...known };
      drop(display.id);
      const entry = open(display, key);
      pool.set(display.id, entry);
      return { display, ...entry };
    });
  };

  const dispose = () => {
    clearTimeout(renewal);
    for (const id of pool.keys()) drop(id);
  };

  // A hidden window keeps the app alive after the user closes it, so the kept ones go last.
  if (!input.mac) {
    Electron.app.on("browser-window-created", (_event, created) => {
      created.once("closed", () => {
        const kept = new Set([...pool.values()].map((entry) => entry.window));
        const open = Electron.BrowserWindow.getAllWindows().filter((w) => !w.isDestroyed());
        if (open.every((window) => kept.has(window))) dispose();
      });
    });
  }

  const release = () => {
    if (!cleanup && !awake) return;
    cleanup?.();
    cleanup = undefined;
    awake = false;
    focusWindow = undefined;
    // shortcut: macOS opens new windows for each snip, keep them once someone tests hidden panels.
    if (warmDisplays.length === 0) return dispose();
    for (const { window } of pool.values()) {
      if (window.isDestroyed()) continue;
      window.hide();
      window.webContents.send(SNIP_OVERLAY_FRAME_CHANNEL, null);
    }
    renewal = setTimeout(() => {
      dispose();
      prepare(warmDisplays);
    }, SNIP_OVERLAY_RENEW_MS);
  };

  const pick: SnipOverlay["pick"] = ({ session, displays, frames }) => {
    clearTimeout(renewal);
    const opened = prepare(displays.filter((display) => frames.has(display.id)));

    return new Promise<SnipOutcome>((resolve, reject) => {
      const byWebContents = new Map(opened.map((entry) => [entry.window.webContents.id, entry]));
      const cursorPoint = () =>
        dipToPhysicalPoint(displays, Electron.screen.getCursorScreenPoint());
      let pointer: SnipPoint = cursorPoint();
      let shown = "";
      const broadcast = () => {
        const view = session.move(pointer);
        // Most moves stay inside the same outline and need no repaint.
        const next = JSON.stringify(view);
        if (next === shown) return;
        shown = next;
        for (const { window } of opened) {
          if (!window.isDestroyed()) window.webContents.send(SNIP_OVERLAY_VIEW_CHANNEL, view);
        }
      };
      let elements: ReturnType<typeof startSnipElementFinder> | undefined;
      const moveTo = (point: SnipPoint) => {
        pointer = point;
        broadcast();
        const window = session.lookupWindow(point);
        const display = displays.find((candidate) => contains(candidate.physicalBounds, point));
        if (window && display) elements?.hover(window, point, display.scaleFactor);
      };
      const run = (command: SnipCommand, point = cursorPoint()) => {
        const outcome = session.command(command, point);
        if (outcome) return resolve(outcome);
        moveTo(point);
      };

      const cursorDisplayId = Electron.screen.getDisplayNearestPoint(
        Electron.screen.getCursorScreenPoint(),
      ).id;
      const show = ({ display, window }: (typeof opened)[number]) => {
        stopOpenDeadline();
        const focused = display.id === cursorDisplayId;
        if (awake) window.setOpacity(1);
        else if (focused) window.show();
        else window.showInactive();
        if (focused) {
          focusWindow = window;
          window.focus();
        }
        // Control lookup starts after the overlay is up, so it can never delay it.
        if (!input.mac && !elements) {
          elements = startSnipElementFinder(input.elementWorkerPath, ({ windowId, rects }) => {
            session.addElements(windowId, rects);
            broadcast();
          });
          moveTo(pointer);
        }
      };

      const onEvent = (ipcEvent: Electron.IpcMainEvent, payload: unknown) => {
        const entry = byWebContents.get(ipcEvent.sender.id);
        if (!entry || !isOverlayEvent(payload)) return;
        if (payload.type === "painted") return show(entry);
        if (payload.type === "cancel") return resolve(session.cancel());
        const { physicalBounds, scaleFactor } = entry.display;
        const point = {
          x: Math.round(physicalBounds.x + payload.x * scaleFactor),
          y: Math.round(physicalBounds.y + payload.y * scaleFactor),
        };
        if (payload.type === "command") return run(payload.command!, point);
        if (payload.type === "move") return moveTo(point);
        if (payload.type === "down") return session.down(point);
        const outcome = session.up(point);
        if (outcome) resolve(outcome);
        else moveTo(point);
      };
      const onKey = (event: Electron.Event, keyboard: Electron.Input) => {
        if (keyboard.type !== "keyDown") return;
        const undo = (keyboard.control || keyboard.meta) && keyboard.key.toLowerCase() === "z";
        if (keyboard.key !== "Escape" && keyboard.key !== " " && !undo) return;
        event.preventDefault();
        if (keyboard.key === "Escape") resolve(session.cancel());
        else if (!keyboard.isAutoRepeat) run(undo ? "undo" : "screen");
      };
      const onClosed = () => resolve({ kind: "cancelled" });

      const stopOpenDeadline = startSnipDeadline(SNIP_OVERLAY_OPEN_TIMEOUT_MS, () => {
        reject(new Error("The snip overlay did not open."));
        dispose();
      });
      const timeout = setTimeout(() => resolve(session.cancel()), SNIP_OVERLAY_TIMEOUT_MS);
      cleanup = () => {
        stopOpenDeadline();
        clearTimeout(timeout);
        elements?.close();
        Electron.ipcMain.removeListener(SNIP_OVERLAY_EVENT_CHANNEL, onEvent);
        for (const { window } of opened) {
          if (window.isDestroyed()) continue;
          window.removeListener("closed", onClosed);
          window.webContents.removeListener("before-input-event", onKey);
        }
      };

      Electron.ipcMain.on(SNIP_OVERLAY_EVENT_CHANNEL, onEvent);
      shown = JSON.stringify(session.move(pointer));
      for (const { display, window, loaded } of opened) {
        window.on("closed", onClosed);
        window.webContents.on("before-input-event", onKey);
        const { width, height, frame } = frames.get(display.id)!;
        // A display that could not be copied gets no overlay.
        const pixels = frame.catch(() => undefined);
        Promise.all([pixels, loaded]).then(([copied]) => {
          if (!copied || !cleanup || window.isDestroyed()) return;
          window.webContents.send(SNIP_OVERLAY_FRAME_CHANNEL, {
            originX: display.physicalBounds.x,
            originY: display.physicalBounds.y,
            scale: display.scaleFactor,
            width,
            height,
            view: session.move(pointer),
            awake,
            bgra: copied.bgra,
          } satisfies SnipOverlayFrame);
        }, reject);
      }
    });
  };

  return {
    warm: (displays) => {
      if (input.mac) return;
      warmDisplays = displays;
      if (!cleanup) prepare(displays);
    },
    wake: (displays) => {
      if (warmDisplays.length === 0 || cleanup) return;
      clearTimeout(renewal);
      awake = true;
      for (const { window } of prepare(displays)) {
        window.setOpacity(0);
        window.showInactive();
      }
    },
    pick,
    focus: () => {
      if (!focusWindow || focusWindow.isDestroyed()) return;
      focusWindow.moveTop();
      focusWindow.focus();
    },
    release,
    dispose: () => {
      warmDisplays = [];
      dispose();
    },
  };
}
