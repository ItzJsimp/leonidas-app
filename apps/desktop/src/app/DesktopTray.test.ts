import { it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Ref from "effect/Ref";
import { beforeEach, describe, expect, vi } from "vite-plus/test";

const electron = vi.hoisted(() => ({
  trays: [] as Array<{
    destroyed: boolean;
    icon: unknown;
    tooltip: string;
    menu: Array<{ label?: string; click?: () => void }>;
    click?: () => void;
  }>,
  notices: [] as string[],
  trayFails: false,
}));

vi.mock("electron", async () => {
  const { EventEmitter } = await import("node:events");
  class Image {
    source: string;
    constructor(source: string) {
      this.source = source;
    }
    resize() {
      return this;
    }
  }
  const image = (source: string) => new Image(source);
  return {
    app: new EventEmitter(),
    BrowserWindow: { getAllWindows: () => [] },
    Menu: { buildFromTemplate: (template: unknown) => template },
    nativeImage: { createFromPath: image, createFromDataURL: image },
    Notification: class {
      static isSupported = () => true;
      options: { title: string };
      constructor(options: { title: string }) {
        this.options = options;
      }
      on() {}
      show() {
        electron.notices.push(this.options.title);
      }
    },
    Tray: class {
      state: (typeof electron.trays)[number];
      constructor(icon: unknown) {
        if (electron.trayFails) throw new Error("no tray");
        this.state = { destroyed: false, icon, tooltip: "", menu: [] };
        electron.trays.push(this.state);
      }
      setImage(icon: unknown) {
        this.state.icon = icon;
      }
      setToolTip(text: string) {
        this.state.tooltip = text;
      }
      setContextMenu(menu: (typeof electron.trays)[number]["menu"]) {
        this.state.menu = menu;
      }
      on(_event: string, listener: () => void) {
        this.state.click = listener;
      }
      destroy() {
        this.state.destroyed = true;
      }
    },
  };
});

import * as ElectronApp from "../electron/ElectronApp.ts";
import * as ElectronWindow from "../electron/ElectronWindow.ts";
import * as DesktopAppSettings from "../settings/DesktopAppSettings.ts";
import * as DesktopWindow from "../window/DesktopWindow.ts";
import * as DesktopAssets from "./DesktopAssets.ts";
import * as DesktopEnvironment from "./DesktopEnvironment.ts";
import * as DesktopState from "./DesktopState.ts";
import * as DesktopTray from "./DesktopTray.ts";
import { dutyTrayTooltip, toggleDutyPause } from "./DesktopTray.ts";

const IMAGE = "data:image/png;base64,AAAA";
const onDuty = { running: 1, blocked: 0, paused: false, image: IMAGE };
const offDuty = { running: 0, blocked: 0, paused: false, image: null };

function layerTray(
  settings: Partial<DesktopAppSettings.DesktopSettings>,
  calls: string[] = [],
  ico: Option.Option<string> = Option.some("icon.ico"),
) {
  return DesktopTray.layer.pipe(
    Layer.provideMerge(DesktopState.layer),
    Layer.provide(
      Layer.mergeAll(
        DesktopAppSettings.layerTest({
          ...DesktopAppSettings.DEFAULT_DESKTOP_SETTINGS,
          ...settings,
        }),
        Layer.succeed(DesktopAssets.DesktopAssets, {
          iconPaths: Effect.succeed({ ico, icns: Option.none(), png: Option.none() }),
          resolveResourcePath: () => Effect.succeed(Option.none()),
        }),
        Layer.succeed(DesktopEnvironment.DesktopEnvironment, {
          platform: "win32",
          displayName: "Leonidas",
        } as DesktopEnvironment.DesktopEnvironment["Service"]),
        Layer.succeed(ElectronApp.ElectronApp, {
          quit: Effect.sync(() => void calls.push("quit")),
        } as unknown as ElectronApp.ElectronApp["Service"]),
        Layer.succeed(ElectronWindow.ElectronWindow, {
          main: Effect.succeed(Option.none()),
        } as unknown as ElectronWindow.ElectronWindow["Service"]),
        Layer.succeed(DesktopWindow.DesktopWindow, {
          activate: Effect.sync(() => void calls.push("open")),
          dispatchMenuAction: (action: string) => Effect.sync(() => void calls.push(action)),
        } as unknown as DesktopWindow.DesktopWindow["Service"]),
      ),
    ),
  );
}

beforeEach(() => {
  electron.trays.length = 0;
  electron.notices.length = 0;
  electron.trayFails = false;
});

describe("DesktopTray when the last window closes", () => {
  it.effect("lets the app quit when no agent is on duty and the setting is off", () =>
    Effect.gen(function* () {
      const tray = yield* DesktopTray.DesktopTray;
      expect(yield* tray.stayInBackground).toBe(false);
      yield* tray.setDuties(onDuty);
      yield* tray.setDuties(offDuty);
      expect(yield* tray.stayInBackground).toBe(false);
      expect(electron.trays.every((icon) => icon.destroyed)).toBe(true);
    }).pipe(Effect.provide(layerTray({}))),
  );

  it.effect("stays on for an agent on duty, also while agents are paused", () =>
    Effect.gen(function* () {
      const tray = yield* DesktopTray.DesktopTray;
      yield* tray.setDuties({ ...onDuty, paused: true });
      expect(yield* tray.stayInBackground).toBe(true);
      expect(electron.trays).toHaveLength(1);
      expect(electron.trays[0]?.icon).toMatchObject({ source: IMAGE });
      expect(yield* Ref.get((yield* DesktopState.DesktopState).background)).toBe(true);
    }).pipe(Effect.provide(layerTray({}))),
  );

  it.effect("stays on with the setting, and explains itself once", () => {
    const calls: string[] = [];
    return Effect.gen(function* () {
      const tray = yield* DesktopTray.DesktopTray;
      expect(yield* tray.stayInBackground).toBe(true);
      expect(yield* tray.stayInBackground).toBe(true);
      expect(electron.notices).toEqual(["Leonidas is still running"]);
      expect(electron.trays).toHaveLength(1);
      expect(electron.trays[0]?.icon).toMatchObject({ source: "icon.ico" });
      const menu = electron.trays[0]!.menu;
      expect(menu.map((item) => item.label).filter(Boolean)).toEqual([
        "Leonidas is running in the background",
        "Open Leonidas",
        "Quit Leonidas",
      ]);
      electron.trays[0]!.click?.();
      menu.find((item) => item.label === "Quit Leonidas")?.click?.();
      expect(calls).toEqual(["open", "quit"]);
    }).pipe(Effect.provide(layerTray({ keepRunningInBackground: true }, calls)));
  });

  it.effect("quits rather than run with no icon", () =>
    Effect.gen(function* () {
      electron.trayFails = true;
      const tray = yield* DesktopTray.DesktopTray;
      expect(yield* tray.stayInBackground).toBe(false);
      expect(yield* Ref.get((yield* DesktopState.DesktopState).background)).toBe(false);
    }).pipe(Effect.provide(layerTray({ keepRunningInBackground: true }))),
  );

  it.effect("quits when the app icon file is missing", () =>
    Effect.gen(function* () {
      expect(yield* (yield* DesktopTray.DesktopTray).stayInBackground).toBe(false);
    }).pipe(Effect.provide(layerTray({ keepRunningInBackground: true }, [], Option.none()))),
  );

  it.effect("quits when the local server is off", () =>
    Effect.gen(function* () {
      const tray = yield* DesktopTray.DesktopTray;
      yield* tray.setDuties(onDuty);
      expect(yield* tray.stayInBackground).toBe(false);
    }).pipe(
      Effect.provide(layerTray({ keepRunningInBackground: true, localEnvironmentEnabled: false })),
    ),
  );
});

describe("dutyTrayTooltip", () => {
  it("names the running and blocked counts", () => {
    expect(dutyTrayTooltip({ running: 2, blocked: 1, paused: false })).toBe(
      "Leonidas agents: 2 running, 1 blocked",
    );
  });

  it("says when every agent is paused", () => {
    expect(dutyTrayTooltip({ running: 0, blocked: 0, paused: true })).toMatch(
      /^Leonidas agents paused/,
    );
  });

  it("shows no old numbers when no window is open", () => {
    const text = dutyTrayTooltip({ running: 2, blocked: 1, paused: false }, false);
    expect(text).toBe("Leonidas agents: counts update while Leonidas is open");
  });
});

describe("toggleDutyPause", () => {
  const run = (hasMain: boolean) =>
    Effect.gen(function* () {
      const sent: Array<{ action: string; reveal: boolean }> = [];
      yield* toggleDutyPause({
        hasMainWindow: Effect.succeed(hasMain),
        dispatch: (action, { reveal }) => Effect.sync(() => void sent.push({ action, reveal })),
      });
      return sent;
    });

  it.effect("opens the window so the pause goes through when none exists", () =>
    Effect.gen(function* () {
      expect(yield* run(false)).toEqual([{ action: "duties-toggle-pause", reveal: true }]);
    }),
  );

  it.effect("stays quiet when the window exists", () =>
    Effect.gen(function* () {
      expect(yield* run(true)).toEqual([{ action: "duties-toggle-pause", reveal: false }]);
    }),
  );
});
