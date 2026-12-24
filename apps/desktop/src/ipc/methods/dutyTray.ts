import * as Schema from "effect/Schema";

import * as DesktopTray from "../../app/DesktopTray.ts";
import { makeIpcMethod } from "../DesktopIpc.ts";
import { DUTY_TRAY_CHANNEL } from "../channels.ts";

export const setDutyTray = makeIpcMethod({
  channel: DUTY_TRAY_CHANNEL,
  payload: DesktopTray.DutyTrayState,
  result: Schema.Void,
  handler: (state) => DesktopTray.DesktopTray.use((tray) => tray.setDuties(state)),
});
