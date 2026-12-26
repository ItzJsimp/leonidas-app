// @effect-diagnostics globalDate:off -- The hotkey starts a snip from a plain Electron callback.
// @effect-diagnostics globalTimers:off -- The capture deadline and warm-up delay run outside Effect fibers.
// @effect-diagnostics nodeBuiltinImport:off -- The hotkey needs an id in a plain Electron callback.
import * as NodeCrypto from "node:crypto";

import type { DesktopRecentSnip, DesktopSnapShotId, DesktopSnipResult } from "@t3tools/contracts";
import * as HostProcess from "@t3tools/shared/HostProcess";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Path from "effect/Path";
import * as Schema from "effect/Schema";

import * as DesktopEnvironment from "../app/DesktopEnvironment.ts";
import { listMacWindows } from "./MacWindowList.ts";
import { makeSnipOverlay } from "./SnipOverlay.ts";
import {
  captureSnipFrames,
  copySnipPng,
  isMacScreenRecordingBlocked,
  notifySnipFailure,
  openMacScreenRecordingSettings,
  openSnipsDirectory,
  readSnipDisplays,
  readSnipImage,
  saveSnipPng,
  snipThumbnailDataUrl,
  warmSnipCapture,
  watchSnipDisplays,
} from "./SnipElectron.ts";
import { listSnipFiles, resolveSnipPath } from "./SnipLibrary.ts";
import { encodeSnipPng } from "./SnipPng.ts";
import { runSnip } from "./SnipRunner.ts";
import { loadWindowListApi, listVisibleWindows } from "./WindowList.ts";

const DesktopSnipOperation = Schema.Literals([
  "unsupported",
  "permission",
  "capture",
  "save",
  "list",
  "read",
  "open-folder",
]);

export class DesktopSnipError extends Schema.TaggedError<DesktopSnipError>()("DesktopSnipError", {
  operation: DesktopSnipOperation,
  cause: Schema.optional(Schema.Defect()),
}) {
  override get message(): string {
    switch (this.operation) {
      case "unsupported":
        return "Snipping is not available on this computer yet.";
      case "permission":
        return "Allow Leonidas to record your screen: open System Settings, Privacy & Security, Screen Recording, turn on Leonidas, then reopen the app.";
      case "capture":
        return "Could not capture the screen.";
      case "save":
        return "Could not save the snip.";
      case "list":
        return "Could not list your recent snips.";
      case "read":
        return "Could not open that snip.";
      case "open-folder":
        return "Could not open the snips folder.";
    }
  }
}

const isDesktopSnipError = Schema.is(DesktopSnipError);

export class DesktopSnip extends Context.Service<
  DesktopSnip,
  {
    /**
     * Freeze the screen, let the user pick a window or region, save it, and return it.
     * With the id of a hotkey snip, return that snip instead of a new one.
     */
    readonly start: (id?: string | null) => Effect.Effect<DesktopSnipResult, DesktopSnipError>;
    /**
     * Starts a snip at once from the hotkey, before any renderer knows. The renderer then claims
     * the result with the id. Returns null when an overlay is already open: it comes to the front.
     */
    readonly press: () => DesktopSnapShotId | null;
    /** Keeps the overlay windows ready while the hotkey is on. */
    readonly setWarm: (enabled: boolean) => void;
    readonly listRecent: Effect.Effect<ReadonlyArray<DesktopRecentSnip>, DesktopSnipError>;
    readonly read: (path: string) => Effect.Effect<DesktopSnipResult, DesktopSnipError>;
    readonly openFolder: Effect.Effect<void, DesktopSnipError>;
  }
>()("@t3tools/desktop/snip/DesktopSnip") {}

const SNIPS_FOLDER_NAME = "snips";
/** A capture that hangs must not block the next hotkey press. */
const CAPTURE_TIMEOUT_MS = 10_000;
/** Leaves app startup alone. A press before this still works, it only opens slower. */
const WARM_DELAY_MS = 5_000;
/** Full images wait here while the app window is busy. The files are on disk in any case. */
const UNCLAIMED_LIMIT = 3;

function withDeadline<T>(work: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(
      () => reject(new Error("The screen capture did not finish.")),
      CAPTURE_TIMEOUT_MS,
    );
  });
  return Promise.race([work, deadline]).finally(() => clearTimeout(timer));
}

export const layer = Layer.effect(
  DesktopSnip,
  Effect.gen(function* () {
    const environment = yield* DesktopEnvironment.DesktopEnvironment;
    const path = yield* Path.Path;
    const snipsDirectory = path.join(environment.stateDir, SNIPS_FOLDER_NAME);
    const platform = yield* HostProcess.Platform;
    const mac = platform === "darwin";
    const overlay = makeSnipOverlay({
      preloadPath: path.join(environment.dirname, "snip-overlay-preload.cjs"),
      pagePath: path.join(environment.stateDir, "snip-overlay.html"),
      elementWorkerPath: path.join(environment.dirname, "snip", "SnipElementWorker.cjs"),
      mac,
    });
    /** True from the request until the user picks or cancels. Encoding does not block a new snip. */
    let picking = false;
    /** Hotkey snips that no renderer has claimed yet, oldest first. */
    const unclaimed = new Map<string, Promise<DesktopSnipResult>>();

    const run = async (): Promise<DesktopSnipResult> => {
      if (!mac && platform !== "win32") throw new DesktopSnipError({ operation: "unsupported" });
      if (mac && isMacScreenRecordingBlocked()) {
        await openMacScreenRecordingSettings().catch(() => undefined);
        throw new DesktopSnipError({ operation: "permission" });
      }
      const now = Date.now();
      try {
        const displays = readSnipDisplays(platform);
        // From here `release` always runs, so a failure cannot leave the tool locked.
        picking = true;
        return await runSnip({
          displays,
          captureFrames: (wanted) => withDeadline(captureSnipFrames(wanted, platform)),
          // Both lists leave out the overlay: it is not open yet.
          listWindows: async () => {
            if (mac) return await listMacWindows(displays);
            const windows = listVisibleWindows(await loadWindowListApi());
            overlay.wake(displays);
            return windows;
          },
          pick: overlay.pick,
          encodePng: encodeSnipPng,
          save: (png) => saveSnipPng(snipsDirectory, png, now),
          copy: copySnipPng,
          release: () => {
            overlay.release();
            picking = false;
          },
        });
      } catch (cause) {
        throw new DesktopSnipError({ operation: "capture", cause });
      }
    };

    const start = (id?: string | null) =>
      Effect.tryPromise({
        try: async (): Promise<DesktopSnipResult> => {
          // A caller without an id can only mean the snip that is open now.
          const wanted = id ?? (picking ? [...unclaimed.keys()].at(-1) : undefined);
          const hotkeySnip = wanted === undefined ? undefined : unclaimed.get(wanted);
          if (wanted !== undefined && hotkeySnip) {
            unclaimed.delete(wanted);
            return await hotkeySnip;
          }
          // Another window claimed this one, or a second request would stack overlays.
          return id || picking ? { status: "cancelled" } : await run();
        },
        catch: (cause) =>
          isDesktopSnipError(cause) ? cause : new DesktopSnipError({ operation: "capture", cause }),
      });

    const press = () => {
      if (picking) {
        overlay.focus();
        return null;
      }
      const id = NodeCrypto.randomUUID() as DesktopSnapShotId;
      const result = run();
      result.catch((error: Error) => notifySnipFailure(error.message));
      unclaimed.set(id, result);
      const [oldest] = unclaimed.keys();
      if (oldest && unclaimed.size > UNCLAIMED_LIMIT) unclaimed.delete(oldest);
      return id;
    };

    let warmTimer: ReturnType<typeof setTimeout> | undefined;
    let stopWatching: (() => void) | undefined;
    const setWarm = (enabled: boolean) => {
      if (platform !== "win32" || enabled === (stopWatching !== undefined)) return;
      clearTimeout(warmTimer);
      stopWatching?.();
      stopWatching = undefined;
      if (!enabled) return overlay.dispose();
      const warm = () => {
        overlay.warm(readSnipDisplays(platform));
        warmSnipCapture();
        void loadWindowListApi().catch(() => undefined);
      };
      warmTimer = setTimeout(warm, WARM_DELAY_MS);
      stopWatching = watchSnipDisplays(warm);
    };
    yield* Effect.addFinalizer(() =>
      Effect.sync(() => {
        setWarm(false);
        // macOS never warms, but it can have an open overlay.
        overlay.dispose();
      }),
    );

    return DesktopSnip.of({
      start,
      press,
      setWarm,
      listRecent: Effect.tryPromise({
        try: async () =>
          (await listSnipFiles(snipsDirectory)).map((file) => ({
            ...file,
            dataUrl: snipThumbnailDataUrl(file.path),
          })),
        catch: (cause) => new DesktopSnipError({ operation: "list", cause }),
      }),
      read: (requested) =>
        Effect.tryPromise({
          try: async () => {
            const path = resolveSnipPath(snipsDirectory, requested);
            const image = path ? await readSnipImage(path) : null;
            if (!path || !image) throw new Error("Snip file not found.");
            return {
              status: "saved" as const,
              path,
              name: path.slice(snipsDirectory.length + 1),
              ...image,
            };
          },
          catch: (cause) => new DesktopSnipError({ operation: "read", cause }),
        }),
      openFolder: Effect.tryPromise({
        try: () => openSnipsDirectory(snipsDirectory),
        catch: (cause) => new DesktopSnipError({ operation: "open-folder", cause }),
      }),
    });
  }),
);
