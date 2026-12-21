import * as Electron from "electron";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

import * as ElectronWindow from "../../electron/ElectronWindow.ts";
import * as DesktopWindow from "../../window/DesktopWindow.ts";
import * as DesktopIpc from "../DesktopIpc.ts";
import { DUTY_TRAY_CHANNEL } from "../channels.ts";

/** The menu action the renderer turns into the pause-all switch. */
const DUTY_PAUSE_MENU_ACTION = "duties-toggle-pause";
/** OS-wide chord for the same switch. No other Leonidas shortcut uses it. */
export const DUTY_PAUSE_ACCELERATOR = "CommandOrControl+Alt+Shift+P";

const Count = Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 9_999 }));
const DutyTray = Schema.Struct({
  running: Count,
  blocked: Count,
  paused: Schema.Boolean,
  // Null removes the icon: with no agent on duty the tray stays out of the way.
  image: Schema.NullOr(
    Schema.String.check(
      Schema.isMaxLength(32_768),
      Schema.isPattern(/^data:image\/png;base64,[a-z0-9+/]+={0,2}$/i),
    ),
  ),
});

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

let tray: Electron.Tray | null = null;
let last: typeof DutyTray.Type | null = null;
let onToggle: () => void = () => undefined;

const windowOpen = () => Electron.BrowserWindow.getAllWindows().some((w) => !w.isDestroyed());

function applyDutyTray(state: typeof DutyTray.Type) {
  last = state;
  if (state.image === null) {
    tray?.destroy();
    tray = null;
    return;
  }
  const icon = Electron.nativeImage
    .createFromDataURL(state.image)
    .resize({ width: 16, height: 16 });
  tray ??= new Electron.Tray(icon);
  tray.setImage(icon);
  const text = dutyTrayTooltip(state, windowOpen());
  tray.setToolTip(text);
  tray.setContextMenu(
    Electron.Menu.buildFromTemplate([
      { label: text, enabled: false },
      { type: "separator" },
      {
        label: "Pause all agents",
        type: "checkbox",
        checked: state.paused,
        accelerator: DUTY_PAUSE_ACCELERATOR,
        click: () => onToggle(),
      },
    ]),
  );
}

export const installDutyTray = Effect.fn("desktop.ipc.installDutyTray")(function* () {
  const ipc = yield* DesktopIpc.DesktopIpc;
  const desktopWindow = yield* DesktopWindow.DesktopWindow;
  const electronWindow = yield* ElectronWindow.ElectronWindow;
  const deps = {
    hasMainWindow: electronWindow.main.pipe(Effect.map(Option.isSome)),
    dispatch: desktopWindow.dispatchMenuAction,
  };
  onToggle = () => void Effect.runPromise(toggleDutyPause(deps));
  // A window opening or closing changes whether the counts are live, so redraw the tooltip.
  const refresh = () => setImmediate(() => last && applyDutyTray(last));
  const onCreated = (_event: Electron.Event, window: Electron.BrowserWindow) => {
    refresh();
    window.on("closed", refresh);
  };
  Electron.app.on("browser-window-created", onCreated);
  yield* Effect.addFinalizer(() =>
    Effect.sync(() => Electron.app.removeListener("browser-window-created", onCreated)),
  );
  yield* ipc.handle(
    DesktopIpc.makeIpcMethod({
      channel: DUTY_TRAY_CHANNEL,
      payload: DutyTray,
      result: Schema.Void,
      handler: (state) =>
        Effect.try(() => applyDutyTray(state)).pipe(
          Effect.catch((error) => Effect.logWarning("Could not update the duty tray", error)),
        ),
    }),
  );
  yield* Effect.addFinalizer(() =>
    Effect.sync(() => applyDutyTray({ running: 0, blocked: 0, paused: false, image: null })),
  );
});
