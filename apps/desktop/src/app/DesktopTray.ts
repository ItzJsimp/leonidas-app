import * as Electron from "electron";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Ref from "effect/Ref";
import * as Schema from "effect/Schema";

import * as ElectronApp from "../electron/ElectronApp.ts";
import * as ElectronWindow from "../electron/ElectronWindow.ts";
import * as DesktopAppSettings from "../settings/DesktopAppSettings.ts";
import * as DesktopWindow from "../window/DesktopWindow.ts";
import * as DesktopAssets from "./DesktopAssets.ts";
import * as DesktopEnvironment from "./DesktopEnvironment.ts";
import { makeComponentLogger } from "./DesktopObservability.ts";
import * as DesktopState from "./DesktopState.ts";

const { logInfo, logWarning } = makeComponentLogger("desktop-tray");

/** The menu action the renderer turns into the pause-all switch. */
const DUTY_PAUSE_MENU_ACTION = "duties-toggle-pause";
/** OS-wide chord for the same switch. No other Leonidas shortcut uses it. */
export const DUTY_PAUSE_ACCELERATOR = "CommandOrControl+Alt+Shift+P";

const Count = Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 9_999 }));
export const DutyTrayState = Schema.Struct({
  running: Count,
  blocked: Count,
  paused: Schema.Boolean,
  // Null means no agent is on duty, so Duties need no icon and keep nothing running.
  image: Schema.NullOr(
    Schema.String.check(
      Schema.isMaxLength(32_768),
      Schema.isPattern(/^data:image\/png;base64,[a-z0-9+/]+={0,2}$/i),
    ),
  ),
});
type DutyTrayState = typeof DutyTrayState.Type;

/**
 * The tray tooltip: names the running and blocked counts, or says all agents are paused. The counts
 * come from the open window, so with none the tooltip says they wait for Leonidas to open.
 */
export function dutyTrayTooltip(
  state: { running: number; blocked: number; paused: boolean },
  windowOpen = true,
) {
  const counts = windowOpen
    ? `${state.running} running, ${state.blocked} blocked`
    : "counts update while Leonidas is open";
  return state.paused ? `Leonidas agents paused (${counts})` : `Leonidas agents: ${counts}`;
}

/**
 * Flips the pause switch. The switch lives in the renderer, so with no main window the window opens
 * (reveal) and the action goes through; with a window it stays quiet.
 */
export const toggleDutyPause = <E>(deps: {
  readonly hasMainWindow: Effect.Effect<boolean>;
  readonly dispatch: (
    action: string,
    options: { readonly reveal: boolean },
  ) => Effect.Effect<void, E>;
}) =>
  deps.hasMainWindow.pipe(
    Effect.flatMap((has) => deps.dispatch(DUTY_PAUSE_MENU_ACTION, { reveal: !has })),
    Effect.ignoreCause,
  );

/** The one tray icon: Duty status, and the way back in while Leonidas runs with no window. */
export class DesktopTray extends Context.Service<
  DesktopTray,
  {
    readonly setDuties: (state: DutyTrayState) => Effect.Effect<void>;
    /**
     * Called when the last window closes. True means Leonidas stays on, with a tray icon to reopen
     * or quit it. False means nothing needs it, or no icon could be shown, so the app must quit.
     */
    readonly stayInBackground: Effect.Effect<boolean>;
  }
>()("@t3tools/desktop/app/DesktopTray") {}

/** @public Service construction is part of the canonical Effect module API. */
export const make = Effect.gen(function* () {
  const assets = yield* DesktopAssets.DesktopAssets;
  const environment = yield* DesktopEnvironment.DesktopEnvironment;
  const settings = yield* DesktopAppSettings.DesktopAppSettings;
  const { background } = yield* DesktopState.DesktopState;
  const electronApp = yield* ElectronApp.ElectronApp;
  const electronWindow = yield* ElectronWindow.ElectronWindow;
  const desktopWindow = yield* DesktopWindow.DesktopWindow;
  const icons = yield* assets.iconPaths;
  const run = Effect.runForkWith(yield* Effect.context<never>());

  let tray: Electron.Tray | null = null;
  let duties: DutyTrayState | null = null;
  let explained = false;

  const open = () =>
    void run(
      desktopWindow.activate.pipe(
        Effect.catchCause((cause) => logWarning("could not open the window", { cause })),
      ),
    );
  const quit = () => void run(electronApp.quit);
  const togglePause = () =>
    void run(
      toggleDutyPause({
        hasMainWindow: electronWindow.main.pipe(Effect.map(Option.isSome)),
        dispatch: desktopWindow.dispatchMenuAction,
      }),
    );

  const removeTray = () => {
    tray?.destroy();
    tray = null;
  };

  const appIcon = () => {
    const path = Option.getOrThrow(environment.platform === "win32" ? icons.ico : icons.png);
    const icon = Electron.nativeImage.createFromPath(path);
    // An .ico holds its own small sizes; the .png is 1024 px.
    return environment.platform === "win32" ? icon : icon.resize({ width: 22, height: 22 });
  };

  /** Draws the icon for the current state. Throws when the icon cannot be shown. */
  const draw = (inBackground: boolean) => {
    const dutyImage = duties?.image ?? null;
    if (dutyImage === null && !inBackground) return removeTray();
    const icon =
      dutyImage === null
        ? appIcon()
        : Electron.nativeImage.createFromDataURL(dutyImage).resize({ width: 16, height: 16 });
    if (tray === null) {
      tray = new Electron.Tray(icon);
      // A macOS click opens the menu itself.
      if (environment.platform !== "darwin") tray.on("click", open);
    } else {
      tray.setImage(icon);
    }
    const windowOpen = Electron.BrowserWindow.getAllWindows().some((w) => !w.isDestroyed());
    const text =
      duties === null || dutyImage === null
        ? `${environment.displayName} is running in the background`
        : dutyTrayTooltip(duties, windowOpen);
    tray.setToolTip(text);
    tray.setContextMenu(
      Electron.Menu.buildFromTemplate([
        { label: text, enabled: false },
        { type: "separator" },
        { label: `Open ${environment.displayName}`, click: open },
        ...(duties === null || dutyImage === null
          ? []
          : [
              {
                label: "Pause all agents",
                type: "checkbox" as const,
                checked: duties.paused,
                accelerator: DUTY_PAUSE_ACCELERATOR,
                click: togglePause,
              },
            ]),
        { type: "separator" },
        { label: `Quit ${environment.displayName}`, click: quit },
      ]),
    );
  };

  const render = Ref.get(background).pipe(
    Effect.flatMap((inBackground) => Effect.try(() => draw(inBackground))),
    Effect.as(true),
    Effect.catch((error) =>
      logWarning("could not update the tray", { error }).pipe(Effect.as(false)),
    ),
  );

  // A window opening ends background mode, and changes whether the duty counts are live.
  const refresh = () => setImmediate(() => void run(render));
  const onCreated = (_event: Electron.Event, window: Electron.BrowserWindow) => {
    void run(Ref.set(background, false));
    refresh();
    window.on("closed", refresh);
  };
  yield* Effect.acquireRelease(
    Effect.sync(() => Electron.app.on("browser-window-created", onCreated)),
    () =>
      Effect.sync(() => {
        Electron.app.removeListener("browser-window-created", onCreated);
        removeTray();
      }),
  );

  const explainOnce = Effect.try(() => {
    if (explained || !Electron.Notification.isSupported()) return;
    explained = true;
    const notification = new Electron.Notification({
      title: `${environment.displayName} is still running`,
      body: "It keeps working in the background. To stop it, right-click its tray icon and choose Quit.",
      silent: true,
    });
    notification.on("click", open);
    notification.show();
  }).pipe(Effect.ignoreCause);

  return DesktopTray.of({
    setDuties: (state) =>
      Effect.sync(() => {
        duties = state;
      }).pipe(Effect.andThen(render), Effect.asVoid),
    stayInBackground: Effect.gen(function* () {
      const { keepRunningInBackground, localEnvironmentEnabled } = yield* settings.get;
      const onDuty = duties !== null && duties.image !== null;
      // With the local server off, all work runs elsewhere and there is nothing here to keep alive.
      if (!localEnvironmentEnabled || !(keepRunningInBackground || onDuty)) return false;
      yield* Ref.set(background, true);
      if (!(yield* render)) {
        yield* Ref.set(background, false);
        return false;
      }
      yield* logInfo("staying in the background", { onDuty, keepRunningInBackground });
      yield* explainOnce;
      return true;
    }).pipe(Effect.withSpan("desktop.tray.stayInBackground")),
  });
});

export const layer = Layer.effect(DesktopTray, make);
