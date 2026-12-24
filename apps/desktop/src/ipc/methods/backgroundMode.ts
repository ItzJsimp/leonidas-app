import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";

import * as DesktopEnvironment from "../../app/DesktopEnvironment.ts";
import * as DesktopAppSettings from "../../settings/DesktopAppSettings.ts";
import * as IpcChannels from "../channels.ts";
import { makeIpcMethod } from "../DesktopIpc.ts";

const BackgroundModeState = Schema.Struct({
  // A Mac app always stays open after its last window closes, so it has no switch.
  supported: Schema.Boolean,
  enabled: Schema.Boolean,
});

const readState = Effect.gen(function* () {
  const { platform } = yield* DesktopEnvironment.DesktopEnvironment;
  const settings = yield* (yield* DesktopAppSettings.DesktopAppSettings).get;
  return { supported: platform !== "darwin", enabled: settings.keepRunningInBackground };
});

export const getBackgroundMode = makeIpcMethod({
  channel: IpcChannels.BACKGROUND_MODE_GET_CHANNEL,
  payload: Schema.Void,
  result: BackgroundModeState,
  handler: () => readState,
});

export const setBackgroundMode = makeIpcMethod({
  channel: IpcChannels.BACKGROUND_MODE_SET_CHANNEL,
  payload: Schema.Boolean,
  result: BackgroundModeState,
  handler: Effect.fn("desktop.ipc.backgroundMode.set")(function* (enabled) {
    const appSettings = yield* DesktopAppSettings.DesktopAppSettings;
    yield* appSettings.setKeepRunningInBackground(enabled);
    return yield* readState;
  }),
});
