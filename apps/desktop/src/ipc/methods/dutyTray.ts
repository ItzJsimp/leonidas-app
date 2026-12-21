import * as Electron from "electron";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";

import * as DesktopIpc from "../DesktopIpc.ts";
import { DUTY_TRAY_CHANNEL, MENU_ACTION_CHANNEL } from "../channels.ts";

/** The menu action the renderer turns into the pause-all switch. */
export const DUTY_PAUSE_MENU_ACTION = "duties-toggle-pause";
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

/** The tray tooltip: names the running and blocked counts, or says all agents are paused. */
export function dutyTrayTooltip(state: { running: number; blocked: number; paused: boolean }) {
  const counts = `${state.running} running, ${state.blocked} blocked`;
  return state.paused ? `Leonidas agents paused (${counts})` : `Leonidas agents: ${counts}`;
}

let tray: Electron.Tray | null = null;

const toggleInRenderer = () => {
  for (const window of Electron.BrowserWindow.getAllWindows()) {
    if (!window.isDestroyed()) window.webContents.send(MENU_ACTION_CHANNEL, DUTY_PAUSE_MENU_ACTION);
  }
};

function applyDutyTray(state: typeof DutyTray.Type) {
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
  tray.setToolTip(dutyTrayTooltip(state));
  tray.setContextMenu(
    Electron.Menu.buildFromTemplate([
      { label: dutyTrayTooltip(state), enabled: false },
      { type: "separator" },
      {
        label: "Pause all agents",
        type: "checkbox",
        checked: state.paused,
        accelerator: DUTY_PAUSE_ACCELERATOR,
        click: toggleInRenderer,
      },
    ]),
  );
}

export const installDutyTray = Effect.fn("desktop.ipc.installDutyTray")(function* () {
  const ipc = yield* DesktopIpc.DesktopIpc;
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
